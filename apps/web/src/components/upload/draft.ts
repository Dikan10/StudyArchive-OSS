import { RESOURCE_TYPES, type ResourceType } from '@/lib/types';

/**
 * What the upload form remembers between visits, in this browser only, so a refresh or a closed tab does not lose
 * what was typed. Nothing here is sent anywhere. Files cannot be kept, so the person chooses them again.
 */
export interface UploadDraft {
  resourceType: ResourceType | '';
  resourceName: string;
  academicYear: string;
  collegeId: string;
  departmentId: string;
  levelId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  contributorName: string;
}

const KEY = 'studyarchive.upload-draft.v1';

export const draftHasContent = (d: UploadDraft) => Object.values(d).some((v) => v !== '');

/** Reads the saved draft, trusting nothing in it: storage can hold anything, or be blocked altogether. */
export function readDraft(): UploadDraft | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Record<string, unknown> | null;
    if (typeof d !== 'object' || d === null) return null;
    const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
    const type = RESOURCE_TYPES.find((t) => t === d.resourceType) ?? '';
    return {
      resourceType: type,
      resourceName: text(d.resourceName, 200),
      academicYear: text(d.academicYear, 20),
      collegeId: text(d.collegeId, 60),
      departmentId: text(d.departmentId, 60),
      levelId: text(d.levelId, 10),
      courseId: text(d.courseId, 60),
      courseCode: text(d.courseCode, 40),
      courseTitle: text(d.courseTitle, 200),
      contributorName: text(d.contributorName, 100),
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: UploadDraft): void {
  try {
    if (draftHasContent(draft)) window.localStorage.setItem(KEY, JSON.stringify(draft));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage is full or blocked: the form still works, it just cannot remember */
  }
}

export function clearStoredDraft(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
