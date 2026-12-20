-- StudyArchive: Word and PowerPoint files can be uploaded, as well as PDFs and images.
--
-- resource_files.mime_type only allowed the three types the library started with. This adds the four Office types
-- (.docx, .doc, .pptx, .ppt). Every row that exists now still passes, so it is safe on a database that holds resources.
--
-- Run this after 0005_admin_management.sql, and BEFORE the website that accepts these files goes live: the first
-- Word or PowerPoint upload would otherwise be refused by the database after the student has waited for it.

alter table resource_files drop constraint if exists resource_files_mime_type_check;

alter table resource_files add constraint resource_files_mime_type_check check (mime_type in (
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint'
));
