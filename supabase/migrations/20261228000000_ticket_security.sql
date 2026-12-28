-- Ticket security: ticket numbers that are hard to guess, and a limit on how many complaints can be sent.
--   1. New ticket numbers end in 6 random characters, e.g. LRT-2026-0003-K7F2QX. Before, they only counted up
--      (LRT-2026-0001, LRT-2026-0002, ...), so anyone could guess other numbers and track_ticket would show the status,
--      location and replies of other people's complaints. Tickets already made keep their numbers.
--   2. submit_ticket accepts at most 5 complaints an hour from each signed-in account, and 30 an hour in total from
--      visitors and complaints sent without a name. Simultaneous requests are counted one at a time (advisory lock).
-- Run once after 20261226010000_names_by_admin_only.sql (SQL Editor, or: npx supabase db push).

-- ---------- 1. Harder-to-guess ticket numbers ----------
-- gen_random_bytes comes from pgcrypto, a secure random source (random() can be predicted). Supabase keeps
-- pgcrypto in the "extensions" schema; this line does nothing when it is already there.
create extension if not exists pgcrypto with schema extensions;

-- Year and sequence stay as before, so numbers still sort and read the same; only the random part is new.
-- The characters leave out 0, O, 1, I and L, which are easy to mix up when a number is read out or typed.
-- 31 characters: only bytes below 248 (8 x 31) are used, so every character is equally likely.
-- The trigger tickets_set_no (20261028000000_init.sql) keeps calling this function. Existing rows are not changed.
create or replace function public.set_ticket_no() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_bytes bytea;
  v_byte int;
begin
  while length(v_code) < 6 loop
    v_bytes := extensions.gen_random_bytes(12);
    for i in 0 .. 11 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and length(v_code) < 6 then
        v_code := v_code || substr(v_chars, v_byte % 31 + 1, 1);
      end if;
    end loop;
  end loop;
  new.ticket_no := 'LRT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.ticket_seq')::text, 4, '0')
    || '-' || v_code;
  return new;
end $$;

-- ---------- 2. Complaint limit ----------
-- Anyone can call submit_ticket, so without a limit one person or script could fill the tickets table in minutes.
-- Limits per rolling hour:
--   * 5 complaints for each signed-in account that sends with its name (counted by reporter_id);
--   * 30 complaints in total for everything with no reporter_id: visitors, and anyone who ticks "Submit without my name".
--     Those complaints are deliberately not linked to anyone, so they can only be counted together.
-- A refused complaint raises an error with hint 'complaint_rate_limit' and detail 'account' or 'no_reporter'; the Report form
-- (src/modules/complaints/api.js, limitReached) turns it into a clear message.

-- Keep the counts cheap as the table grows.
create index if not exists tickets_reporter_created_idx on public.tickets (reporter_id, created_at);
create index if not exists tickets_no_reporter_created_idx on public.tickets (created_at) where reporter_id is null;

-- Same parameters, defaults and return value as the version in 20261113000000_admin_complete.sql, and it saves the ticket
-- in exactly the same way; only the limit check before the insert is new. "create or replace" with the same parameters
-- keeps the existing grants, and they are stated again below.
create or replace function public.submit_ticket(
  p_category text, p_description text, p_location text default null,
  p_photo_path text default null, p_name text default null, p_anonymous boolean default false,
  p_zone_id smallint default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_no text;
  v_reporter uuid := case when p_anonymous then null else auth.uid() end; -- exactly what is saved as reporter_id
  v_recent int;
begin
  -- Two requests arriving together could both count 4 and both be saved. The lock makes them take turns: the second
  -- waits here until the first has finished and saved its ticket, then counts again and sees it. The lock is released
  -- by itself when the request ends. One lock per account, and one shared lock for complaints with no reporter.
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
    select count(*) into v_recent from public.tickets
      where reporter_id is null and created_at > now() - interval '1 hour';
    if v_recent >= 30 then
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
