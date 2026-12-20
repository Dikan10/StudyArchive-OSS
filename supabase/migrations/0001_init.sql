-- GVU Academic Resource Library: initial schema (PRD section 11).
-- Run against Supabase PostgreSQL. All access goes through the Express API
-- using a server-side connection string; RLS is enabled with no policies so the
-- public PostgREST/anon API exposes nothing.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create type resource_type   as enum ('past_question', 'textbook', 'lecture_note');
create type resource_status as enum ('published', 'flagged', 'temporarily_hidden', 'deleted');
create type report_reason   as enum ('incorrect_document', 'wrong_course_categorization', 'duplicate_resource', 'inappropriate_content', 'other');
create type report_status   as enum ('new', 'reviewed', 'resolved', 'dismissed');
create type upload_status   as enum ('pending', 'finalizing', 'completed', 'failed', 'expired');

create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- 11.1 colleges -------------------------------------------------------------
create table colleges (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  slug       text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11.2 departments ----------------------------------------------------------
create table departments (
  id         uuid primary key default gen_random_uuid(),
  college_id uuid not null references colleges(id) on delete restrict,
  name       text not null,
  slug       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, slug),
  unique (college_id, name)
);
create index departments_college_idx on departments (college_id);

-- 11.3 levels ---------------------------------------------------------------
create table levels (
  id         smallint generated always as identity primary key,
  name       text not null unique,
  sort_order smallint not null
);

-- 11.4 courses (+ join table for courses offered at several levels) ----------
create table courses (
  id            uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id) on delete restrict,
  course_code   text not null,
  course_title  text not null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (department_id, course_code)
);
create index courses_department_idx on courses (department_id);
create index courses_code_trgm  on courses using gin (course_code  gin_trgm_ops);
create index courses_title_trgm on courses using gin (course_title gin_trgm_ops);

create table course_levels (
  course_id uuid     not null references courses(id) on delete cascade,
  level_id  smallint not null references levels(id)  on delete restrict,
  primary key (course_id, level_id)
);
create index course_levels_level_idx on course_levels (level_id);

-- 11.5 resources ------------------------------------------------------------
-- level_id is stored because "Level" is required resource metadata (PRD 6.4)
-- and a course can be offered at more than one level.
create table resources (
  id               uuid primary key default gen_random_uuid(),
  course_id        uuid not null references courses(id) on delete restrict,
  level_id         smallint not null references levels(id) on delete restrict,
  resource_type    resource_type not null,
  resource_name    text not null check (char_length(resource_name) between 3 and 200),
  contributor_name text not null check (char_length(contributor_name) between 2 and 100),
  academic_year    text check (academic_year ~ '^[0-9]{4}/[0-9]{4}$'),
  manifest_hash    text not null,
  status           resource_status not null default 'published',
  report_count     integer not null default 0,
  download_pdf_key text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- Academic year is required only for past questions (PRD 6.4).
  constraint past_question_requires_year check (resource_type <> 'past_question' or academic_year is not null)
);
create index resources_course_status_idx on resources (course_id, status);
create index resources_status_idx        on resources (status);
create index resources_created_idx       on resources (created_at desc);
create index resources_name_trgm         on resources using gin (resource_name gin_trgm_ops);
-- Exact duplicate resource sets are rejected (PRD FR-08). Deleted resources free their hash.
create unique index resources_manifest_unique on resources (manifest_hash) where status <> 'deleted';

-- 11.6 resource_files -------------------------------------------------------
create table resource_files (
  id                 uuid primary key default gen_random_uuid(),
  resource_id        uuid not null references resources(id) on delete cascade,
  storage_key        text not null unique,
  original_file_name text not null,
  mime_type          text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size          bigint not null check (file_size > 0),
  file_hash          text not null,
  page_order         integer not null check (page_order >= 1),
  created_at         timestamptz not null default now(),
  unique (resource_id, page_order),
  -- Exact duplicate file content is rejected (PRD FR-08).
  constraint resource_files_hash_unique unique (file_hash)
);

-- 11.7 reports --------------------------------------------------------------
create table reports (
  id                   uuid primary key default gen_random_uuid(),
  resource_id          uuid not null references resources(id) on delete cascade,
  reason               report_reason not null,
  description          text check (char_length(description) <= 500),
  anonymous_report_key text not null,
  status               report_status not null default 'new',
  created_at           timestamptz not null default now(),
  reviewed_at          timestamptz,
  unique (resource_id, anonymous_report_key)
);
create index reports_resource_status_idx on reports (resource_id, status);

-- 11.8 admin_actions / 11.9 admins ------------------------------------------
create table admins (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  password_hash text not null,
  role          text not null default 'admin',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create table admin_actions (
  id          uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  admin_id    uuid references admins(id) on delete set null, -- null = automatic system action
  action      text not null check (action in ('flag', 'hide', 'restore', 'delete')),
  reason      text not null,
  created_at  timestamptz not null default now()
);
create index admin_actions_created_idx  on admin_actions (created_at desc);
create index admin_actions_resource_idx on admin_actions (resource_id);

-- 11.9 upload sessions, orphan tracking, settings, analytics -----------------
create table upload_sessions (
  id           uuid primary key default gen_random_uuid(),
  status       upload_status not null default 'pending',
  course_id    uuid not null references courses(id),
  level_id     smallint not null references levels(id),
  metadata     jsonb not null,
  resource_id  uuid references resources(id) on delete set null,
  failure_code text,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index upload_sessions_open_idx on upload_sessions (expires_at) where status in ('pending', 'finalizing');

create table upload_files (
  id                 uuid primary key default gen_random_uuid(),
  upload_id          uuid not null references upload_sessions(id) on delete cascade,
  storage_key        text not null unique,
  original_file_name text not null,
  declared_mime      text not null,
  declared_size      bigint not null,
  page_order         integer not null,
  unique (upload_id, page_order)
);

create table orphaned_objects (
  storage_key text primary key,
  reason      text not null,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table app_settings (
  key   text primary key,
  value jsonb not null
);
insert into app_settings (key, value) values
  ('report_flag_threshold', '3'),
  ('report_hide_threshold', '6');

-- Privacy-conscious product analytics (PRD section 15): no raw IPs, no identities.
create table analytics_events (
  id          bigint generated always as identity primary key,
  event       text not null,
  resource_id uuid,
  visitor_key text,
  meta        jsonb,
  created_at  timestamptz not null default now()
);
create index analytics_events_event_idx on analytics_events (event, created_at desc);

-- updated_at triggers -------------------------------------------------------
create trigger colleges_updated    before update on colleges    for each row execute function set_updated_at();
create trigger departments_updated before update on departments for each row execute function set_updated_at();
create trigger courses_updated     before update on courses     for each row execute function set_updated_at();
create trigger resources_updated   before update on resources   for each row execute function set_updated_at();

-- Lock down the Supabase public API: backend-only access ---------------------
alter table colleges         enable row level security;
alter table departments      enable row level security;
alter table levels           enable row level security;
alter table courses          enable row level security;
alter table course_levels    enable row level security;
alter table resources        enable row level security;
alter table resource_files   enable row level security;
alter table reports          enable row level security;
alter table admins           enable row level security;
alter table admin_actions    enable row level security;
alter table upload_sessions  enable row level security;
alter table upload_files     enable row level security;
alter table orphaned_objects enable row level security;
alter table app_settings     enable row level security;
alter table analytics_events enable row level security;

insert into levels (name, sort_order) values
  ('100 Level', 1), ('200 Level', 2), ('300 Level', 3), ('400 Level', 4), ('500 Level', 5);
