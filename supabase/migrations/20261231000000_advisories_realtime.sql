-- Module 1: live advisory updates (Supabase Realtime).
-- Adds the advisories table ("updates") to Supabase's realtime publication, so open pages hear about new, edited and
-- ended advisories without a refresh (src/modules/advisories/live.js).
-- Run once after 20261230030000_complaint_pins.sql (SQL Editor, or: npx supabase db push). Safe to run again.
--
-- No new access policy is needed. Realtime checks the existing select policy (updates_read in
-- 20261108000000_advisories.sql) for every listener, with their own sign-in:
--   visitors   are sent changes to Published and Ended advisories only, never drafts;
--   staff      are also sent changes to drafts.
-- The replica identity stays at its default, so a change message never carries the old values of a row.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'updates'
  ) then
    alter publication supabase_realtime add table public.updates;
  end if;
end $$;
