'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FileDoc, FilePdf, FilePpt, Trash } from '@/components/icons';
import { formatBytes } from '@/lib/format';
import type { UploadLimits } from '@/lib/types';
import { Field } from './Field';

export interface PickedFile { id: string; file: File }

// Listed by extension and by type: a browser may match on either, and a computer with no Office installed gives a Word or
// PowerPoint file no type at all (the server checks the contents, not the name or the type).
const ACCEPT = [
  '.pdf', '.jpg', '.jpeg', '.png', '.docx', '.doc', '.pptx', '.ppt',
  'application/pdf', 'image/jpeg', 'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint',
].join(',');
const ext = (name: string) => name.toLowerCase().split('.').pop() ?? '';
const isImage = (f: File) => ['jpg', 'jpeg', 'png'].includes(ext(f.name));
/** A PDF, a Word file or a PowerPoint file: a resource on its own, never combined with another file. */
const isDocument = (f: File) => ['pdf', 'docx', 'doc', 'pptx', 'ppt'].includes(ext(f.name));
const glyphFor = (name: string) => {
  const e = ext(name);
  if (e === 'doc' || e === 'docx') return FileDoc;
  if (e === 'ppt' || e === 'pptx') return FilePpt;
  return FilePdf;
};

/** Returns the files to keep plus a message when something was refused. */
export function mergeFiles(current: PickedFile[], incoming: File[], limits: UploadLimits | null): { files: PickedFile[]; error: string | null } {
  const unsupported = incoming.find((f) => !isImage(f) && !isDocument(f));
  if (unsupported) return { files: current, error: `"${unsupported.name}" is not a supported file. Choose a PDF, Word, PowerPoint, JPG or PNG file.` };

  const wantsDocument = incoming.some(isDocument);
  if (wantsDocument && incoming.length > 1) return { files: current, error: 'Choose one document (PDF, Word or PowerPoint), or one or more images. They cannot be mixed.' };

  const keepCurrent = !wantsDocument && current.length > 0 && current.every((p) => isImage(p.file));
  const base = keepCurrent ? current : [];
  const seen = new Set(base.map((p) => `${p.file.name}:${p.file.size}:${p.file.lastModified}`));
  const added = incoming
    .filter((f) => !seen.has(`${f.name}:${f.size}:${f.lastModified}`))
    .map((file) => ({ id: crypto.randomUUID(), file }));
  const next = [...base, ...added];

  if (limits) {
    const big = next.find((p) => p.file.size > limits.maxFileBytes);
    if (big) return { files: current, error: `"${big.file.name}" is ${formatBytes(big.file.size)}. Files can be up to ${formatBytes(limits.maxFileBytes)}.` };
    if (next.length > limits.maxImageCount) return { files: current, error: `You can add up to ${limits.maxImageCount} images to one resource.` };
    const total = next.reduce((s, p) => s + p.file.size, 0);
    if (total > limits.maxTotalBytes) return { files: current, error: `Together the files are ${formatBytes(total)}. Keep the total under ${formatBytes(limits.maxTotalBytes)}.` };
  }
  return { files: next, error: null };
}

function Thumb({ file }: { file: File }) {
  const url = useMemo(() => (isImage(file) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const Glyph = glyphFor(file.name);
  return (
    <span className="grid size-12 flex-none place-items-center overflow-hidden rounded-[var(--radius-box)] border-2 border-ink bg-sunken">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Glyph size={24} aria-hidden="true" className="text-ink-2" />
      )}
    </span>
  );
}

export function FilePicker({
  files,
  onChange,
  limits,
  error,
  disabled,
}: {
  files: PickedFile[];
  onChange: (files: PickedFile[]) => void;
  limits: UploadLimits | null;
  error?: string;
  disabled?: boolean;
}) {
  const [localError, setLocalError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const shownError = localError ?? error;
  const multiple = files.length > 0 && files.every((p) => isImage(p.file));

  function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
    setAnnounce(`Moved ${files[index]!.file.name} to page ${target + 1} of ${files.length}.`);
  }

  function remove(index: number) {
    const name = files[index]!.file.name;
    onChange(files.filter((_, i) => i !== index));
    setAnnounce(`Removed ${name}.`);
  }

  return (
    <div className="grid gap-4">
      <Field
        id="f-files"
        label="Files"
        required
        error={shownError ?? undefined}
        hint={
          <>
            One document (a PDF, Word or PowerPoint file), or one or more images (JPG or PNG) that make up a single document, such as the pages of an exam paper.
            {limits && <> Up to {formatBytes(limits.maxFileBytes)} per file and {limits.maxImageCount} images.</>}
            {' '}Students read PDFs and images on the site. They download Word and PowerPoint files to open them.
          </>
        }
      >
        {(p) => (
          <input
            {...p}
            type="file"
            accept={ACCEPT}
            multiple
            disabled={disabled}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = ''; // allow choosing the same file again
              if (picked.length === 0) return;
              const result = mergeFiles(files, picked, limits);
              setLocalError(result.error);
              if (!result.error) onChange(result.files);
            }}
            className="input cursor-pointer file:me-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-paper"
          />
        )}
      </Field>

      {files.length > 0 && (
        <div className="grid gap-2">
          <p className="type-small text-ink-2">
            {multiple && files.length > 1
              ? `${files.length} images. They are saved in this order as pages of one resource.`
              : 'Ready to upload.'}
          </p>
          <ol className="border-t border-line" aria-label="Selected files">
            {files.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-line py-3">
                <Thumb file={p.file} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={p.file.name}>{p.file.name}</p>
                  <p className="type-small text-ink-2 tabular">
                    {multiple && files.length > 1 && <>Page {i + 1} · </>}{formatBytes(p.file.size)}
                  </p>
                </div>
                <div className="flex flex-none items-center">
                  {multiple && files.length > 1 && (
                    <>
                      <button type="button" className="icon-btn" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${p.file.name} up`}>
                        <ArrowUp size={20} aria-hidden="true" />
                      </button>
                      <button type="button" className="icon-btn" disabled={disabled || i === files.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p.file.name} down`}>
                        <ArrowDown size={20} aria-hidden="true" />
                      </button>
                    </>
                  )}
                  <button type="button" className="icon-btn" disabled={disabled} onClick={() => remove(i)} aria-label={`Remove ${p.file.name}`}>
                    <Trash size={20} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="visually-hidden" role="status" aria-live="polite">{announce}</p>
    </div>
  );
}
