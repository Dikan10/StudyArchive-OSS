'use client';

import type { ReactNode } from 'react';
import { documentKind, isOffice } from '@/lib/documentKind';
import type { ResourceFile } from '@/lib/types';
import { DocumentCover } from './DocumentCover';
import { DownloadButton, ResourceActions, ViewButton, useResourceDownload } from './ResourceActions';

/** The document's cover beside its details; the details column arrives as server-rendered children. */
export function ResourceWorkspace({
  resourceId,
  title,
  files,
  fromSearch,
  children,
}: {
  resourceId: string;
  title: string;
  files: ResourceFile[];
  fromSearch: boolean;
  children: ReactNode;
}) {
  const download = useResourceDownload(resourceId, fromSearch);
  // A Word or PowerPoint file cannot be read on the site: download is its main action and there is no View document.
  const canView = !isOffice(documentKind(files));
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] lg:gap-12">
      {/* Phones and tablets: the two main actions come first, above the document. Larger screens keep them beside it. */}
      <div className="grid gap-3 lg:hidden">
        {canView && <ViewButton resourceId={resourceId} />}
        <DownloadButton files={files} state={download} primary={!canView} />
      </div>
      <DocumentCover resourceId={resourceId} title={title} files={files} />
      <aside className="grid content-start gap-8 lg:sticky lg:top-24 lg:self-start" aria-label="Resource details and actions">
        <ResourceActions resourceId={resourceId} files={files} state={download} hideOnPhones canView={canView} />
        {children}
      </aside>
    </div>
  );
}
