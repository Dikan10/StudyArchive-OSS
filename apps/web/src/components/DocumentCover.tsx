import Link from 'next/link';
import { ArrowRight, FileDoc, FilePdf, FilePpt } from '@/components/icons';
import { apiUrl } from '@/lib/api';
import { OFFICE_LABEL, documentKind, isOffice } from '@/lib/documentKind';
import { formatBytes, plural } from '@/lib/format';
import type { ResourceFile } from '@/lib/types';

/**
 * What stands in the place of a live preview on a resource page: the document's front, as one link to the reader.
 * An image resource shows its first page; a PDF shows a plain card. Nothing heavy is loaded here, so the file is
 * fetched once, when a student chooses to read it (on a phone that can be a large share of a data bundle).
 * A Word or PowerPoint file cannot be read in a browser: it shows a card that says so, and is not a link.
 */
export function DocumentCover({ resourceId, title, files }: { resourceId: string; title: string; files: ResourceFile[] }) {
  const first = files[0];
  if (!first) return <div className="notice notice-danger" role="alert">This resource has no files.</div>;
  const kind = documentKind(files);
  const total = files.reduce((sum, f) => sum + f.size, 0);

  if (isOffice(kind)) {
    const { name, app } = OFFICE_LABEL[kind];
    const Icon = kind === 'word' ? FileDoc : FilePpt;
    return (
      <div className="grid content-start gap-4 rounded-[var(--radius-box)] border-2 border-ink bg-sunken p-4 sm:p-6">
        <span className="grid min-h-[12rem] place-content-center justify-items-center gap-3 text-center lg:min-h-[22rem]">
          <Icon size={64} aria-hidden="true" />
          <span className="type-title">{name}</span>
          <span className="type-small text-ink-2">{formatBytes(total)}</span>
        </span>
        <p className="border-t-2 border-ink pt-3 font-bold">Download it to open it in {app}. It cannot be read on the site.</p>
      </div>
    );
  }

  const isPdf = kind === 'pdf';

  return (
    <Link
      href={`/resources/${resourceId}/view`}
      className="cover group grid content-start gap-4 rounded-[var(--radius-box)] border-2 border-ink bg-sunken p-4 no-underline sm:p-6"
    >
      {isPdf ? (
        <span className="grid min-h-[12rem] place-content-center justify-items-center gap-3 text-center lg:min-h-[22rem]">
          <FilePdf size={64} aria-hidden="true" />
          <span className="type-title">PDF document</span>
          <span className="type-small text-ink-2">{formatBytes(total)}</span>
        </span>
      ) : (
        <span className="grid place-items-center">
          {/* Plain img: the source is a signed redirect from the API, not an optimisable static asset. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={apiUrl(first.viewPath)}
            alt={`First page of ${title}`}
            loading="lazy"
            decoding="async"
            className="doc-image mx-auto h-auto max-h-[28rem] w-auto max-w-full rounded-[4px] bg-white"
          />
        </span>
      )}
      <span className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink pt-3 font-bold">
        <span>{isPdf ? 'Read it here on the site' : `Read all ${plural(files.length, 'page')} here on the site`}</span>
        <span className="inline-flex items-center gap-1">View document<ArrowRight size={18} aria-hidden="true" className="rtl:rotate-180" /></span>
      </span>
    </Link>
  );
}
