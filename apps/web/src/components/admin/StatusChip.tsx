import { CheckCircle, EyeSlash, Flag, Trash } from '@/components/icons';
import type { ResourceStatus } from '@/lib/types';

const map = {
  published: { label: 'Published', cls: '', Icon: CheckCircle },
  flagged: { label: 'Flagged', cls: 'chip-warn', Icon: Flag },
  temporarily_hidden: { label: 'Temporarily hidden', cls: 'chip-warn', Icon: EyeSlash },
  deleted: { label: 'Deleted', cls: 'chip-danger', Icon: Trash },
} as const;

export function StatusChip({ status }: { status: ResourceStatus }) {
  const { label, cls, Icon } = map[status];
  return <span className={`chip ${cls}`.trim()}><Icon size={14} aria-hidden="true" />{label}</span>;
}
