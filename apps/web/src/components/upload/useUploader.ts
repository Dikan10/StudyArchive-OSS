'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, clientApi } from '@/lib/api';
import type { ResourceType } from '@/lib/types';

export interface UploadInput {
  contributorName: string;
  resourceType: ResourceType;
  resourceName: string;
  collegeId: string;
  departmentId: string;
  levelId: number;
  /** Null when the course is not in the library yet: the first upload for it creates it. */
  courseId: string | null;
  courseCode: string;
  courseTitle: string;
  academicYear: string | null;
  files: File[];
}

export type Phase = 'idle' | 'preparing' | 'uploading' | 'checking' | 'done' | 'failed';

export type Outcome =
  | { kind: 'success'; resourceId: string }
  | { kind: 'duplicate'; message: string; existing: { id: string; name: string } | null }
  | { kind: 'error'; title: string; message: string };

interface InitiateResponse {
  uploadId: string;
  files: { pageOrder: number; name: string; mimeType: string; uploadUrl: string }[];
}

class UploadAborted extends Error {}
class FileUploadFailed extends Error {
  constructor(public fileName: string) { super(fileName); }
}

/** PUT one file straight to object storage with progress reporting. */
function putFile(url: string, mime: string, file: File, onProgress: (loaded: number) => void, track: (x: XMLHttpRequest) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    track(xhr);
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', mime);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new FileUploadFailed(file.name)));
    xhr.onerror = () => reject(new FileUploadFailed(file.name));
    xhr.onabort = () => reject(new UploadAborted());
    xhr.send(file);
  });
}

/**
 * Orchestrates the presigned-URL upload: initiate -> direct upload -> complete.
 * Nothing is published until the server has verified every file.
 */
export function useUploader() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0); // 0..1 across all files
  const [fileProgress, setFileProgress] = useState<number[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const xhrs = useRef(new Set<XMLHttpRequest>());
  const cancelled = useRef(false);

  // Warn before leaving while files are in flight.
  useEffect(() => {
    if (phase !== 'uploading' && phase !== 'checking' && phase !== 'preparing') return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [phase]);

  const reset = useCallback(() => {
    setPhase('idle'); setOutcome(null); setProgress(0); setFileProgress([]); setFieldErrors({});
  }, []);

  /** Return to the form after a failure, keeping the server's field errors so the problem file stays marked. */
  const backToForm = useCallback(() => {
    setPhase('idle'); setOutcome(null); setProgress(0); setFileProgress([]);
  }, []);

  const cancel = useCallback(() => {
    cancelled.current = true;
    xhrs.current.forEach((x) => x.abort());
  }, []);

  const start = useCallback(async (input: UploadInput) => {
    cancelled.current = false;
    setOutcome(null);
    setFieldErrors({});
    setProgress(0);
    setFileProgress(input.files.map(() => 0));
    setPhase('preparing');

    try {
      const { files: _files, ...meta } = input;
      const init = await clientApi<InitiateResponse>('/uploads/initiate', {
        method: 'POST',
        body: { ...meta, files: input.files.map((f) => ({ name: f.name, mimeType: f.type || 'application/octet-stream', size: f.size })) },
      });

      setPhase('uploading');
      const total = input.files.reduce((s, f) => s + f.size, 0);
      const loaded = input.files.map(() => 0);
      const update = (i: number, bytes: number) => {
        loaded[i] = bytes;
        setFileProgress(loaded.map((l, idx) => l / input.files[idx]!.size));
        setProgress(loaded.reduce((s, l) => s + l, 0) / total);
      };

      // Up to three files in flight at once.
      const queue = init.files.map((f, i) => ({ f, i }));
      const worker = async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          if (cancelled.current) throw new UploadAborted();
          const file = input.files[job.i]!;
          await putFile(job.f.uploadUrl, job.f.mimeType, file, (b) => update(job.i, b), (x) => xhrs.current.add(x));
          update(job.i, file.size);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      xhrs.current.clear();

      setPhase('checking');
      const done = await clientApi<{ resourceId: string }>(`/uploads/${init.uploadId}/complete`, { method: 'POST', body: {} });
      setOutcome({ kind: 'success', resourceId: done.resourceId });
      setPhase('done');
    } catch (err) {
      xhrs.current.forEach((x) => x.abort());
      xhrs.current.clear();
      if (err instanceof UploadAborted) {
        setOutcome({ kind: 'error', title: 'Upload cancelled', message: 'Nothing was published. You can start again whenever you are ready.' });
        setPhase('failed');
      } else if (err instanceof FileUploadFailed) {
        setOutcome({ kind: 'error', title: 'A file did not upload', message: `"${err.fileName}" could not be sent. Check your connection and try again. Nothing was published.` });
        setPhase('failed');
      } else if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
        setPhase('idle');
      } else if (err instanceof ApiError && err.code.startsWith('duplicate')) {
        setOutcome({ kind: 'duplicate', message: err.message, existing: err.extra.existing ?? null });
        setPhase('failed');
      } else if (err instanceof ApiError && err.fields && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
        setOutcome({ kind: 'error', title: 'We could not accept these files', message: `${err.message} Nothing was published.` });
        setPhase('failed');
      } else {
        const message = err instanceof ApiError ? err.message : 'Something went wrong.';
        setOutcome({ kind: 'error', title: 'Your resource was not published', message: `${message} Nothing was published. Try again.` });
        setPhase('failed');
      }
    }
  }, []);

  return { phase, progress, fileProgress, outcome, fieldErrors, start, cancel, reset, backToForm, setFieldErrors };
}
