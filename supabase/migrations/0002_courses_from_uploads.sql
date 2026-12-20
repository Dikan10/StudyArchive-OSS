-- StudyArchive: courses are created by uploads.
--
-- The first resource uploaded for a course creates the course, so nobody has to load courses by hand.
-- The course is created in the same transaction that publishes the resource, so a failed or abandoned
-- upload never leaves an empty course behind.
--
-- Run this after 0001_init.sql. It is safe on a database that already holds courses.

-- An upload session can carry a course that does not exist yet (metadata.newCourse).
alter table upload_sessions alter column course_id drop not null;
alter table upload_sessions
  add constraint upload_sessions_course_known
  check (course_id is not null or (metadata -> 'newCourse') is not null);

-- One course per department and code, ignoring case and spaces ("CSC101" is "CSC 101"),
-- even when two uploads for a new course arrive at the same moment.
create unique index courses_department_code_key
  on courses (department_id, upper(regexp_replace(course_code, '\s+', '', 'g')));
