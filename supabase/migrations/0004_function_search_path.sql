-- StudyArchive: pin the search path of the trigger function that stamps updated_at.
--
-- Supabase's database review flags a function that has no fixed search path, because a role could put its own
-- objects ahead of the ones the function means to call. This function only calls now(), which always comes from
-- pg_catalog, so an empty search path changes nothing else.
--
-- Run this after 0003_rate_limits.sql.

alter function set_updated_at() set search_path = '';
