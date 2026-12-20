-- StudyArchive: request counters for the limits that protect uploads, reports and administrator sign-in.
--
-- Kept in the database so a limit holds across every server instance (on Vercel, memory is not shared).
-- The key is a keyed hash of the visitor's address, never the address itself. The daily maintenance job
-- removes a counter an hour after its window ended.
--
-- Run this after 0002_courses_from_uploads.sql.

create table rate_limit_hits (
  key      text primary key,
  hits     integer not null,
  reset_at timestamptz not null
);
create index rate_limit_hits_reset_idx on rate_limit_hits (reset_at);

-- Backend-only access, like every other table (see the end of 0001_init.sql).
alter table rate_limit_hits enable row level security;
