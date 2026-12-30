-- The spot of a complaint on the map. People mark it on the Report form, because a street name alone can be ambiguous;
-- staff see it on the ticket. track_ticket does not return it.
-- The older Report form (without a map) keeps working after this: the two new values are optional.
-- RUN THIS BEFORE PUTTING THE WEBSITE LIVE: until then, a complaint with a pin cannot be sent.
-- Run once after 20261230020000_status_emails.sql (SQL Editor, or: npx supabase db push). Safe to run again.

begin;

alter table public.tickets
  add column if not exists lat double precision,
  add column if not exists lng double precision;

-- A pin has both numbers or neither, and lies in Penang (the same box as advisories and the map).
alter table public.tickets drop constraint if exists tickets_pin_check;
alter table public.tickets add constraint tickets_pin_check check (
  (lat is null and lng is null)
  or (lat is not null and lng is not null and lat between 5.17 and 5.53 and lng between 100.14 and 100.5)
);

-- Same as in 20261228010000_complaint_limits.sql, except for the pin. The old function is dropped first: with both, the
-- database could not tell which one a complaint without a pin is meant for. All in one transaction, so there is no gap.
drop function if exists public.submit_ticket(text, text, text, text, text, boolean, smallint);
drop function if exists public.submit_ticket(text, text, text, text, text, boolean, smallint, double precision, double precision);
create function public.submit_ticket(
  p_category text, p_description text, p_location text default null,
  p_photo_path text default null, p_name text default null, p_anonymous boolean default false,
  p_zone_id smallint default null,
  p_lat double precision default null, p_lng double precision default null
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

  insert into public.tickets (category, description, location, photo_path, reporter_name, is_anonymous, reporter_id, zone_id, lat, lng)
  values (
    p_category, p_description, nullif(trim(p_location), ''), p_photo_path,
    case when p_anonymous then null else nullif(trim(p_name), '') end,
    p_anonymous,
    v_reporter,
    p_zone_id,
    p_lat,
    p_lng
  )
  returning ticket_no into v_no;
  return v_no;
end $$;
revoke all on function public.submit_ticket(text, text, text, text, text, boolean, smallint, double precision, double precision) from public;
grant execute on function public.submit_ticket(text, text, text, text, text, boolean, smallint, double precision, double precision) to anon, authenticated;

commit;

-- Tells the API about the new function straight away.
notify pgrst, 'reload schema';
