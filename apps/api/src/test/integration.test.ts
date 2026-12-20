import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pdf, png, startHarness, type Fixture } from './harness.js';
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
} from './officeFixtures.js';

type Harness = Awaited<ReturnType<typeof startHarness>>;
let h: Harness;

before(async () => { h = await startHarness(); }, { timeout: 120_000 });
after(async () => { await h?.stop(); });

interface Meta {
  resourceType?: 'past_question' | 'textbook' | 'lecture_note';
  academicYear?: string | null;
  courseId?: string;
  levelId?: number;
  resourceName?: string;
}

const body = (files: Fixture[], m: Meta = {}) => {
  const isPast = (m.resourceType ?? 'textbook') === 'past_question';
  const courseId = m.courseId ?? h.ctx.courseId;
  return {
    contributorName: 'Ngozi Eze',
    resourceType: m.resourceType ?? 'textbook',
    resourceName: m.resourceName ?? 'Test resource',
    collegeId: h.ctx.collegeId,
    departmentId: h.ctx.departmentId,
    levelId: m.levelId ?? h.ctx.level100,
    courseId,
    courseCode: courseId === h.ctx.course201Id ? 'CSC 201' : 'CSC 101',
    courseTitle: courseId === h.ctx.course201Id ? 'Data Structures' : 'Introduction to Computer Science',
    academicYear: isPast ? (m.academicYear === undefined ? '2023/2024' : m.academicYear) : null,
    files: files.map((f) => ({ name: f.name, mimeType: f.mime, size: f.bytes.length })),
  };
};

/** Runs the full presigned flow: initiate, "upload" to storage, complete. */
async function upload(files: Fixture[], m: Meta = {}, opts: { skip?: number[] } = {}) {
  const init = await h.call('POST', '/uploads/initiate', { body: body(files, m) });
  if (init.status !== 201) return { init, complete: null as null | typeof init };
  init.json.files.forEach((f: { uploadUrl: string }, i: number) => {
    if (opts.skip?.includes(i)) return;
    h.storage.memoryStore.set(f.uploadUrl.replace('memory://put/', ''), files[i]!.bytes);
  });
  const complete = await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} });
  return { init, complete };
}

const published = async (files: Fixture[], m: Meta = {}) => {
  const { complete } = await upload(files, m);
  assert.equal(complete?.status, 200, JSON.stringify(complete?.json));
  return complete!.json.resourceId as string;
};

const count = async (sql: string, params: unknown[] = []) => (await h.one<{ n: number }>(sql, params)).n;
const resourceCount = () => count('select count(*)::int as n from resources');

describe('browsing (FR-01)', () => {
  test('departments belong to their college and courses reflect the selected level', async () => {
    const science = await h.call('GET', '/colleges/sample-science/departments');
    assert.equal(science.status, 200);
    assert.deepEqual(science.json.departments.map((d: any) => d.slug).sort(), ['sample-biochemistry', 'sample-computer-science']);

    const humanities = await h.call('GET', '/colleges/sample-humanities/departments');
    assert.deepEqual(humanities.json.departments.map((d: any) => d.slug), ['sample-english']);

    const mismatch = await h.call('GET', '/colleges/sample-humanities/departments/sample-computer-science');
    assert.equal(mismatch.status, 404, 'a department cannot be reached under an unrelated college');

    const l100 = await h.call('GET', `/courses?departmentId=${h.ctx.departmentId}&levelId=${h.ctx.level100}`);
    assert.deepEqual(l100.json.courses.map((c: any) => c.code), ['CSC 101']);
    const l200 = await h.call('GET', `/courses?departmentId=${h.ctx.departmentId}&levelId=${h.ctx.level200}`);
    assert.deepEqual(l200.json.courses.map((c: any) => c.code), ['CSC 201']);
  });
});

describe('upload validation (FR-03, FR-05)', () => {
  test('academic year is required for past questions only, enforced by the backend', async () => {
    const noYear = await h.call('POST', '/uploads/initiate', { body: body([pdf('v1')], { resourceType: 'past_question', academicYear: null }) });
    assert.equal(noYear.status, 400);
    assert.ok(noYear.json.error.fields.academicYear);

    const badYear = await h.call('POST', '/uploads/initiate', { body: body([pdf('v2')], { resourceType: 'past_question', academicYear: '2023/2025' }) });
    assert.equal(badYear.status, 400);

    const textbook = await h.call('POST', '/uploads/initiate', { body: body([pdf('v3')], { resourceType: 'textbook' }) });
    assert.equal(textbook.status, 201);
    const note = await h.call('POST', '/uploads/initiate', { body: body([pdf('v4')], { resourceType: 'lecture_note' }) });
    assert.equal(note.status, 201);
  });

  test('rejects unsupported types, mixed sets, oversize files and too many images', async () => {
    const exe = { name: 'run.exe', mime: 'application/octet-stream', bytes: Buffer.from('MZ') };
    assert.equal((await h.call('POST', '/uploads/initiate', { body: body([exe]) })).status, 400);

    const liar = { name: 'a.pdf', mime: 'image/png', bytes: Buffer.from('x') };
    assert.equal((await h.call('POST', '/uploads/initiate', { body: body([liar]) })).status, 400, 'extension and MIME must agree');

    const mixed = await h.call('POST', '/uploads/initiate', { body: body([pdf('m1'), png(1)]) });
    assert.equal(mixed.status, 400);
    assert.equal(mixed.json.error.code, 'mixed_files');

    const big = body([pdf('big')]);
    big.files[0]!.size = 6 * 1024 * 1024;
    assert.equal((await h.call('POST', '/uploads/initiate', { body: big })).json.error.code, 'file_too_large');

    const many = await h.call('POST', '/uploads/initiate', { body: body([1, 2, 3, 4, 5, 6].map((n) => png(n))) });
    assert.equal(many.json.error.code, 'too_many_files');
  });

  test('rejects an academic context that does not match the hierarchy', async () => {
    const wrongCollege = { ...body([pdf('c1')]), collegeId: h.ctx.otherCollegeId };
    assert.equal((await h.call('POST', '/uploads/initiate', { body: wrongCollege })).json.error.code, 'invalid_academic_context');

    const wrongLevel = body([pdf('c2')], { courseId: h.ctx.course201Id, levelId: h.ctx.level100 });
    assert.equal((await h.call('POST', '/uploads/initiate', { body: wrongLevel })).json.error.code, 'invalid_academic_context');

    const wrongTitle = { ...body([pdf('c3')]), courseTitle: 'Something else' };
    assert.equal((await h.call('POST', '/uploads/initiate', { body: wrongTitle })).json.error.code, 'invalid_academic_context');
  });
});

describe('publishing, browsing and search (FR-02, FR-06, FR-07)', () => {
  test('a valid PDF is published immediately and found by browse and search', async () => {
    const id = await published([pdf('pub1')], { resourceType: 'past_question', resourceName: 'Harmattan semester exam', academicYear: '2022/2023' });

    const detail = await h.call('GET', `/resources/${id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.resource.status, 'published');
    assert.equal(detail.json.resource.academicYear, '2022/2023');
    assert.equal(detail.json.resource.files.length, 1);

    const list = await h.call('GET', `/resources?courseId=${h.ctx.courseId}&type=past_question`);
    assert.ok(list.json.items.some((r: any) => r.id === id));

    for (const q of ['csc101', 'CSC 101', 'introduction to computer', 'harmattan', 'csc 101 past question', 'past questions']) {
      const res = await h.call('GET', `/search?q=${encodeURIComponent(q)}`);
      assert.equal(res.status, 200, q);
      assert.ok(res.json.items.some((r: any) => r.id === id), `search "${q}" should find the resource`);
    }
    const filtered = await h.call('GET', `/search?q=csc&type=textbook`);
    assert.ok(!filtered.json.items.some((r: any) => r.id === id), 'type filter excludes other types');

    const none = await h.call('GET', '/search?q=zzzzzz-nothing');
    assert.equal(none.json.total, 0);
    assert.equal((await h.call('GET', '/search')).status, 400);

    const link = await h.call('GET', `/resources/${id}/download-link`);
    assert.equal(link.status, 200);
    assert.match(link.json.url, /^memory:\/\/get\//);
    const view = await h.call('GET', detail.json.resource.files[0].viewPath.replace('/api', ''));
    assert.equal(view.status, 302);
    // The website (another origin) embeds this URL in <img>/<iframe>; the browser blocks it unless this is cross-origin.
    assert.equal(view.headers.get('cross-origin-resource-policy'), 'cross-origin');
    // The phone PDF viewer reads the file with fetch(), so it asks for the signed URL as JSON instead of following the redirect.
    const viewLink = await h.call('GET', detail.json.resource.files[0].viewLinkPath.replace('/api', ''));
    assert.equal(viewLink.status, 200);
    assert.match(viewLink.json.url, /^memory:\/\/get\//);
    assert.equal((await h.call('GET', `/resources/${id}/files/00000000-0000-4000-8000-000000000000/view-link`)).status, 404);
    // Every other API response keeps the strict default.
    assert.equal(list.headers.get('cross-origin-resource-policy'), 'same-origin');
  });

  test('textbook and lecture note for the same course are both accepted', async () => {
    await published([pdf('tb1')], { resourceType: 'textbook' });
    await published([pdf('ln1')], { resourceType: 'lecture_note' });
  });

  test('opening the reader counts as a document view, not as a second open', async () => {
    const id = await published([pdf('reader1')], { resourceName: 'Reader test resource' });
    await h.call('GET', `/resources/${id}`);
    await h.call('GET', `/resources/${id}?src=reader`);
    // Analytics writes are fire-and-forget, so give them a moment.
    let counts: Record<string, number> = {};
    for (let i = 0; i < 20; i++) {
      const rows = await h.db.query<{ event: string; n: number }>('select event, count(*)::int as n from analytics_events where resource_id = $1 group by event', [id]);
      counts = Object.fromEntries(rows.map((r) => [r.event, r.n]));
      if (counts.resource_open && counts.document_view) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(counts.resource_open, 1, 'the resource page counts one open');
    assert.equal(counts.document_view, 1, 'the reader counts one view');
  });

  test('LIKE wildcards in a search are treated as plain text', async () => {
    const res = await h.call('GET', `/search?q=${encodeURIComponent('%')}`);
    assert.equal(res.status, 200);
    assert.equal(res.json.total, 0);
  });

  test('a typo still leads somewhere: the closest courses and resources are offered when nothing matches exactly', async () => {
    await published([pdf('typo1')], { resourceType: 'textbook', resourceName: 'Programming fundamentals handbook' });
    const search = (q: string) => h.call('GET', `/search?q=${encodeURIComponent(q)}`);

    const course = await search('Data Strucures'); // a letter missing
    assert.equal(course.status, 200);
    assert.equal(course.json.total, 0);
    assert.deepEqual(course.json.courses, []);
    assert.ok(course.json.suggestions.courses.some((c: any) => c.code === 'CSC 201'), 'Data Structures is offered');

    const words = await search('Computr Science');
    assert.ok(words.json.suggestions.courses.some((c: any) => c.code === 'CSC 101'), 'Introduction to Computer Science is offered');

    const resource = await search('Programing fundamentals');
    assert.ok(resource.json.suggestions.resources.some((r: any) => r.name === 'Programming fundamentals handbook'), 'the resource is offered');

    for (const nonsense of ['zzzzqqqq', 'xy']) {
      const none = await search(nonsense);
      assert.deepEqual(none.json.suggestions, { courses: [], resources: [] }, `nothing is near "${nonsense}"`);
    }

    // A search that works is left alone.
    const exact = await search('csc 201');
    assert.ok(exact.json.courses.length > 0);
    assert.deepEqual(exact.json.suggestions, { courses: [], resources: [] });
  });
});

describe('upload reliability (FR-04, section 10.3)', () => {
  test('a file that is not really a PDF is rejected, deleted and never published', async () => {
    const before = await resourceCount();
    const fake: Fixture = { name: 'evil.pdf', mime: 'application/pdf', bytes: Buffer.from('MZ\x90\x00 pretend to be a pdf, definitely an executable') };
    const { init, complete } = await upload([fake]);
    assert.equal(complete?.status, 422);
    assert.equal(complete?.json.error.code, 'invalid_file');
    assert.equal(await resourceCount(), before);
    const key = init.json.files[0].uploadUrl.replace('memory://put/', '');
    assert.equal(h.storage.memoryStore.has(key), false, 'rejected object is cleaned up');
  });

  test('an interrupted multi-image upload is not published, and can be finished', async () => {
    const pages = [png(101), png(102), png(103)];
    const before = await resourceCount();
    const init = await h.call('POST', '/uploads/initiate', { body: body(pages) });
    const keys: string[] = init.json.files.map((f: any) => f.uploadUrl.replace('memory://put/', ''));
    h.storage.memoryStore.set(keys[0]!, pages[0]!.bytes);
    h.storage.memoryStore.set(keys[2]!, pages[2]!.bytes);

    const partial = await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} });
    assert.equal(partial.status, 422);
    assert.equal(partial.json.error.code, 'upload_incomplete');
    assert.deepEqual(partial.json.error.missingPages, [2]);
    assert.equal(await resourceCount(), before, 'incomplete upload creates no resource');

    h.storage.memoryStore.set(keys[1]!, pages[1]!.bytes);
    const retry = await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} });
    assert.equal(retry.status, 200);

    const detail = await h.call('GET', `/resources/${retry.json.resourceId}`);
    assert.deepEqual(detail.json.resource.files.map((f: any) => [f.pageOrder, f.fileName]), [[1, 'page-101.png'], [2, 'page-102.png'], [3, 'page-103.png']]);

    const status = await h.call('GET', `/uploads/${init.json.uploadId}/status`);
    assert.equal(status.json.status, 'completed');

    // Re-completing is idempotent.
    const again = await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} });
    assert.equal(again.json.resourceId, retry.json.resourceId);
  });

  test('a multi-image resource downloads as one generated PDF, or as a single page', async () => {
    const id = await published([png(111), png(112)]);
    // Publishing already built the combined PDF, so the first student to press Download does not wait for it.
    const prepared = await h.db.query<{ download_pdf_key: string | null }>('select download_pdf_key from resources where id = $1', [id]);
    assert.equal(prepared[0]!.download_pdf_key, `generated/${id}.pdf`);
    assert.ok(h.storage.memoryStore.has(`generated/${id}.pdf`));
    const all = await h.call('GET', `/resources/${id}/download-link`);
    assert.equal(all.status, 200);
    assert.match(all.json.fileName, /\.pdf$/);
    const key = all.json.url.replace('memory://get/', '').split('?')[0];
    assert.match(key, /^generated\//);
    assert.ok(h.storage.memoryStore.get(key)!.subarray(0, 5).equals(Buffer.from('%PDF-')));

    const detail = await h.call('GET', `/resources/${id}`);
    const one = await h.call('GET', `/resources/${id}/download-link?fileId=${detail.json.resource.files[1].id}`);
    assert.equal(one.json.fileName, 'page-112.png');
  });

  test('stale upload sessions expire and their objects are removed', async () => {
    const init = await h.call('POST', '/uploads/initiate', { body: body([pdf('stale')]) });
    const key = init.json.files[0].uploadUrl.replace('memory://put/', '');
    h.storage.memoryStore.set(key, pdf('stale').bytes);
    await h.db.query(`update upload_sessions set expires_at = now() - interval '1 minute' where id = $1`, [init.json.uploadId]);
    assert.ok((await h.uploads.expireStaleUploads()) >= 1);
    assert.equal(h.storage.memoryStore.has(key), false);
    const complete = await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} });
    assert.equal(complete.status, 410);
  });
});

describe('duplicate detection (FR-08)', () => {
  test('exact duplicate file is rejected, even for another course, year or type', async () => {
    const first = await published([pdf('dup-a')], { resourceName: 'Original' });
    const before = await resourceCount();

    const again = await upload([pdf('dup-a', 'renamed.pdf')]);
    assert.equal(again.complete?.status, 409);
    assert.equal(again.complete?.json.error.code, 'duplicate_resource');
    assert.deepEqual(again.complete?.json.error.existing, { id: first, name: 'Original' });

    const other = await upload([pdf('dup-a')], { courseId: h.ctx.course201Id, levelId: h.ctx.level200, resourceType: 'past_question', academicYear: '2020/2021' });
    assert.equal(other.complete?.status, 409);
    assert.equal(await resourceCount(), before);
  });

  test('different documents for the same course and different years are accepted', async () => {
    await published([pdf('y1')], { resourceType: 'past_question', academicYear: '2021/2022' });
    await published([pdf('y2')], { resourceType: 'past_question', academicYear: '2022/2023' });
  });

  test('an identical ordered image set is rejected; sharing one image is also rejected as a duplicate file', async () => {
    await published([png(201), png(202)], { resourceName: 'Set one' });

    const same = await upload([png(201), png(202)]);
    assert.equal(same.complete?.json.error.code, 'duplicate_resource');

    const sharesOne = await upload([png(201), png(299)]);
    assert.equal(sharesOne.complete?.json.error.code, 'duplicate_file');

    const single = await upload([png(202)]);
    assert.equal(single.complete?.status, 409, 'the same image uploaded alone is a duplicate');

    const fresh = await upload([png(298), png(297)]);
    assert.equal(fresh.complete?.status, 200);
  });

  test('simultaneous identical uploads publish exactly one resource', async () => {
    const before = await resourceCount();
    const file = pdf('race');
    const results = await Promise.all([upload([file]), upload([file]), upload([file])]);
    const statuses = results.map((r) => r.complete?.status).sort();
    assert.deepEqual(statuses, [200, 409, 409]);
    assert.equal(await resourceCount(), before + 1);
  });
});

describe('reporting and flagging workflow (FR-09, FR-10)', () => {
  let id: string;
  const report = (anon: string, reason = 'incorrect_document', description?: string) =>
    h.call('POST', `/resources/${id}/reports`, { body: { reason, description }, headers: { 'X-Anon-Id': anon.padEnd(20, 'x') } });

  before(async () => { id = await published([pdf('reported')], { resourceName: 'Reported resource' }); });

  test('reports are validated and stored with their reason', async () => {
    assert.equal((await h.call('POST', `/resources/${id}/reports`, { body: { reason: 'nonsense' } })).status, 400);
    assert.equal((await h.call('POST', `/resources/${id}/reports`, { body: { reason: 'other', description: 'x'.repeat(501) } })).status, 400);
    const ok = await report('student-one', 'wrong_course_categorization', 'This is a CSC 201 paper');
    assert.equal(ok.status, 201);
    const stored = await h.one('select reason, description from reports where resource_id = $1', [id]);
    assert.equal(stored.reason, 'wrong_course_categorization');
  });

  test('the same anonymous reporter cannot report twice', async () => {
    const again = await report('student-one');
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'already_reported');
  });

  test('three qualifying reports flag the resource with a visible warning', async () => {
    assert.equal((await h.call('GET', `/resources/${id}`)).json.resource.status, 'published');
    await report('student-two');
    assert.equal((await h.call('GET', `/resources/${id}`)).json.resource.warning, null, 'two reports do not warn');
    await report('student-three');
    const detail = await h.call('GET', `/resources/${id}`);
    assert.equal(detail.json.resource.status, 'flagged');
    assert.ok(detail.json.resource.warning);
    const link = await h.call('GET', `/resources/${id}/download-link`);
    assert.equal(link.status, 200, 'flagged resources stay downloadable');
    const list = await h.call('GET', `/resources?courseId=${h.ctx.courseId}`);
    assert.equal(list.json.items.find((r: any) => r.id === id).status, 'flagged');
  });

  test('the configured further threshold hides the resource from every public route, and nothing is deleted', async () => {
    await report('student-four'); await report('student-five');
    assert.equal((await h.call('GET', `/resources/${id}`)).json.resource.status, 'flagged');
    await report('student-six');

    assert.equal((await h.call('GET', `/resources/${id}`)).status, 404);
    assert.equal((await h.call('GET', `/resources/${id}/download-link`)).status, 404);
    assert.equal((await h.call('GET', `/resources/${id}/files/${(await h.one('select id from resource_files where resource_id=$1', [id])).id}/view`)).status, 404);
    assert.equal((await h.call('GET', `/resources/${id}/files/${(await h.one('select id from resource_files where resource_id=$1', [id])).id}/view-link`)).status, 404, 'hidden resources give no preview link either');
    assert.ok(!(await h.call('GET', `/resources?courseId=${h.ctx.courseId}`)).json.items.some((r: any) => r.id === id));
    assert.ok(!(await h.call('GET', '/search?q=reported')).json.items.some((r: any) => r.id === id));
    assert.equal((await report('student-seven')).status, 404, 'hidden resources cannot be reported');

    const row = await h.one('select status from resources where id = $1', [id]);
    assert.equal(row.status, 'temporarily_hidden', 'reports never delete');
    assert.equal(await count('select count(*)::int as n from resource_files where resource_id = $1', [id]), 1);

    const log = await h.db.query('select action, admin_id from admin_actions where resource_id = $1 order by created_at', [id]);
    assert.deepEqual(log.map((a: any) => a.action), ['flag', 'hide']);
    assert.ok(log.every((a: any) => a.admin_id === null), 'automatic actions are recorded as system actions');
  });

  test('thresholds are configurable through app_settings', async () => {
    await h.db.query(`update app_settings set value = '1' where key = 'report_flag_threshold'`);
    const other = await published([pdf('threshold')]);
    await h.call('POST', `/resources/${other}/reports`, { body: { reason: 'other' }, headers: { 'X-Anon-Id': 'threshold-reporter-1' } });
    assert.equal((await h.call('GET', `/resources/${other}`)).json.resource.status, 'flagged');
    await h.db.query(`update app_settings set value = '3' where key = 'report_flag_threshold'`);
  });
});

describe('administration (FR-11)', () => {
  let id: string;
  let cookie: string;
  const email = 'moderator@example.com';
  const password = 'correct-horse-battery';

  before(async () => {
    await h.createAdmin(email, password);
    id = await published([pdf('admin-target')], { resourceName: 'Admin target' });
    for (let i = 1; i <= 6; i++) {
      await h.call('POST', `/resources/${id}/reports`, { body: { reason: 'inappropriate_content', description: `report ${i}` }, headers: { 'X-Anon-Id': `admin-flow-reporter-${i}` } });
    }
  });

  test('public users cannot use any admin endpoint', async () => {
    for (const path of ['/admin/me', '/admin/resources', `/admin/resources/${id}`, '/admin/actions', '/admin/metrics', '/admin/colleges']) {
      assert.equal((await h.call('GET', path)).status, 401, path);
    }
    assert.equal((await h.call('POST', '/admin/departments', { body: { collegeId: h.ctx.collegeId, name: 'Not allowed' } })).status, 401);
    for (const action of ['hide', 'restore', 'delete']) {
      assert.equal((await h.call('POST', `/admin/resources/${id}/${action}`, { body: { reason: 'trying it out' } })).status, 401, action);
    }
    assert.equal((await h.call('GET', '/admin/me', { cookie: 'gvu_admin=not-a-real-token' })).status, 401);
  });

  test('sign-in rejects wrong credentials and accepts the right ones', async () => {
    assert.equal((await h.loginCookie(email, 'wrong-password')).status, 401);
    assert.equal((await h.loginCookie('nobody@example.com', password)).status, 401);
    const ok = await h.loginCookie(email, password);
    assert.equal(ok.status, 200);
    assert.ok(ok.cookie);
    cookie = ok.cookie!;
    const me = await h.call('GET', '/admin/me', { cookie });
    assert.equal(me.json.admin.email, email);
  });

  test('a deactivated administrator loses access immediately', async () => {
    await h.createAdmin('gone@example.com', password);
    const { cookie: c } = await h.loginCookie('gone@example.com', password);
    assert.equal((await h.call('GET', '/admin/me', { cookie: c })).status, 200);
    await h.db.query(`update admins set is_active = false where email = 'gone@example.com'`);
    assert.equal((await h.call('GET', '/admin/me', { cookie: c })).status, 403);
  });

  test('the queue shows hidden resources with report counts and reasons', async () => {
    const queue = await h.call('GET', '/admin/resources', { cookie });
    const row = queue.json.items.find((r: any) => r.id === id);
    assert.equal(row.status, 'temporarily_hidden');
    assert.equal(row.reportCount, 6);
    assert.equal(row.reasons.inappropriate_content, 6);

    const detail = await h.call('GET', `/admin/resources/${id}`, { cookie });
    assert.equal(detail.json.reports.length, 6);
    assert.equal(detail.json.resource.files.length, 1, 'admins can inspect hidden resources');
    assert.ok(detail.json.actions.length >= 2);
  });

  test('every decision needs a reason and valid current state', async () => {
    assert.equal((await h.call('POST', `/admin/resources/${id}/restore`, { body: {}, cookie })).status, 400);
    assert.equal((await h.call('POST', `/admin/resources/${id}/restore`, { body: { reason: 'abc' }, cookie })).status, 400);
    assert.equal((await h.call('POST', `/admin/resources/${id}/hide`, { body: { reason: 'already hidden' }, cookie })).status, 409);
  });

  test('restoring makes the resource public again and clears its open reports', async () => {
    const res = await h.call('POST', `/admin/resources/${id}/restore`, { body: { reason: 'Reviewed; content is fine' }, cookie });
    assert.equal(res.status, 200);
    const detail = await h.call('GET', `/resources/${id}`);
    assert.equal(detail.json.resource.status, 'published');
    assert.equal(detail.json.resource.warning, null);
    assert.equal(await count(`select count(*)::int as n from reports where resource_id = $1 and status = 'dismissed'`, [id]), 6);

    // One new report after a restore starts from zero.
    await h.call('POST', `/resources/${id}/reports`, { body: { reason: 'other' }, headers: { 'X-Anon-Id': 'after-restore-reporter-1' } });
    assert.equal((await h.call('GET', `/resources/${id}`)).json.resource.status, 'published');

    const log = await h.call('GET', '/admin/actions', { cookie });
    const entry = log.json.items.find((a: any) => a.resourceId === id && a.action === 'restore');
    assert.equal(entry.adminEmail, email);
    assert.equal(entry.reason, 'Reviewed; content is fine');
  });

  test('an administrator can hide a published resource', async () => {
    assert.equal((await h.call('POST', `/admin/resources/${id}/hide`, { body: { reason: 'Hiding while we check it' }, cookie })).status, 200);
    assert.equal((await h.call('GET', `/resources/${id}`)).status, 404);
  });

  test('permanent deletion removes files from storage and frees the content for re-upload', async () => {
    const file = pdf('admin-target');
    const keys = (await h.db.query<{ storage_key: string }>('select storage_key from resource_files where resource_id = $1', [id])).map((r) => r.storage_key);
    assert.ok(keys.length > 0 && keys.every((k) => h.storage.memoryStore.has(k)));

    const res = await h.call('POST', `/admin/resources/${id}/delete`, { body: { reason: 'Inappropriate, confirmed' }, cookie });
    assert.equal(res.status, 200);
    assert.ok(keys.every((k) => !h.storage.memoryStore.has(k)), 'storage objects are purged');
    assert.equal((await h.one('select status from resources where id = $1', [id])).status, 'deleted');
    assert.equal(await count('select count(*)::int as n from resource_files where resource_id = $1', [id]), 0);
    assert.equal((await h.call('GET', `/resources/${id}`)).status, 404);
    assert.equal((await h.call('POST', `/admin/resources/${id}/restore`, { body: { reason: 'too late to undo' }, cookie })).status, 409);

    const reupload = await upload([file]);
    assert.equal(reupload.complete?.status, 200, 'a deleted resource no longer blocks the same content');
  });

  test('metrics are available to administrators', async () => {
    const m = await h.call('GET', '/admin/metrics', { cookie });
    assert.equal(m.status, 200);
    assert.ok(m.json.library.published > 0);
    assert.ok(m.json.activity.searches >= 1);
  });

  test('an administrator can add a department under a college, and the public pages show it at once', async () => {
    // A college of its own, so the sample colleges the other tests count on stay as they are.
    const college = await h.one<{ id: string }>(`insert into colleges (name, slug) values ('Test College of Law', 'test-law') returning id`);
    const created = await h.call('POST', '/admin/departments', { body: { collegeId: college.id, name: '  Public   International Law ' }, cookie });
    assert.equal(created.status, 201);
    assert.equal(created.json.department.name, 'Public International Law', 'stray spaces are tidied');
    assert.equal(created.json.department.slug, 'public-international-law');
    assert.equal(created.json.department.courseCount, 0);

    const list = await h.call('GET', '/colleges/test-law/departments');
    assert.deepEqual(list.json.departments.map((d: any) => d.name), ['Public International Law']);
    const colleges = await h.call('GET', '/colleges');
    assert.equal(colleges.json.colleges.find((c: any) => c.slug === 'test-law').departmentCount, 1);
    const page = await h.call('GET', '/colleges/test-law/departments/public-international-law');
    assert.equal(page.status, 200);
    assert.deepEqual(page.json.levels, [], 'a new department has no courses until someone uploads a resource for one');

    const admin = await h.call('GET', '/admin/colleges', { cookie });
    assert.equal(admin.status, 200);
    const law = admin.json.colleges.find((c: any) => c.slug === 'test-law');
    assert.deepEqual(law.departments.map((d: any) => [d.name, d.courseCount]), [['Public International Law', 0]]);
    assert.ok(admin.json.colleges.some((c: any) => c.slug === 'sample-science'), 'every college is listed');
  });

  test('department names are checked: too short, unusable, unknown college and duplicates', async () => {
    const { id: collegeId } = await h.one<{ id: string }>(`select id from colleges where slug = 'test-law'`);
    const add = (body: unknown) => h.call('POST', '/admin/departments', { body, cookie });
    assert.equal((await add({ collegeId, name: 'ab' })).status, 400);
    assert.equal((await add({ collegeId, name: '!!!???' })).status, 400, 'a name with no letters or numbers has no usable address');
    assert.equal((await add({ collegeId: 'not-a-uuid', name: 'Criminal Law' })).status, 400);
    assert.equal((await add({ collegeId: '00000000-0000-4000-8000-000000000000', name: 'Criminal Law' })).status, 404);

    const sameName = await add({ collegeId, name: 'public international law' });
    assert.equal(sameName.status, 409, 'the same name in another case is a duplicate');
    assert.equal(sameName.json.error.code, 'department_exists');
    assert.ok(sameName.json.error.fields.name);
    assert.equal((await add({ collegeId, name: 'Public-International Law' })).status, 409, 'so is a name that would get the same address');

    // Two administrators adding the same department at the same moment: one wins, the other is told it exists.
    const both = await Promise.all([add({ collegeId, name: 'Land Law' }), add({ collegeId, name: 'Land Law' })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);

    // The same name is fine in a different college.
    const other = await h.one<{ id: string }>(`insert into colleges (name, slug) values ('Test College of Arts', 'test-arts') returning id`);
    assert.equal((await h.call('POST', '/admin/departments', { body: { collegeId: other.id, name: 'Public International Law' }, cookie })).status, 201);
  });

  test('an administrator can rename a college, and its web address stays the same', async () => {
    const college = await h.one<{ id: string }>(`insert into colleges (name, slug) values ('Test Colege of Rename', 'test-rename') returning id`);
    const rename = (name: string, withCookie = true) =>
      h.call('PATCH', `/admin/colleges/${college.id}`, { body: { name }, ...(withCookie ? { cookie } : {}) });

    const fixed = await rename('  Test  College of   Rename ');
    assert.equal(fixed.status, 200);
    assert.deepEqual(fixed.json.college, { id: college.id, name: 'Test College of Rename', slug: 'test-rename' });
    const list = await h.call('GET', '/colleges');
    assert.ok(list.json.colleges.some((c: any) => c.slug === 'test-rename' && c.name === 'Test College of Rename'), 'the public list shows the new name');

    assert.equal((await rename('test college of rename')).status, 200, 'a change of case alone is allowed');
    const taken = await rename('TEST COLLEGE OF LAW');
    assert.equal(taken.status, 409, 'another college already has this name');
    assert.equal(taken.json.error.code, 'college_exists');
    assert.ok(taken.json.error.fields.name);
    assert.equal((await rename('ab')).status, 400);
    assert.equal((await rename('!!!???')).status, 400, 'a name with no letters or numbers is refused');
    assert.equal((await h.call('PATCH', '/admin/colleges/00000000-0000-4000-8000-000000000000', { body: { name: 'Anything Here' }, cookie })).status, 404);
    assert.equal((await h.call('PATCH', '/admin/colleges/not-a-uuid', { body: { name: 'Anything Here' }, cookie })).status, 404);
    assert.equal((await rename('Signed Out Rename', false)).status, 401, 'visitors who are not signed in cannot rename');
  });

  test('an administrator can rename a department; names stay unique inside a college', async () => {
    const { id: lawId } = await h.one<{ id: string }>(`select id from colleges where slug = 'test-law'`);
    const { id: artsId } = await h.one<{ id: string }>(`select id from colleges where slug = 'test-arts'`);
    const add = async (collegeId: string, name: string) =>
      (await h.call('POST', '/admin/departments', { body: { collegeId, name }, cookie })).json.department as { id: string };
    const contract = await add(lawId, 'Contrct Law'); // misspelt on purpose
    const tort = await add(lawId, 'Tort Law');

    const fixed = await h.call('PATCH', `/admin/departments/${contract.id}`, { body: { name: 'Contract  Law' }, cookie });
    assert.equal(fixed.status, 200);
    assert.deepEqual(fixed.json.department, { id: contract.id, name: 'Contract Law', slug: 'contrct-law' }, 'the web address does not change');
    const page = await h.call('GET', '/colleges/test-law/departments/contrct-law');
    assert.equal(page.status, 200, 'the old link still works');
    assert.equal(page.json.department.name, 'Contract Law');

    const clash = await h.call('PATCH', `/admin/departments/${tort.id}`, { body: { name: 'contract law' }, cookie });
    assert.equal(clash.status, 409);
    assert.equal(clash.json.error.code, 'department_exists');
    assert.ok(clash.json.error.fields.name);

    const history = await add(artsId, 'History');
    assert.equal((await h.call('PATCH', `/admin/departments/${history.id}`, { body: { name: 'Tort Law' }, cookie })).status, 200, 'the same name is fine in another college');
    assert.equal((await h.call('PATCH', `/admin/departments/${tort.id}`, { body: { name: 'x' }, cookie })).status, 400);
    assert.equal((await h.call('PATCH', '/admin/departments/00000000-0000-4000-8000-000000000000', { body: { name: 'Anything Here' }, cookie })).status, 404);
    assert.equal((await h.call('PATCH', `/admin/departments/${tort.id}`, { body: { name: 'Delict Law' } })).status, 401);
  });

  test('an administrator can list a department\'s courses and correct a course code and title', async () => {
    const college = await h.one<{ id: string }>(`insert into colleges (name, slug) values ('Test College of Editing', 'test-editing') returning id`);
    const dept = await h.one<{ id: string }>(`insert into departments (college_id, name, slug) values ($1, 'Test Editing Dept', 'test-editing-dept') returning id`, [college.id]);
    const a = await h.one<{ id: string }>(`insert into courses (department_id, course_code, course_title) values ($1, 'EDT 101', 'Intro to Editing') returning id`, [dept.id]);
    const b = await h.one<{ id: string }>(`insert into courses (department_id, course_code, course_title) values ($1, 'EDT 102', 'More Editing') returning id`, [dept.id]);
    await h.one('insert into course_levels (course_id, level_id) values ($1, $2)', [a.id, h.ctx.level100]);
    const patch = (id: string, body: unknown, withCookie = true) =>
      h.call('PATCH', `/admin/courses/${id}`, { body, ...(withCookie ? { cookie } : {}) });

    const list = await h.call('GET', `/admin/courses?departmentId=${dept.id}`, { cookie });
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.courses.map((c: any) => [c.code, c.title, c.levels, c.resourceCount]), [
      ['EDT 101', 'Intro to Editing', ['100 Level'], 0],
      ['EDT 102', 'More Editing', [], 0],
    ]);

    const retitled = await patch(a.id, { title: '  Introduction   to Editing ' });
    assert.equal(retitled.status, 200);
    assert.deepEqual(retitled.json.course, { id: a.id, code: 'EDT 101', title: 'Introduction to Editing' });
    const recoded = await patch(a.id, { code: 'edt103' });
    assert.equal(recoded.json.course.code, 'EDT 103', 'a code is kept in the usual form');
    const publicList = await h.call('GET', `/courses?departmentId=${dept.id}&levelId=${h.ctx.level100}`);
    assert.deepEqual(publicList.json.courses.map((c: any) => [c.code, c.title]), [['EDT 103', 'Introduction to Editing']], 'the public pages show the corrected course');

    const clash = await patch(b.id, { code: 'EDT103' });
    assert.equal(clash.status, 409, 'the same code in another spelling is the same course');
    assert.equal(clash.json.error.code, 'course_exists');
    assert.ok(clash.json.error.fields.code);
    assert.equal((await patch(b.id, {})).status, 400, 'nothing to change');
    assert.equal((await patch(b.id, { code: 'editing' })).status, 400, 'a code needs letters and digits');
    assert.equal((await patch(b.id, { title: 'ab' })).status, 400);
    assert.equal((await patch('00000000-0000-4000-8000-000000000000', { title: 'Anything Here' })).status, 404);
    assert.equal((await patch(b.id, { title: 'Signed Out Edit' }, false)).status, 401);
    assert.equal((await h.call('GET', `/admin/courses?departmentId=${dept.id}`)).status, 401);
    assert.equal((await h.call('GET', '/admin/courses', { cookie })).status, 400, 'a department is required');
  });
});

describe('Word and PowerPoint files', () => {
  test('are published as one document and download as themselves, with their own type', async () => {
    const cases = [
      [docx('office-a'), WORD_MIME],
      [pptx('office-b'), POWERPOINT_MIME],
      [doc('office-c'), LEGACY_WORD_MIME],
      [ppt('office-d'), LEGACY_POWERPOINT_MIME],
    ] as const;
    for (const [fixture, mime] of cases) {
      const id = await published([fixture], { resourceName: `Office ${fixture.name}` });
      const detail = await h.call('GET', `/resources/${id}`);
      assert.equal(detail.json.resource.fileCount, 1, fixture.name);
      assert.equal(detail.json.resource.files[0].mimeType, mime, fixture.name);
      assert.equal(detail.json.resource.files[0].fileName, fixture.name);

      const link = await h.call('GET', `/resources/${id}/download-link`);
      assert.equal(link.status, 200, fixture.name);
      assert.equal(link.json.fileName, fixture.name);
      const url = new URL(String(link.json.url).replace('memory://', 'http://memory/'));
      assert.equal(url.searchParams.get('disposition'), 'attachment', 'a download, never shown inside the page');
      assert.equal(url.searchParams.get('type'), mime);
      // What is downloaded is exactly what was uploaded, and no PDF was built from it.
      assert.ok(h.storage.memoryStore.get(url.pathname.replace('/get/', ''))!.equals(fixture.bytes), fixture.name);
      assert.equal((await h.one<{ k: string | null }>('select download_pdf_key as k from resources where id = $1', [id])).k, null);
    }
  });

  test('from a computer with no Office installed, they arrive with no type and are still accepted, stored with the right one', async () => {
    const withoutType: Fixture = { ...docx('office-notype'), mime: '' };
    const genericType: Fixture = { ...pptx('office-generic'), mime: 'application/octet-stream' };
    for (const [fixture, mime] of [[withoutType, WORD_MIME], [genericType, POWERPOINT_MIME]] as const) {
      const { init, complete } = await upload([fixture]);
      assert.equal(init.status, 201, JSON.stringify(init.json));
      assert.equal(init.json.files[0].mimeType, mime, 'the browser is told which type to send');
      assert.equal(complete?.status, 200, JSON.stringify(complete?.json));
    }
  });

  test('a file that says it is something else, another Office file, and combinations are refused before anything is sent', async () => {
    const initiate = (files: Fixture[]) => h.call('POST', '/uploads/initiate', { body: body(files) });
    assert.equal((await initiate([{ ...docx('r1'), mime: 'application/pdf' }])).status, 400, 'a Word file that says it is a PDF');
    for (const name of ['sheet.xlsx', 'macros.docm', 'slides.pptm', 'notes.rtf']) {
      const res = await initiate([{ name, mime: '', bytes: Buffer.from('x') }]);
      assert.equal(res.status, 400, name);
      assert.equal(res.json.error.code, 'unsupported_file', name);
    }
    for (const combination of [[docx('r2'), docx('r3')], [pptx('r4'), png(7)], [docx('r5'), pdf('r5')]]) {
      assert.equal((await initiate(combination)).json.error.code, 'mixed_files');
    }
  });

  test('a file that is not really a Word or PowerPoint file is rejected, deleted and never published', async () => {
    const before = await resourceCount();
    const whole = docx('fake6').bytes;
    const fakes: [string, Fixture][] = [
      ['a PDF named .docx', { name: 'fake1.docx', mime: WORD_MIME, bytes: pdf('fake1').bytes }],
      ['plain text named .pptx', { name: 'fake2.pptx', mime: POWERPOINT_MIME, bytes: Buffer.from('not a presentation, only text') }],
      ['a spreadsheet named .docx', { name: 'fake3.docx', mime: WORD_MIME, bytes: xlsxBytes('fake3') }],
      ['another ZIP named .pptx', { name: 'fake4.pptx', mime: POWERPOINT_MIME, bytes: plainZipBytes('fake4') }],
      ['a presentation named .docx', { name: 'fake5.docx', mime: WORD_MIME, bytes: pptx('fake5').bytes }],
      ['a cut-off .docx', { name: 'fake6.docx', mime: WORD_MIME, bytes: whole.subarray(0, whole.length - 10) }],
      ['a spreadsheet named .doc', { name: 'fake7.doc', mime: LEGACY_WORD_MIME, bytes: oleBytes('Workbook', 'fake7') }],
    ];
    for (const [what, fixture] of fakes) {
      const { init, complete } = await upload([fixture]);
      assert.equal(complete?.status, 422, what);
      assert.equal(complete?.json.error.code, 'invalid_file', what);
      assert.match(complete?.json.error.message, /is not a real (Word document|PowerPoint presentation)/, what);
      assert.equal(h.storage.memoryStore.has(init.json.files[0].uploadUrl.replace('memory://put/', '')), false, `${what}: the stored file is deleted`);
    }
    assert.equal(await resourceCount(), before);
  });

  test('a file with macros is refused, whether it is a renamed macro-enabled file or an older format', async () => {
    const before = await resourceCount();
    for (const fixture of [docxWithMacros('mac1'), doc('mac2', undefined, { macros: true }), ppt('mac3', undefined, { macros: true })]) {
      const { init, complete } = await upload([fixture]);
      assert.equal(complete?.status, 422, fixture.name);
      assert.equal(complete?.json.error.code, 'macros_not_allowed', fixture.name);
      assert.match(complete?.json.error.message, /contains macros/);
      assert.ok(complete?.json.error.fields['files.0'], 'the problem is shown beside the file');
      assert.equal(h.storage.memoryStore.has(init.json.files[0].uploadUrl.replace('memory://put/', '')), false, `${fixture.name}: the stored file is deleted`);
    }
    assert.equal(await resourceCount(), before);
  });

  test('the same Word file cannot be uploaded twice, under another name or for another course', async () => {
    await published([docx('dup-office')], { resourceName: 'First copy' });
    const again = await upload([docx('dup-office', 'renamed.docx')], { resourceName: 'Second copy', courseId: h.ctx.course201Id, levelId: h.ctx.level200 });
    assert.equal(again.complete?.status, 409);
    assert.match(again.complete?.json.error.code, /^duplicate_/);
  });

  test('the upload limits list the Office types', async () => {
    const limits = await h.call('GET', '/uploads/limits');
    assert.ok(limits.json.allowedTypes.includes(WORD_MIME));
    assert.ok(limits.json.allowedTypes.includes(POWERPOINT_MIME));
    assert.ok(limits.json.allowedExtensions.includes('docx') && limits.json.allowedExtensions.includes('ppt'));
  });
});

describe('administrators (decision 7)', () => {
  const password = 'correct-horse-battery';
  const strong = 'a-fresh-long-password';
  let cookie: string;
  let myId: string;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const add = (email: string, pw: string) => h.call('POST', '/admin/admins', { body: { email, password: pw }, cookie });
  const sessionCookie = (res: { headers: Headers }) => res.headers.getSetCookie().find((c) => c.startsWith('gvu_admin='))?.split(';')[0];

  before(async () => {
    await h.createAdmin('owner@example.com', password, 'owner'); // the original administrator, the only one who manages the others
    cookie = (await h.loginCookie('owner@example.com', password)).cookie!;
    myId = (await h.call('GET', '/admin/me', { cookie })).json.admin.id;
  });

  test('only a signed-in administrator can see or change administrators', async () => {
    assert.equal((await h.call('GET', '/admin/admins')).status, 401);
    assert.equal((await h.call('POST', '/admin/admins', { body: { email: 'x@example.com', password: strong } })).status, 401);
    assert.equal((await h.call('PATCH', `/admin/admins/${myId}`, { body: { isActive: false } })).status, 401);
    assert.equal((await h.call('POST', '/admin/password', { body: { currentPassword: password, newPassword: strong } })).status, 401);
  });

  test('only the owner can manage administrators, while every administrator can change their own password', async () => {
    await h.createAdmin('helper@example.com', password); // an ordinary administrator
    const helper = (await h.loginCookie('helper@example.com', password)).cookie!;
    const refused = [
      await h.call('GET', '/admin/admins', { cookie: helper }),
      await h.call('POST', '/admin/admins', { body: { email: 'sneaky@example.com', password: strong }, cookie: helper }),
      await h.call('PATCH', `/admin/admins/${myId}`, { body: { isActive: false }, cookie: helper }),
    ];
    for (const res of refused) {
      assert.equal(res.status, 403);
      assert.equal(res.json.error.code, 'owner_only');
    }
    assert.equal(await h.one<{ n: number }>(`select count(*)::int as n from admins where email = 'sneaky@example.com'`).then((r) => r.n), 0, 'nothing was added');
    assert.equal((await h.call('GET', '/admin/me', { cookie })).status, 200, 'the owner was not switched off');
    // Their own password is still theirs to change: a wrong current password is a field error, not "not allowed".
    const own = await h.call('POST', '/admin/password', { body: { currentPassword: 'not-the-password', newPassword: strong }, cookie: helper });
    assert.equal(own.status, 400);
    assert.equal(own.json.error.code, 'current_password_wrong');
  });

  test('the list shows every account and marks yours, and never includes a password', async () => {
    const res = await h.call('GET', '/admin/admins', { cookie });
    assert.equal(res.status, 200);
    const mine = res.json.admins.find((a: any) => a.id === myId);
    assert.equal(mine.email, 'owner@example.com');
    assert.equal(mine.role, 'owner');
    assert.equal(mine.isYou, true);
    assert.equal(mine.isActive, true);
    assert.ok(!/password|hash|scrypt/i.test(JSON.stringify(res.json)), 'no password or hash in the answer');
  });

  test('an administrator can add another, who can then sign in; the email is kept in lower case', async () => {
    const res = await add('  New.Person@Example.com ', strong);
    assert.equal(res.status, 201);
    assert.equal(res.json.admin.email, 'new.person@example.com');
    assert.equal(res.json.admin.role, 'admin', 'an added administrator is not an owner');
    assert.equal(res.json.admin.isActive, true);
    assert.equal(res.json.admin.isYou, false);
    assert.ok(!/password|hash|scrypt/i.test(JSON.stringify(res.json)), 'no password or hash in the answer');
    assert.equal((await h.loginCookie('new.person@example.com', strong)).status, 200);
    assert.equal((await h.loginCookie('new.person@example.com', 'a-wrong-long-password')).status, 401);
  });

  test('a repeat email is refused under the field, in any letter case', async () => {
    const res = await add('OWNER@example.com', strong);
    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, 'admin_exists');
    assert.ok(res.json.error.fields.email);
  });

  test('the details are checked: a bad email, a short password, a missing one', async () => {
    const badEmail = await add('not-an-email', strong);
    assert.equal(badEmail.status, 400);
    assert.ok(badEmail.json.error.fields.email);
    const short = await add('someone@example.com', 'too-short');
    assert.equal(short.status, 400);
    assert.ok(short.json.error.fields.password);
    const missing = await h.call('POST', '/admin/admins', { body: { email: 'someone@example.com' }, cookie });
    assert.equal(missing.status, 400);
    assert.equal(await h.one<{ n: number }>(`select count(*)::int as n from admins where email = 'someone@example.com'`).then((r) => r.n), 0, 'nothing was saved');
  });

  test('an administrator can switch another off and on, and the other loses access at once', async () => {
    const other = await add('temp.admin@example.com', strong);
    const otherId = other.json.admin.id;
    const opened = (await h.loginCookie('temp.admin@example.com', strong)).cookie!;
    assert.equal((await h.call('GET', '/admin/me', { cookie: opened })).status, 200);

    const off = await h.call('PATCH', `/admin/admins/${otherId}`, { body: { isActive: false }, cookie });
    assert.equal(off.status, 200);
    assert.equal(off.json.admin.isActive, false);
    assert.equal((await h.call('GET', '/admin/me', { cookie: opened })).status, 403, 'the open session stops working');
    assert.equal((await h.loginCookie('temp.admin@example.com', strong)).status, 401, 'and so does signing in');

    const listed = (await h.call('GET', '/admin/admins', { cookie })).json.admins;
    assert.equal(listed[listed.length - 1].email, 'temp.admin@example.com', 'switched-off accounts are listed after the active ones');

    const on = await h.call('PATCH', `/admin/admins/${otherId}`, { body: { isActive: true }, cookie });
    assert.equal(on.json.admin.isActive, true);
    assert.equal((await h.loginCookie('temp.admin@example.com', strong)).status, 200);
  });

  test('you cannot switch yourself off, and an unknown account or a bad request is refused', async () => {
    const self = await h.call('PATCH', `/admin/admins/${myId}`, { body: { isActive: false }, cookie });
    assert.equal(self.status, 400);
    assert.equal(self.json.error.code, 'cannot_change_yourself');
    assert.equal((await h.call('GET', '/admin/me', { cookie })).status, 200, 'still signed in');
    assert.equal((await h.call('PATCH', '/admin/admins/00000000-0000-4000-8000-000000000000', { body: { isActive: false }, cookie })).status, 404);
    assert.equal((await h.call('PATCH', '/admin/admins/not-an-id', { body: { isActive: false }, cookie })).status, 404);
    const someone = (await h.call('GET', '/admin/admins', { cookie })).json.admins.find((a: any) => !a.isYou);
    assert.equal((await h.call('PATCH', `/admin/admins/${someone.id}`, { body: { isActive: 'no' }, cookie })).status, 400);
  });

  test('changing your password needs the current one, ends older sessions and keeps the one in use', async () => {
    await h.createAdmin('changer@example.com', password);
    const a = (await h.loginCookie('changer@example.com', password)).cookie!; // the session that makes the change
    const b = (await h.loginCookie('changer@example.com', password)).cookie!; // another place they are signed in
    await sleep(1100); // a session records the time it was opened in whole seconds

    const wrong = await h.call('POST', '/admin/password', { body: { currentPassword: 'not-the-password', newPassword: 'a-brand-new-password' }, cookie: a });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.json.error.code, 'current_password_wrong');
    assert.ok(wrong.json.error.fields.currentPassword);
    assert.equal((await h.call('GET', '/admin/me', { cookie: a })).status, 200, 'a wrong attempt changes nothing');

    const ok = await h.call('POST', '/admin/password', { body: { currentPassword: password, newPassword: 'a-brand-new-password' }, cookie: a });
    assert.equal(ok.status, 200);
    const fresh = sessionCookie(ok);
    assert.ok(fresh, 'a new session is issued to the one that made the change');
    assert.equal((await h.call('GET', '/admin/me', { cookie: fresh })).status, 200);
    assert.equal((await h.call('GET', '/admin/me', { cookie: a })).status, 401, 'the session that was open before the change has ended');
    assert.equal((await h.call('GET', '/admin/me', { cookie: b })).status, 401, 'so has the other place');
    assert.equal((await h.loginCookie('changer@example.com', password)).status, 401, 'the old password no longer works');
    assert.equal((await h.loginCookie('changer@example.com', 'a-brand-new-password')).status, 200);
  });

  test('a new password must be long enough and different from the current one', async () => {
    const short = await h.call('POST', '/admin/password', { body: { currentPassword: password, newPassword: 'short' }, cookie });
    assert.equal(short.status, 400);
    assert.ok(short.json.error.fields.newPassword);
    const same = await h.call('POST', '/admin/password', { body: { currentPassword: password, newPassword: password }, cookie });
    assert.equal(same.status, 400);
    assert.ok(same.json.error.fields.newPassword);
    const missing = await h.call('POST', '/admin/password', { body: { newPassword: strong }, cookie });
    assert.equal(missing.status, 400);
    assert.equal((await h.loginCookie('owner@example.com', password)).status, 200, 'nothing was changed');
  });

  test('the command-line script makes the first account and, run again, recovers one: new password, switched on, older sessions ended', async () => {
    // The way back in if the only administrator forgets their password, so it is run for real against the test database.
    const apiDir = fileURLToPath(new URL('../..', import.meta.url));
    const run = (email: string, pw: string) => {
      const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/scripts/createAdmin.ts', email, pw], { cwd: apiDir, env: process.env, encoding: 'utf8' });
      assert.equal(result.status, 0, `the script failed: ${result.stderr}`);
    };
    run('  Script.Person@Example.com ', 'first-script-password');
    assert.equal((await h.loginCookie('script.person@example.com', 'first-script-password')).status, 200, 'saved in lower case');
    const older = (await h.loginCookie('script.person@example.com', 'first-script-password')).cookie!;

    await h.db.query(`update admins set is_active = false where email = 'script.person@example.com'`);
    await sleep(1100);
    run('script.person@example.com', 'second-script-password');
    assert.equal((await h.call('GET', '/admin/me', { cookie: older })).status, 401, 'the older session ended');
    assert.equal((await h.loginCookie('script.person@example.com', 'first-script-password')).status, 401);
    assert.equal((await h.loginCookie('script.person@example.com', 'second-script-password')).status, 200, 'and the account is switched on again');
    assert.equal(await h.one<{ n: number }>(`select count(*)::int as n from admins where email = 'script.person@example.com'`).then((r) => r.n), 1, 'still one account');
    // An owner exists, so the new account is an ordinary administrator, and running the script again left its role alone.
    assert.equal((await h.one<{ role: string }>(`select role from admins where email = 'script.person@example.com'`)).role, 'admin');

    // With no owner yet, the first account the script makes becomes the owner.
    await h.db.query(`update admins set role = 'admin' where role = 'owner'`);
    run('first.owner@example.com', 'first-owner-password');
    assert.equal((await h.one<{ role: string }>(`select role from admins where email = 'first.owner@example.com'`)).role, 'owner');
    await h.db.query(`update admins set role = 'admin' where email = 'first.owner@example.com'`);
    await h.db.query(`update admins set role = 'owner' where email = 'owner@example.com'`); // as it was
  });
});

describe('courses created by uploads (decision 11)', () => {
  // A department of its own, so the sample courses the other tests count on stay as they are.
  let medicine: { collegeId: string; departmentId: string };
  before(async () => {
    const college = await h.one<{ id: string }>(`insert into colleges (name, slug) values ('Test College of Medicine', 'test-medicine') returning id`);
    const department = await h.one<{ id: string }>(
      `insert into departments (college_id, name, slug) values ($1, 'Test Anatomy', 'test-anatomy') returning id`,
      [college.id],
    );
    medicine = { collegeId: college.id, departmentId: department.id };
  });

  /** The body of an upload for a course that is not in the library yet (no courseId). */
  const fresh = (files: Fixture[], over: Record<string, unknown> = {}) => ({
    ...body(files),
    collegeId: medicine.collegeId,
    departmentId: medicine.departmentId,
    levelId: h.ctx.level100,
    courseId: null,
    courseCode: 'ANA 101',
    courseTitle: 'Gross Anatomy',
    ...over,
  });
  async function send(files: Fixture[], over: Record<string, unknown> = {}) {
    const init = await h.call('POST', '/uploads/initiate', { body: fresh(files, over) });
    if (init.status !== 201) return { init, complete: null as null | typeof init };
    init.json.files.forEach((f: { uploadUrl: string }, i: number) => h.storage.memoryStore.set(f.uploadUrl.replace('memory://put/', ''), files[i]!.bytes));
    return { init, complete: await h.call('POST', `/uploads/${init.json.uploadId}/complete`, { body: {} }) };
  }
  const coursesHere = () => count('select count(*)::int as n from courses where department_id = $1', [medicine.departmentId]);

  test('the first upload for a course creates it, with its level, and the public pages show it', async () => {
    assert.equal(await coursesHere(), 0);
    const { init, complete } = await send([pdf('ana1')], { courseCode: 'ana101', courseTitle: '  Gross   Anatomy ' });
    assert.equal(init.status, 201);
    assert.equal(complete?.status, 200, JSON.stringify(complete?.json));

    const course = await h.one<{ id: string; course_code: string; course_title: string }>(
      'select id, course_code, course_title from courses where department_id = $1', [medicine.departmentId]);
    assert.equal(course.course_code, 'ANA 101', 'the code is kept in the usual form');
    assert.equal(course.course_title, 'Gross Anatomy', 'stray spaces are tidied');
    assert.equal(await count('select count(*)::int as n from course_levels where course_id = $1 and level_id = $2', [course.id, h.ctx.level100]), 1);
    const resource = await h.one('select course_id, level_id from resources where id = $1', [complete!.json.resourceId]);
    assert.deepEqual(resource, { course_id: course.id, level_id: h.ctx.level100 });

    const list = await h.call('GET', `/courses?departmentId=${medicine.departmentId}&levelId=${h.ctx.level100}`);
    assert.deepEqual(list.json.courses.map((c: any) => [c.code, c.resourceCount]), [['ANA 101', 1]]);
    const levels = await h.call('GET', `/departments/${medicine.departmentId}/levels`);
    assert.deepEqual(levels.json.levels.map((l: any) => l.id), [h.ctx.level100], 'the department now has a level to browse');
  });

  test('the same code in another spelling uses the existing course, and its record keeps its title', async () => {
    const before = await coursesHere();
    const { complete } = await send([pdf('ana2')], { courseCode: 'Ana101', courseTitle: 'Something else entirely' });
    assert.equal(complete?.status, 200, JSON.stringify(complete?.json));
    assert.equal(await coursesHere(), before, 'no second course');
    const row = await h.one('select c.course_title as title, count(r.id)::int as resources from courses c join resources r on r.course_id = c.id where c.department_id = $1 group by c.course_title', [medicine.departmentId]);
    assert.deepEqual(row, { title: 'Gross Anatomy', resources: 2 });
  });

  test('a known course uploaded at another level is offered at that level as well', async () => {
    const { complete } = await send([pdf('ana3')], { courseCode: 'ANA 101', levelId: h.ctx.level200 });
    assert.equal(complete?.status, 200, JSON.stringify(complete?.json));
    const list = await h.call('GET', `/courses?departmentId=${medicine.departmentId}&levelId=${h.ctx.level200}`);
    assert.deepEqual(list.json.courses.map((c: any) => c.code), ['ANA 101']);
  });

  test('a course is only created when the resource is published', async () => {
    const before = await coursesHere();
    const abandoned = await h.call('POST', '/uploads/initiate', { body: fresh([pdf('ana4')], { courseCode: 'ANA 401', courseTitle: 'Never Finished' }) });
    assert.equal(abandoned.status, 201, 'started but never completed');
    const damaged = await send([{ name: 'bad.pdf', mime: 'application/pdf', bytes: Buffer.from('this is not a pdf at all') }], { courseCode: 'ANA 402', courseTitle: 'Damaged File' });
    assert.equal(damaged.complete?.status, 422, 'a file that fails the content check');
    const duplicate = await send([pdf('ana1')], { courseCode: 'ANA 403', courseTitle: 'Duplicate File' });
    assert.equal(duplicate.complete?.status, 409, 'a file that is already in the library');
    assert.equal(await coursesHere(), before, 'none of the three left a course behind');
  });

  test('two uploads for the same new course at the same moment make one course', async () => {
    const results = await Promise.all([
      send([pdf('race-a')], { courseCode: 'ANA 501', courseTitle: 'Race Course' }),
      send([pdf('race-b')], { courseCode: 'ana501', courseTitle: 'Race Course' }),
    ]);
    assert.deepEqual(results.map((r) => r.complete?.status), [200, 200]);
    assert.equal(await count(`select count(*)::int as n from courses where department_id = $1 and course_code = 'ANA 501'`, [medicine.departmentId]), 1);
    assert.equal(
      await count(`select count(*)::int as n from resources r join courses c on c.id = r.course_id where c.department_id = $1 and c.course_code = 'ANA 501'`, [medicine.departmentId]),
      2,
    );
  });

  test('a new course is checked: code, title, college, department, level, and a switched-off course', async () => {
    const reject = (over: Record<string, unknown>) =>
      h.call('POST', '/uploads/initiate', { body: fresh([pdf(`check-${Math.random()}`)], over) });
    const noDigits = await reject({ courseCode: 'anatomy' });
    assert.equal(noDigits.status, 400);
    assert.ok(noDigits.json.error.fields.courseCode, 'a code needs letters and digits');
    const shortTitle = await reject({ courseTitle: 'ab' });
    assert.equal(shortTitle.status, 400);
    assert.ok(shortTitle.json.error.fields.courseTitle);
    assert.equal((await reject({ collegeId: h.ctx.otherCollegeId })).json.error.code, 'invalid_academic_context');
    assert.equal((await reject({ levelId: 999 })).json.error.code, 'invalid_academic_context');
    assert.equal((await reject({ departmentId: '00000000-0000-4000-8000-000000000000' })).json.error.code, 'invalid_academic_context');

    await h.one(`update courses set is_active = false where department_id = $1 and course_code = 'ANA 501'`, [medicine.departmentId]);
    const off = await reject({ courseCode: 'ana501' });
    assert.equal(off.status, 400);
    assert.ok(off.json.error.fields.courseCode, 'a switched-off course cannot be uploaded to, even by typing its code');
    await h.one(`update courses set is_active = true where department_id = $1 and course_code = 'ANA 501'`, [medicine.departmentId]);
  });

  test('the level list has every level, for the upload form', async () => {
    const res = await h.call('GET', '/levels');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.levels.map((l: any) => l.name), ['100 Level', '200 Level', '300 Level', '400 Level', '500 Level']);
  });
});

describe('scheduled maintenance and shared rate limits', () => {
  test('request counters live in the database, are keyed by a hash and not the address, and start over after their window', async () => {
    const { PostgresRateLimitStore } = await import('../rateLimitStore.js');
    const store = new PostgresRateLimitStore('test-scope');
    store.init({ windowMs: 60_000 } as any);
    const hit = async (who: string) => (await store.increment(who)).totalHits;

    assert.deepEqual([await hit('203.0.113.7'), await hit('203.0.113.7'), await hit('203.0.113.8')], [1, 2, 1]);
    const keys = await h.db.query<{ key: string }>(`select key from rate_limit_hits where key like 'test-scope:%'`);
    assert.equal(keys.length, 2);
    assert.ok(keys.every((k) => !k.key.includes('203.0.113')), 'the address itself is never stored');

    await store.decrement('203.0.113.7');
    assert.equal(await hit('203.0.113.7'), 2, 'a decrement takes one off');
    await h.db.query(`update rate_limit_hits set reset_at = now() - interval '1 second' where key like 'test-scope:%'`);
    assert.equal(await hit('203.0.113.7'), 1, 'once the window has passed the count starts over');
    await store.resetKey('203.0.113.7');
    assert.equal(await hit('203.0.113.7'), 1, 'a reset forgets the visitor');
  });

  test('the maintenance job needs its secret, clears out abandoned uploads and enforces the retention schedule', async () => {
    const run = (token?: string) => h.call('GET', '/internal/maintenance', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    assert.equal((await run()).status, 401, 'no secret');
    assert.equal((await run('wrong-secret')).status, 401, 'the wrong secret');

    // Old and recent examples of everything the schedule covers.
    const resourceId = await published([pdf('retention-resource')], { resourceName: 'Retention test resource' });
    const report = (anon: string) =>
      h.call('POST', `/resources/${resourceId}/reports`, { body: { reason: 'incorrect_document', description: 'retention test' }, headers: { 'X-Anon-Id': anon } });
    assert.equal((await report('retention-reporter-one-padding-aaaa')).status, 201);
    assert.equal((await report('retention-reporter-two-padding-bbbb')).status, 201);
    await h.db.query(`update reports set reviewed_at = now() - interval '13 months' where anonymous_report_key = (select anonymous_report_key from reports where resource_id = $1 order by created_at limit 1)`, [resourceId]);
    await h.db.query(`update reports set reviewed_at = now() - interval '1 month' where resource_id = $1 and reviewed_at is null`, [resourceId]);

    await h.db.query(`insert into analytics_events (event, created_at) values ('retention-old', now() - interval '14 months'), ('retention-new', now() - interval '1 month')`);

    const failed = async (daysAgo: number) => {
      const init = await h.call('POST', '/uploads/initiate', { body: body([pdf(`retention-upload-${daysAgo}`)]) });
      assert.equal(init.status, 201);
      await h.db.query(`update upload_sessions set status = 'failed', failure_code = 'test', created_at = now() - ($2::int * interval '1 day') where id = $1`, [init.json.uploadId, daysAgo]);
      return init.json.uploadId as string;
    };
    const oldUpload = await failed(31);
    const recentUpload = await failed(2);

    await h.db.query(`insert into rate_limit_hits (key, hits, reset_at) values ('retention:old', 1, now() - interval '2 hours'), ('retention:new', 1, now() + interval '1 hour')`);

    const done = await run('test-cron-secret');
    assert.equal(done.status, 200, JSON.stringify(done.json));
    assert.equal(done.json.ok, true);
    assert.equal(done.json.purged.reports, 1, 'one report was reviewed more than 12 months ago');
    assert.equal(done.json.purged.activityRecords, 1, 'one activity record is older than 13 months');
    assert.equal(done.json.purged.uploadSessions, 1, 'one failed upload is older than 30 days');
    assert.equal(done.json.purged.rateLimitCounters, 1, 'one counter ended more than an hour ago');

    assert.equal(await count('select count(*)::int as n from reports where resource_id = $1', [resourceId]), 1, 'the recently reviewed report stays');
    assert.equal(await count(`select count(*)::int as n from analytics_events where event in ('retention-old', 'retention-new')`), 1);
    assert.equal(await count('select count(*)::int as n from upload_sessions where id = $1', [oldUpload]), 0);
    assert.equal(await count('select count(*)::int as n from upload_sessions where id = $1', [recentUpload]), 1, 'a recent failure is kept for now');
    assert.equal(await count(`select count(*)::int as n from rate_limit_hits where key like 'retention:%'`), 1);
    assert.equal(await resourceCount() > 0, true, 'resources and their files are never part of the purge');
  });
});

describe('API hardening', () => {
  test('errors never leak internals and unknown routes are JSON 404s', async () => {
    const res = await h.call('GET', '/nope');
    assert.equal(res.status, 404);
    assert.equal(res.json.error.code, 'not_found');
    const bad = await h.call('GET', '/resources/not-a-uuid');
    assert.equal(bad.status, 404);
    const badJson = await fetch(`${h.base}/uploads/initiate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, 'invalid_json');
  });
});
