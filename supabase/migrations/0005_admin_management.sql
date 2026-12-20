-- StudyArchive: administrator management. The owner, and sessions that end when a password changes.
--
-- 1. password_changed_at. Signing in gives a session that lasts several hours. Changing the password must end the
--    sessions opened before it (someone may hold a copy of the old one), so the session check compares the time a
--    session was opened with this column. Null means the password has not been changed since the account was made:
--    every session counts.
--
-- 2. The owner. Only the owner, the original administrator, can add other administrators and switch their accounts off
--    or on. The earliest account becomes the owner here, and nothing changes if an owner exists already. After this,
--    `npm run admin:create` makes the first account an owner when there is none.
--
-- Run this after 0004_function_search_path.sql. It adds a column and changes one value, so it is safe on a database that
-- already holds administrators and does not disturb the code that is running while you apply it.

alter table admins add column password_changed_at timestamptz;

update admins
   set role = 'owner'
 where id = (select id from admins order by created_at, id limit 1)
   and not exists (select 1 from admins where role = 'owner');
