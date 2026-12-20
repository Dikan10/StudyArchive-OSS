export type ResourceType = 'past_question' | 'textbook' | 'lecture_note';
export type ResourceStatus = 'published' | 'flagged' | 'temporarily_hidden' | 'deleted';

export const RESOURCE_TYPES: ResourceType[] = ['past_question', 'textbook', 'lecture_note'];

export const RESOURCE_TYPE_LABEL: Record<ResourceType, string> = {
  past_question: 'Past question',
  textbook: 'Textbook',
  lecture_note: 'Lecture note',
};

export const RESOURCE_TYPE_PLURAL: Record<ResourceType, string> = {
  past_question: 'Past questions',
  textbook: 'Textbooks',
  lecture_note: 'Lecture notes',
};

export const REPORT_REASONS = [
  { value: 'incorrect_document', label: 'Incorrect document' },
  { value: 'wrong_course_categorization', label: 'Wrong course categorization' },
  { value: 'duplicate_resource', label: 'Duplicate resource' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'other', label: 'Other' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export const reasonLabel = (value: string) => REPORT_REASONS.find((r) => r.value === value)?.label ?? value;

export interface College { id: string; name: string; slug: string; departmentCount?: number }
export interface Department { id: string; name: string; slug: string; courseCount?: number }
export interface Level { id: number; name: string; courseCount?: number }

/** A course as the administrator's Courses page lists it. */
export interface AdminCourse { id: string; code: string; title: string; isActive: boolean; resourceCount: number; levels: string[] }

/** A college with all of its departments, as the administrator's Departments page lists them. */
export interface AdminCollege { id: string; name: string; slug: string; departments: Department[] }

/** An administrator account as the Administrators page lists it. The password is never part of it. */
export interface AdminAccount { id: string; email: string; role: string; isActive: boolean; createdAt: string; isYou: boolean }

export interface CourseListItem { id: string; code: string; title: string; resourceCount: number }

export interface CourseDetail {
  id: string;
  code: string;
  title: string;
  departmentId: string;
  departmentName: string;
  departmentSlug: string;
  collegeId: string;
  collegeName: string;
  collegeSlug: string;
  levels: { id: number; name: string }[];
}

export interface ResourceSummary {
  id: string;
  name: string;
  type: ResourceType;
  contributorName: string;
  academicYear: string | null;
  status: ResourceStatus;
  createdAt: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  levelId: number;
  levelName: string;
  departmentId: string;
  departmentName: string;
  departmentSlug: string;
  collegeId: string;
  collegeName: string;
  collegeSlug: string;
  fileCount: number;
}

export interface ResourceFile {
  id: string;
  pageOrder: number;
  fileName: string;
  mimeType: string;
  size: number;
  /** URL that redirects to the file, for <img>, <iframe> and links. On admin pages it is already a signed storage URL. */
  viewPath: string;
  /** Public pages only: an API route that returns the same signed URL as JSON, for viewers that read the file with fetch(). */
  viewLinkPath?: string;
}

export interface ResourceDetail extends ResourceSummary {
  warning: string | null;
  files: ResourceFile[];
}

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface UploadLimits {
  maxFileBytes: number;
  maxImageCount: number;
  maxTotalBytes: number;
}
