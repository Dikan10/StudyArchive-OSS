const WORD_TYPES = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];
const POWERPOINT_TYPES = [
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
];

export type DocumentKind = 'pdf' | 'images' | 'word' | 'powerpoint';

/** What a resource is, from its first file. A resource is one PDF, one Word or PowerPoint file, or a set of images. */
export function documentKind(files: { mimeType: string }[]): DocumentKind {
  const type = files[0]?.mimeType ?? '';
  if (type === 'application/pdf') return 'pdf';
  if (WORD_TYPES.includes(type)) return 'word';
  if (POWERPOINT_TYPES.includes(type)) return 'powerpoint';
  return 'images';
}

/** Word and PowerPoint files cannot be shown in a browser, so students download them and open them in Office. */
export const isOffice = (kind: DocumentKind): kind is 'word' | 'powerpoint' => kind === 'word' || kind === 'powerpoint';

export const OFFICE_LABEL = {
  word: { name: 'Word document', app: 'Word' },
  powerpoint: { name: 'PowerPoint presentation', app: 'PowerPoint' },
} as const;
