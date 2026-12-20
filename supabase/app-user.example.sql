-- StudyArchive: a database user for the API, with only what it needs. An example, not a migration.
--
-- The API reads and writes the app's tables and nothing else: this user cannot change the schema. Supabase's
-- own "postgres" user can do far more than that, so production connects as this user instead.
--
-- 1. Choose a long random password (letters and digits are enough; avoid characters that need escaping in a URL).
-- 2. Put it in place of the placeholder below and run this file in the SQL editor, as the user that runs your
--    migrations (the default privileges at the end apply to what that user creates later).
-- 3. Connect through the Transaction pooler as  studyarchive_api.<project-ref>  on port 6543. The address is under
--    Connect, Transaction pooler; replace the user and password in it.
--
-- bypassrls: every table has row level security on and no policy, so that Supabase's public API shows nothing.
-- The API is the only reader, so it has to be exempt from those rules, as the postgres user is.

create role studyarchive_api with login bypassrls nosuperuser nocreatedb nocreaterole
  password 'replace-with-a-long-random-password';

grant usage on schema public to studyarchive_api;
grant select, insert, update, delete on all tables in schema public to studyarchive_api;
grant usage, select on all sequences in schema public to studyarchive_api;

-- Tables and sequences that later migrations add get the same rights.
alter default privileges in schema public grant select, insert, update, delete on tables to studyarchive_api;
alter default privileges in schema public grant usage, select on sequences to studyarchive_api;
