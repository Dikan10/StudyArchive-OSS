import { BookOpenText, Exam, Notebook } from '@/components/icons';
import { RESOURCE_TYPE_LABEL, type ResourceType } from '@/lib/types';

const icons = { past_question: Exam, textbook: BookOpenText, lecture_note: Notebook } as const;

export function TypeBadge({ type }: { type: ResourceType }) {
  const Icon = icons[type];
  return (
    <span className="chip">
      <Icon size={14} aria-hidden="true" />
      {RESOURCE_TYPE_LABEL[type]}
    </span>
  );
}
