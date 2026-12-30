-- Module 4: visit check-in. Staff scan the QR code on a resident's ticket when they meet (at the project office, or at
-- the place the resident reported), and the visit is added to the ticket's history with the time and the staff member.
--   * Who may check a ticket in: the same rule as replying (can_handle_ticket): admins every ticket, other staff
--     only the tickets given to them.
--   * One visit a day for each ticket (Malaysia time), so scanning the same code twice does not count twice.
--   * Closes a gap in that rule: for a ticket with no assignee it answered "unknown" instead of "no", so a staff member
--     who is not an admin could reply to an unassigned ticket through the API (the website never offered it).
--   * Residents see the visit when they track the ticket: track_ticket already returns the kind of each entry.
-- Nothing already saved is changed. Safe to run again.
-- Run once after 20261228010000_complaint_limits.sql (SQL Editor, or: npx supabase db push).

-- ---------- A new kind of history entry ----------
-- A visit needs no note; replies and escalations still do.
alter table public.ticket_events drop constraint if exists ticket_events_kind_check;
alter table public.ticket_events drop constraint if exists ticket_events_note_check;
alter table public.ticket_events
  add constraint ticket_events_kind_check check (kind in ('status','reply','escalated','visit')),
  add constraint ticket_events_note_check check (
    kind in ('status','visit') or (note is not null and char_length(trim(note)) between 5 and 1000)
  );

-- ---------- Who may handle a ticket ----------
-- The same rule as in 20261113000000_admin_complete.sql, but always true or false: comparing an empty assignee gives
-- null, and "if not null" lets the request through.
create or replace function public.can_handle_ticket(p_assigned text, p_escalated timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.my_role()
    when 'admin' then true
    when 'construction' then p_assigned = 'Construction Team' or p_assigned = public.my_name()
    when 'government' then p_escalated is not null or p_assigned = 'Government Officers' or p_assigned = public.my_name()
    else false
  end, false);
$$;

-- ---------- Check-in (called with supabase.rpc) ----------
-- Saves the visit and returns the new history entry. A second visit on the same day is refused with the hint
-- 'already_checked_in'; the page (CheckInPage.jsx) then says when the first one was.
create or replace function public.check_in_ticket(p_ticket_id bigint) returns public.ticket_events
language plpgsql security definer set search_path = public as $$
declare v public.ticket_events; t public.tickets;
begin
  if not public.is_staff() then raise exception 'Only staff can check in a visit' using errcode = '42501'; end if;
  -- The lock makes two phones scanning the same code take turns, so only the first one counts.
  select * into t from public.tickets where id = p_ticket_id for update;
  if t.id is null then raise exception 'No such ticket' using errcode = 'P0002'; end if;
  if not public.can_handle_ticket(t.assigned_to, t.escalated_at) then
    raise exception 'This ticket is not assigned to you' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.ticket_events e
    where e.ticket_id = t.id and e.kind = 'visit'
      and (e.created_at at time zone 'Asia/Kuala_Lumpur')::date = (now() at time zone 'Asia/Kuala_Lumpur')::date
  ) then
    raise exception 'This ticket was already checked in today' using errcode = 'P0001', hint = 'already_checked_in';
  end if;
  insert into public.ticket_events (ticket_id, status, kind, created_by)
    values (t.id, t.status, 'visit', auth.uid())
    returning * into v;
  return v;
end $$;
revoke all on function public.check_in_ticket(bigint) from public, anon;
grant execute on function public.check_in_ticket(bigint) to authenticated;
