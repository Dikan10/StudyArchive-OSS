'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BookOpenText, DownloadSimple, Flag } from '@/components/icons';
import { clientApi, errorMessage } from '@/lib/api';
import type { ResourceFile } from '@/lib/types';
import { ReportDialog } from './ReportDialog';
import { useToast } from './Toast';

/** One download at a time, shared by every download button on the page. */
export function useResourceDownload(resourceId: string, fromSearch: boolean) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function download(fileId?: string) {
    const key = fileId ?? 'all';
    setBusy(key);
    try {
      const qs = new URLSearchParams();
      if (fileId) qs.set('fileId', fileId);
      if (fromSearch) qs.set('src', 'search');
      const { url, fileName } = await clientApi<{ url: string; fileName: string }>(
        `/resources/${resourceId}/download-link${qs.size ? `?${qs}` : ''}`,
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast.show('Your download is starting.');
    } catch (err) {
      toast.show(`${errorMessage(err)} Try the download again.`, 'error');
    } finally {
      setBusy(null);
    }
  }

  return { busy, download };
}
export type ResourceDownload = ReturnType<typeof useResourceDownload>;

/** The main action of a resource page: read the document on the site. */
export function ViewButton({ resourceId, className = '' }: { resourceId: string; className?: string }) {
  return (
    <Link href={`/resources/${resourceId}/view`} className={`btn btn-primary btn-block no-underline ${className}`.trim()}>
      <BookOpenText size={20} aria-hidden="true" />
      View document
    </Link>
  );
}

/**
 * Downloads the file, or all the pages of an image resource as one PDF. `compact` gives the short label used in a
 * toolbar or a narrow row.
 */
export function DownloadButton({
  files,
  state,
  className = '',
  compact = false,
  primary = false,
}: {
  files: ResourceFile[];
  state: ResourceDownload;
  className?: string;
  compact?: boolean;
  /** The main action of the page, for a file that cannot be read on the site, where download is all there is. */
  primary?: boolean;
}) {
  const multi = files.length > 1;
  return (
    <button
      type="button"
      className={`btn ${primary ? 'btn-primary' : 'btn-secondary'} ${compact ? '' : 'btn-block'} ${className}`.replace(/\s+/g, ' ').trim()}
      onClick={() => state.download()}
      disabled={state.busy !== null}
      aria-busy={state.busy === 'all'}
    >
      {state.busy === 'all' ? <span className="spinner" aria-hidden="true" /> : <DownloadSimple size={20} aria-hidden="true" />}
      {/* In a toolbar the word goes on phones and the icon stays, so the row never outgrows the screen. */}
      {compact ? <span className="max-sm:sr-only">Download</span> : multi ? `Download all ${files.length} pages as PDF` : 'Download'}
      {multi && compact && <span className="visually-hidden"> all {files.length} pages as PDF</span>}
    </button>
  );
}

/**
 * The actions beside the document on a resource page: view, download, report. `hideOnPhones` hides the first two where
 * the page already shows them above the document, so each action appears once.
 */
export function ResourceActions({
  resourceId,
  files,
  state,
  hideOnPhones = false,
  canView = true,
}: {
  resourceId: string;
  files: ResourceFile[];
  state: ResourceDownload;
  hideOnPhones?: boolean;
  /** False for a Word or PowerPoint file: it cannot be read on the site, so there is no View document. */
  canView?: boolean;
}) {
  const [reporting, setReporting] = useState(false);
  const hide = hideOnPhones ? 'max-lg:hidden' : '';

  return (
    <div className="grid gap-3">
      {canView && <ViewButton resourceId={resourceId} className={hide} />}
      <DownloadButton files={files} state={state} className={hide} primary={!canView} />
      <button type="button" className="btn btn-ghost btn-block" onClick={() => setReporting(true)}>
        <Flag size={20} aria-hidden="true" />
        Report this resource
      </button>
      <ReportDialog resourceId={resourceId} open={reporting} onClose={() => setReporting(false)} />
    </div>
  );
}
