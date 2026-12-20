import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { DocumentReader } from '@/components/reader/DocumentReader';
import { documentKind, isOffice } from '@/lib/documentKind';
import { getOrNotFound } from '@/lib/server';
import type { ResourceDetail } from '@/lib/types';

type Props = { params: Promise<{ id: string }> };

// src=reader tells the API this is a student reading the document, not a second open of the resource page.
const load = (id: string) => getOrNotFound<{ resource: ResourceDetail }>(`/resources/${encodeURIComponent(id)}?src=reader`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { resource } = await load((await params).id);
  // A reader page is for reading, not for finding: the resource page is the one search engines should list.
  return { title: `Reading ${resource.name}`, robots: { index: false } };
}

export default async function ReaderPage({ params }: Props) {
  const { id } = await params;
  const { resource: r } = await load(id);
  // The reader cannot show a Word or PowerPoint file. Nothing links here for one, but an old or typed address can: the
  // resource page has its download.
  if (isOffice(documentKind(r.files))) redirect(`/resources/${r.id}`);
  // A phone's request says so. Those visitors get the pdf.js reader, so the page skips the browser's PDF frame for
  // them instead of loading the file twice; the browser confirms the guess once the page is running.
  const h = await headers();
  const onPhone = h.get('sec-ch-ua-mobile') === '?1' || /Android|iPhone|iPad|iPod|Mobile/i.test(h.get('user-agent') ?? '');

  return (
    <DocumentReader
      resourceId={r.id}
      title={r.name}
      files={r.files}
      preferPdfJs={onPhone}
      backHref={`/resources/${r.id}`}
      warning={r.warning ?? null}
    />
  );
}
