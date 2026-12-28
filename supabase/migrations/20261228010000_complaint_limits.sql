-- Closes three gaps left after 20261228000000_ticket_security.sql:
--   1. Photos follow the complaint limit. Before, anyone could upload any number of files to ticket-photos without
--      sending a complaint. Now a photo is only accepted for a complaint that was just sent and that names it.
--   2. Each visitor has their own limit (10 an hour for each internet connection). Before, 30 an hour was shared by
--      everyone without an account, so one person could use it up and block all other visitors.
--   3. Location and name have a maximum length, like the description already had.
-- PUT THE WEBSITE LIVE FIRST. The older site uploads the photo before the complaint, which this refuses, so complaints
-- with a photo would fail on it. The newer site works before and after this file is run.
-- Run once after 20261228000000_ticket_security.sql (SQL Editor, or: npx supabase db push). Safe to run again.

-- ---------- 1. Photos only for a complaint that was just sent ----------
-- The site now sends the complaint first, with the photo's (random) name, then uploads the photo under that name.
-- A name can be used once: storage refuses a second file with the same name, and visitors may not replace files.
create or replace function public.can_upload_ticket_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets
    where photo_path = p_name and created_at > now() - interval '15 minutes'
  );
$$;
revoke all on function public.can_upload_ticket_photo(text) from public;
grant execute on function public.can_upload_ticket_photo(text) to anon, authenticated;

create index if not exists tickets_photo_path_idx on public.tickets (photo_path) where photo_path is not null;

drop policy if exists "anyone uploads ticket photos" on storage.objects;
drop policy if exists "photo of a complaint just sent" on storage.objects;
create policy "photo of a complaint just sent" on storage.objects for insert
  to anon, authenticated with check (bucket_id = 'ticket-photos' and public.can_upload_ticket_photo(name));

-- ---------- 2. A limit for each visitor ----------
-- How many complaints without a reporter_id each connection sent in the current clock hour. The private schema is not
-- part of the API, so only the database itself can read this. It holds no ticket number and no exact time, so it does
-- not say who sent which complaint, and rows from earlier hours are deleted by the next complaint.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.visitor_complaints (
  visitor inet not null,
  hour timestamptz not null,
  sent int not null default 1,
  primary key (visitor, hour)
);
alter table private.visitor_complaints enable row level security;
revoke all on private.visitor_complaints from public, anon, authenticated;

-- The visitor's internet address, from the header Cloudflare (in front of every Supabase project) sets itself.
-- x-forwarded-for is not used: a visitor can put any address at its start. One home or phone usually gets a whole
-- IPv6 /64 block, so those count as one. Null when there is no usable address (then only the total limit applies).
create or replace function private.visitor_address() returns inet
language plpgsql stable set search_path = '' as $$
declare v inet;
begin
  v := nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip';
  if family(v) = 6 then v := network(set_masklen(v, 64)); end if;
  return v;
exception when others then
  return null;
end $$;
revoke all on function private.visitor_address() from public;

-- Same as in 20261228000000_ticket_security.sql, except: complaints with no reporter are limited to 10 an hour for each
-- connection, the total for all of them together goes from 30 to 100 (a last resort against many connections at once),
-- and the photo name must look like the ones the site makes. The new refusal has the detail 'visitor'.
create or replace function public.submit_ticket(
  p_category text, p_description text, p_location text default null,
  p_photo_path text default null, p_name text default null, p_anonymous boolean default false,
  p_zone_id smallint default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_no text;
  v_reporter uuid := case when p_anonymous then null else auth.uid() end; -- exactly what is saved as reporter_id
  v_visitor inet;
  v_hour timestamptz := date_trunc('hour', now());
  v_recent int;
begin
  if p_photo_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png)$' then
    raise exception 'The photo name is not valid.' using errcode = '22023';
  end if;

  -- The locks make requests that arrive together take turns, so they cannot all count the same number and get past
  -- the limit. They are released by themselves when the request ends.
  if v_reporter is not null then
    perform pg_advisory_xact_lock(hashtextextended('submit_ticket:' || v_reporter::text, 0));
    select count(*) into v_recent from public.tickets
      where reporter_id = v_reporter and created_at > now() - interval '1 hour';
    if v_recent >= 5 then
      raise exception using errcode = 'P0001',
        message = 'You have sent 5 complaints in the last hour. Please wait before sending another.',
        detail = 'account', hint = 'complaint_rate_limit';
    end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('submit_ticket:no_reporter', 0));
    v_visitor := private.visitor_address();
    if v_visitor is not null then
      delete from private.visitor_complaints where hour < v_hour;
      insert into private.visitor_complaints as c (visitor, hour) values (v_visitor, v_hour)
        on conflict (visitor, hour) do update set sent = c.sent + 1
        returning sent into v_recent;
      -- Raising the error also undoes the count just added, so refused tries do not add up.
      if v_recent > 10 then
        raise exception using errcode = 'P0001',
          message = 'Too many complaints have been sent from your internet connection this hour. Please try again later.',
          detail = 'visitor', hint = 'complaint_rate_limit';
      end if;
    end if;
    select count(*) into v_recent from public.tickets
      where reporter_id is null and created_at > now() - interval '1 hour';
    if v_recent >= 100 then
      raise exception using errcode = 'P0001',
        message = 'Too many complaints have been sent without an account in the last hour. Please try again later.',
        detail = 'no_reporter', hint = 'complaint_rate_limit';
    end if;
  end if;

  insert into public.tickets (category, description, location, photo_path, reporter_name, is_anonymous, reporter_id, zone_id)
  values (
    p_category, p_description, nullif(trim(p_location), ''), p_photo_path,
    case when p_anonymous then null else nullif(trim(p_name), '') end,
    p_anonymous,
    v_reporter,
    p_zone_id
  )
  returning ticket_no into v_no;
  return v_no;
end $$;
revoke all on function public.submit_ticket(text, text, text, text, text, boolean, smallint) from public;
grant execute on function public.submit_ticket(text, text, text, text, text, boolean, smallint) to anon, authenticated;

-- ---------- 3. Longest location and name ----------
-- The Report form stops at the same lengths (LOCATION_MAX and NAME_MAX in src/modules/complaints/ReportPage.jsx).
alter table public.tickets drop constraint if exists tickets_location_length;
alter table public.tickets drop constraint if exists tickets_name_length;
alter table public.tickets
  add constraint tickets_location_length check (char_length(location) <= 200),
  add constraint tickets_name_length check (char_length(reporter_name) <= 100);
