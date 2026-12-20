-- GVU's colleges. Run once after the migrations; it is safe to run again (it also corrects a name).
-- Departments are not loaded here: an administrator adds them in the admin area (Departments), so they can be
-- added at any time without touching the database. Courses are not loaded either: the first upload for a course
-- creates it.
insert into colleges (name, slug) values
  ('College of Basic and Applied Sciences', 'basic-and-applied-sciences'),
  ('College of Law', 'law'),
  ('College of Humanities', 'humanities'),
  ('College of Management and Social Science', 'management-and-social-science'),
  ('College of Allied and Health Sciences', 'allied-and-health-sciences')
on conflict (slug) do update set name = excluded.name;
