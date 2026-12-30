-- Confirmation emails for new complaints: decides whether the Edge Function complaint-email may send one.
-- The email address is not saved with the complaint: staff do not see it, and it is not in the tickets table.
-- Run once after 20261230000000_ticket_visits.sql (SQL Editor, or: npx supabase db push). Safe to run again.

create schema if not exists private;

-- Which complaints already had their email. No address here.
create table if not exists private.complaint_emails (
  ticket_id bigint primary key references public.tickets(id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index if not exists complaint_emails_sent_at_idx on private.complaint_emails (sent_at);

-- How many emails each address was sent in the current clock hour. It holds a hash of the address, not the address,
-- and no ticket; rows from earlier hours are deleted by the next email.
create table if not exists private.email_counts (
  address_hash bytea not null,
  hour timestamptz not null,
  sent int not null default 1,
  primary key (address_hash, hour)
);
alter table private.complaint_emails enable row level security;
alter table private.email_counts enable row level security;
revoke all on private.complaint_emails, private.email_counts from public, anon, authenticated;

-- Returns what the email needs, and notes that it is being sent; null when no email may be sent. The address was typed
-- by someone who may not own it, so this keeps the form from being used to fill a stranger's inbox:
--   * only for a complaint sent in the last 15 minutes, and once for each complaint (complaints have their own limits);
--   * at most 5 an hour to one address (a "+something" part in the name does not make it a new address);
--   * at most 200 in 24 hours in total: Gmail stops an account at about 500 a day, and sign-up emails use it too.
create or replace function public.claim_complaint_email(p_ticket_no text, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_hour timestamptz := date_trunc('hour', now());
  v_address text := lower(trim(p_email));
  v_hash bytea;
  v_sent int;
begin
  select * into v_ticket from public.tickets
    where ticket_no = p_ticket_no and created_at > now() - interval '15 minutes';
  if not found then return null; end if;

  -- Requests that arrive together take turns, so they cannot all count the same number and get past a limit.
  perform pg_advisory_xact_lock(hashtextextended('claim_complaint_email', 0));
  if exists (select 1 from private.complaint_emails where ticket_id = v_ticket.id) then return null; end if;
  if (select count(*) from private.complaint_emails where sent_at > now() - interval '24 hours') >= 200 then
    return null;
  end if;

  v_hash := sha256(convert_to(
    regexp_replace(split_part(v_address, '@', 1), '\+.*$', '') || '@' || split_part(v_address, '@', 2), 'UTF8'));
  delete from private.email_counts where hour < v_hour;
  select sent into v_sent from private.email_counts where address_hash = v_hash and hour = v_hour;
  if v_sent >= 5 then return null; end if;

  insert into private.email_counts as c (address_hash, hour) values (v_hash, v_hour)
    on conflict (address_hash, hour) do update set sent = c.sent + 1;
  insert into private.complaint_emails (ticket_id) values (v_ticket.id);
  return jsonb_build_object('ticket_no', v_ticket.ticket_no, 'category', v_ticket.category, 'created_at', v_ticket.created_at);
end $$;
-- Only the Edge Function (service_role) may call it, never the website itself.
revoke all on function public.claim_complaint_email(text, text) from public, anon, authenticated;
grant execute on function public.claim_complaint_email(text, text) to service_role;
