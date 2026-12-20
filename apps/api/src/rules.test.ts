import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasMacros, looksIntact, manifestHash, mimeAgrees, sniffKind, kindFromFileName, kindFromMime } from './files.js';
import { initiateSchema, isValidAcademicYear, planFiles } from './services/uploads.js';
import {
  LEGACY_POWERPOINT_MIME,
  LEGACY_WORD_MIME,
  POWERPOINT_MIME,
  WORD_MIME,
  doc,
  docx,
  docxWithMacros,
  oleBytes,
  plainZipBytes,
  ppt,
  pptx,
  xlsxBytes,
  zipOf,
} from './test/officeFixtures.js';
import { AppError } from './errors.js';
import { slugify } from './slug.js';
import { courseCodeKey, isPlausibleCourseCode, normalizeCourseCode, normalizeCourseTitle } from './courseCode.js';

const base = {
  contributorName: 'Ada Obi',
  resourceType: 'textbook' as const,
  resourceName: 'Intro to Programming',
  collegeId: '11111111-1111-4111-8111-111111111111',
  departmentId: '22222222-2222-4222-8222-222222222222',
  levelId: 1,
  courseId: '33333333-3333-4333-8333-333333333333',
  courseCode: 'CSC 101',
  courseTitle: 'Intro',
  files: [{ name: 'a.pdf', mimeType: 'application/pdf', size: 1000 }],
};

test('academic year is required only for past questions', () => {
  assert.equal(initiateSchema.safeParse(base).success, true);
  assert.equal(initiateSchema.safeParse({ ...base, resourceType: 'lecture_note' }).success, true);
  assert.equal(initiateSchema.safeParse({ ...base, resourceType: 'past_question' }).success, false);
  assert.equal(initiateSchema.safeParse({ ...base, resourceType: 'past_question', academicYear: '2023/2024' }).success, true);
  assert.equal(initiateSchema.safeParse({ ...base, resourceType: 'past_question', academicYear: '2023/2025' }).success, false);
});

test('course codes typed by hand match whatever the spelling', () => {
  assert.equal(normalizeCourseCode('csc101'), 'CSC 101');
  assert.equal(normalizeCourseCode('  Csc   101 '), 'CSC 101');
  assert.equal(normalizeCourseCode('GST 111.1'), 'GST 111.1');
  assert.equal(normalizeCourseCode('MTH101A'), 'MTH 101A');
  assert.equal(courseCodeKey('CSC 101'), courseCodeKey('csc101'));
  assert.notEqual(courseCodeKey('CSC 101'), courseCodeKey('CSC 102'));
  assert.equal(normalizeCourseTitle('  Operating   Systems '), 'Operating Systems');
  assert.equal(isPlausibleCourseCode('CSC 101'), true);
  assert.equal(isPlausibleCourseCode('computer science'), false, 'a code needs digits');
  assert.equal(isPlausibleCourseCode('101'), false, 'and letters');
  assert.equal(isPlausibleCourseCode('x1'), false, 'and at least 3 characters');
});

test('a course not yet in the library needs a usable code and title; an existing one needs only its id', () => {
  const fresh = { ...base, courseId: null, courseCode: 'csc301', courseTitle: 'Operating Systems' };
  assert.equal(initiateSchema.safeParse(fresh).success, true);
  assert.equal(initiateSchema.safeParse({ ...fresh, courseId: undefined }).success, true);
  assert.equal(initiateSchema.safeParse({ ...fresh, courseCode: 'operating systems' }).success, false);
  assert.equal(initiateSchema.safeParse({ ...fresh, courseTitle: 'OS' }).success, false);
  assert.equal(initiateSchema.safeParse({ ...base, courseCode: 'whatever' }).success, true, 'an existing course is checked against its record, not by the code format');
});

test('department names become short, safe web addresses', () => {
  assert.equal(slugify('Computer Science'), 'computer-science');
  assert.equal(slugify('  Law & Jurisprudence '), 'law-and-jurisprudence');
  assert.equal(slugify('Économie / Gestion'), 'economie-gestion');
  assert.equal(slugify('!!!'), '', 'nothing usable leaves an empty address');
  assert.ok(slugify('x'.repeat(200)).length <= 80);
});

test('academic year format', () => {
  assert.equal(isValidAcademicYear('2023/2024'), true);
  assert.equal(isValidAcademicYear('2023-2024'), false);
  assert.equal(isValidAcademicYear('2024/2023'), false);
});

test('file planning accepts one pdf or several images, never a mix', () => {
  const img = (n: string, type = 'image/png') => ({ name: n, mimeType: type, size: 10 });
  assert.equal(planFiles([{ name: 'a.pdf', mimeType: 'application/pdf', size: 10 }]).length, 1);
  assert.equal(planFiles([img('1.png'), img('2.jpg', 'image/jpeg')]).length, 2);
  assert.throws(() => planFiles([img('1.png'), { name: 'a.pdf', mimeType: 'application/pdf', size: 10 }]), AppError);
  assert.throws(() => planFiles([{ name: 'a.exe', mimeType: 'application/octet-stream', size: 10 }]), AppError);
  assert.throws(() => planFiles([{ name: 'a.pdf', mimeType: 'image/png', size: 10 }]), AppError, 'extension and MIME must agree');
  assert.throws(() => planFiles([{ name: 'big.pdf', mimeType: 'application/pdf', size: 10 * 1024 * 1024 * 1024 }]), AppError);
});

test('file planning also accepts one Word or PowerPoint file, which may arrive without a type', () => {
  const one = (name: string, mimeType: string) => planFiles([{ name, mimeType, size: 10 }]);
  const own = [['a.docx', WORD_MIME], ['a.doc', LEGACY_WORD_MIME], ['a.pptx', POWERPOINT_MIME], ['a.ppt', LEGACY_POWERPOINT_MIME]] as const;
  for (const [name, type] of own) {
    assert.equal(one(name, type).length, 1, `${name} with its own type`);
    // A computer with no Office installed gives these files no type, or only a generic one.
    assert.equal(one(name, '').length, 1, `${name} with no type`);
    assert.equal(one(name, 'application/octet-stream').length, 1, `${name} with a generic type`);
  }
  assert.equal(one('A.DOCX', WORD_MIME)[0]!.kind, 'docx');
  assert.equal(one('slides.pptx', '')[0]!.kind, 'pptx');
  // Other Office files, and a type that says the file is something else, are refused.
  for (const name of ['a.docm', 'a.pptm', 'a.xlsx', 'a.xls', 'a.rtf', 'a.odt', 'a.txt']) {
    assert.throws(() => one(name, ''), AppError, name);
  }
  assert.throws(() => one('a.docx', 'application/pdf'), AppError, 'a Word file that says it is a PDF');
  assert.throws(() => one('a.pptx', 'image/png'), AppError);
  assert.throws(() => one('a.doc', WORD_MIME), AppError, 'an older Word file with the newer type');
});

test('a document is a resource on its own: only images go together', () => {
  const file = (name: string, mimeType: string) => ({ name, mimeType, size: 10 });
  const mixed = (e: unknown) => e instanceof AppError && e.code === 'mixed_files';
  assert.throws(() => planFiles([file('a.docx', WORD_MIME), file('b.docx', WORD_MIME)]), mixed);
  assert.throws(() => planFiles([file('a.pptx', POWERPOINT_MIME), file('1.png', 'image/png')]), mixed);
  assert.throws(() => planFiles([file('a.pdf', 'application/pdf'), file('a.docx', WORD_MIME)]), mixed);
  assert.equal(planFiles([file('1.png', 'image/png'), file('2.png', 'image/png')]).length, 2);
});

test('names and declared types of Office files are read safely', () => {
  assert.equal(kindFromFileName('Lecture 3.PPTX'), 'pptx');
  assert.equal(kindFromFileName('notes.docx'), 'docx');
  assert.equal(kindFromFileName('x.constructor'), null, 'not a lookup on Object.prototype');
  assert.equal(kindFromFileName('x.__proto__'), null);
  assert.equal(kindFromMime(WORD_MIME), 'docx');
  assert.equal(kindFromMime('application/octet-stream'), null);
  assert.equal(mimeAgrees('docx', ''), true);
  assert.equal(mimeAgrees('pdf', ''), false, 'a PDF must say it is one');
  assert.equal(mimeAgrees('png', 'application/octet-stream'), false);
});

test('Word and PowerPoint files are recognised by their contents, never by their names', () => {
  assert.equal(sniffKind(docx('a').bytes), 'docx');
  assert.equal(sniffKind(pptx('a').bytes), 'pptx');
  assert.equal(sniffKind(doc('a').bytes), 'doc');
  assert.equal(sniffKind(ppt('a').bytes), 'ppt');
  // A spreadsheet, any other ZIP, a spreadsheet in the older format, and plain text are none of them.
  assert.equal(sniffKind(xlsxBytes('a')), null);
  assert.equal(sniffKind(plainZipBytes('a')), null);
  assert.equal(sniffKind(oleBytes('Workbook', 'a')), null);
  assert.equal(sniffKind(Buffer.from('just some text')), null);
  // A ZIP with a Word part but no content-types part is not an Office package.
  assert.equal(sniffKind(zipOf({ 'word/document.xml': '<w/>' })), null);
});

test('a cut-off Word or PowerPoint file is not intact', () => {
  const whole = docx('cut').bytes;
  const cut = whole.subarray(0, whole.length - 10); // the end of the ZIP, which lists its parts, is gone
  assert.equal(looksIntact('docx', whole), true);
  assert.equal(looksIntact('docx', cut), false);
  assert.equal(sniffKind(cut), null);
  assert.equal(looksIntact('pptx', pptx('cut').bytes), true);
  assert.equal(looksIntact('doc', doc('cut').bytes), true);
  assert.equal(looksIntact('ppt', ppt('cut').bytes), true);
  assert.equal(looksIntact('doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), false, 'only the start of the file');
});

test('files that carry macros are recognised', () => {
  assert.equal(hasMacros('docx', docxWithMacros('m').bytes), true);
  assert.equal(hasMacros('docx', docx('clean').bytes), false);
  assert.equal(hasMacros('pptx', pptx('clean').bytes), false);
  assert.equal(hasMacros('pptx', zipOf({ '[Content_Types].xml': '<T/>', 'ppt/presentation.xml': '<p/>', 'ppt/vbaProject.bin': Buffer.from('x') })), true);
  assert.equal(hasMacros('doc', doc('m', undefined, { macros: true }).bytes), true);
  assert.equal(hasMacros('doc', doc('clean').bytes), false);
  assert.equal(hasMacros('ppt', ppt('m', undefined, { macros: true }).bytes), true);
  assert.equal(hasMacros('ppt', ppt('clean').bytes), false);
  assert.equal(hasMacros('pdf', Buffer.from('%PDF-1.4')), false);
});

test('content sniffing ignores names and declared types', () => {
  const pdf = Buffer.from('%PDF-1.7\nbody\n%%EOF\n');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('xxIEND')]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9]);
  assert.equal(sniffKind(pdf), 'pdf');
  assert.equal(sniffKind(png), 'png');
  assert.equal(sniffKind(jpg), 'jpeg');
  assert.equal(sniffKind(Buffer.from('MZ executable')), null);
  assert.equal(looksIntact('pdf', pdf), true);
  assert.equal(looksIntact('pdf', Buffer.from('%PDF-1.7 truncated')), false);
  assert.equal(kindFromFileName('x.JPEG'), 'jpeg');
  assert.equal(kindFromMime('image/png'), 'png');
});

test('manifest hash depends on file order', () => {
  assert.notEqual(manifestHash(['a', 'b']), manifestHash(['b', 'a']));
  assert.equal(manifestHash(['a', 'b']), manifestHash(['a', 'b']));
});
