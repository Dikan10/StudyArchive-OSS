/**
 * Students type course codes by hand, so "csc101", "CSC 101" and " Csc  101 " must be one course.
 * A code is stored as "CSC 101"; two codes match when they are equal ignoring case and spaces.
 */

/** "csc101" becomes "CSC 101". Anything that is not letters followed by digits is only upper-cased and tidied. */
export function normalizeCourseCode(raw: string): string {
  const s = raw.normalize('NFKC').replace(/\s+/g, ' ').trim().toUpperCase();
  const m = /^([A-Z]+) ?(\d[A-Z0-9./-]*)$/.exec(s);
  return m ? `${m[1]} ${m[2]}` : s;
}

/** What two codes are compared by: upper case, no spaces. The unique index on `courses` uses the same rule. */
export const courseCodeKey = (raw: string): string => normalizeCourseCode(raw).replace(/ /g, '');

/** A usable course code has letters and digits, as in CSC 101. */
export function isPlausibleCourseCode(raw: string): boolean {
  const s = raw.trim();
  return s.length >= 3 && s.length <= 40 && /[A-Za-z]/.test(s) && /\d/.test(s);
}

export const normalizeCourseTitle = (raw: string): string => raw.normalize('NFKC').replace(/\s+/g, ' ').trim();

/** The same comparison as `courseCodeKey`, written for SQL. Keep the two in step. */
export const COURSE_KEY_SQL = `upper(regexp_replace(course_code, '\\s+', '', 'g'))`;
