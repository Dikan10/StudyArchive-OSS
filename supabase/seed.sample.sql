-- SAMPLE DATA FOR LOCAL DEVELOPMENT ONLY.
-- These colleges, departments and courses are placeholders so the app can be
-- exercised before GVU's real academic structure is loaded. Replace them with
-- the university's actual colleges, departments, levels and courses before launch.

with c as (
  insert into colleges (name, slug) values
    ('Sample College of Science', 'sample-science'),
    ('Sample College of Humanities', 'sample-humanities')
  returning id, slug
), d as (
  insert into departments (college_id, name, slug)
  select c.id, v.name, v.slug
  from c join (values
    ('sample-science',    'Sample Computer Science', 'sample-computer-science'),
    ('sample-science',    'Sample Biochemistry',     'sample-biochemistry'),
    ('sample-humanities', 'Sample English',          'sample-english')
  ) as v(college_slug, name, slug) on v.college_slug = c.slug
  returning id, slug
), co as (
  insert into courses (department_id, course_code, course_title)
  select d.id, v.code, v.title
  from d join (values
    ('sample-computer-science', 'CSC 101', 'Introduction to Computer Science'),
    ('sample-computer-science', 'CSC 201', 'Data Structures'),
    ('sample-biochemistry',     'BCH 101', 'General Biochemistry'),
    ('sample-english',          'ENG 101', 'Use of English')
  ) as v(dept_slug, code, title) on v.dept_slug = d.slug
  returning id, course_code
)
insert into course_levels (course_id, level_id)
select co.id, l.id
from co join levels l on l.name = case co.course_code
  when 'CSC 201' then '200 Level' else '100 Level' end;
