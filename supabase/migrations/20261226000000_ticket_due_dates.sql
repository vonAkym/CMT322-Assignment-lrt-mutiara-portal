-- Module 4: a due date on each ticket, so staff can see which work is late.
--   * Admins set, change or clear it. The Construction Team and Government Officers see it on their own tickets.
--   * Residents are not shown it: track_ticket does not return it. A signed-in resident who sent the ticket can still
--     read it through the API (policy tickets_read covers the whole row), so it is not a secret.
-- "Overdue" is not stored. The website works it out: the due date has passed and the ticket is not Resolved
-- (isOverdue in src/modules/admin/tickets.js).
-- Run once after 20261114000000_staff_own_tickets.sql (SQL Editor, or: npx supabase db push).

alter table public.tickets add column due_on date;

-- The same check as in 20261113000000_admin_complete.sql, with the due date added to what only admins may change.
create or replace function public.guard_ticket_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.priority is distinct from old.priority or new.assigned_to is distinct from old.assigned_to
     or new.escalated_at is distinct from old.escalated_at or new.escalation_reason is distinct from old.escalation_reason
     or new.zone_id is distinct from old.zone_id or new.due_on is distinct from old.due_on then
    raise exception 'Only admins can change the priority, assignment, due date or escalation of a ticket' using errcode = '42501';
  end if;
  if not public.can_handle_ticket(old.assigned_to, old.escalated_at) then
    raise exception 'This ticket is not assigned to you' using errcode = '42501';
  end if;
  return new;
end $$;
