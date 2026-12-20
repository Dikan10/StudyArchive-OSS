import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { UploadForm } from '@/components/upload/UploadForm';
import { RESOURCE_TYPES, type ResourceType } from '@/lib/types';

export const metadata: Metadata = { title: 'Upload a resource' };

type Props = { searchParams: Promise<{ courseId?: string; levelId?: string; type?: string }> };

export default async function UploadPage({ searchParams }: Props) {
  const sp = await searchParams;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const initial = {
    courseId: sp.courseId && uuid.test(sp.courseId) ? sp.courseId : undefined,
    levelId: sp.levelId && Number.isInteger(Number(sp.levelId)) ? Number(sp.levelId) : undefined,
    type: RESOURCE_TYPES.includes(sp.type as ResourceType) ? (sp.type as ResourceType) : undefined,
  };
  return (
    <div className="page-container section">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Upload' }]} />
      <header className="mb-10 grid gap-2">
        <h1 className="type-h1">Upload a resource</h1>
        <p className="type-body text-ink-2">
          Share a past question, textbook or lecture note. You do not need an account, and one upload is one resource.
        </p>
      </header>
      <UploadForm initial={initial} />
    </div>
  );
}
