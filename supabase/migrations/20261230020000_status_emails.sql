-- Emails when a ticket's status changes, to the address given on the Report form.
-- PUT THE WEBSITE LIVE AT THE SAME TIME (or first): from now on the address is kept, and the older Report page says it is not.
-- Run once after 20261230010000_complaint_emails.sql (SQL Editor, or: npx supabase db push). Safe to run again.
-- Using your own Supabase project? Change the address in private.notify_status_change below to your project's.

-- Lets the database call the Edge Function. Requests start after the change is saved, so staff never wait for the email.
create extension if not exists pg_net with schema extensions;

-- The address for each complaint, only when one was given. It is in the private schema, which the website's API cannot
-- reach, so no page can show it, not even to staff.
create table if not exists private.ticket_contacts (
  ticket_id bigint primary key references public.tickets(id) on delete cascade,
  email text not null check (char_length(email) <= 254)
);
-- One row for each status change to email. claimed_at is set when the Edge Function takes it, so it is sent once.
create table if not exists private.status_emails (
  id uuid primary key default gen_random_uuid(),
  ticket_id bigint not null references public.tickets(id) on delete cascade,
  status text not null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
create index if not exists status_emails_ticket_idx on private.status_emails (ticket_id, created_at);
create index if not exists status_emails_claimed_idx on private.status_emails (claimed_at);
alter table private.ticket_contacts enable row level security;
alter table private.status_emails enable row level security;
revoke all on private.ticket_contacts, private.status_emails from public, anon, authenticated;

-- Emails of both kinds sent in the last 24 hours. Both share the limit of 200 (Gmail stops an account at about 500 a day).
create or replace function private.emails_today() returns bigint
language sql stable set search_path = '' as $$
  select (select count(*) from private.complaint_emails where sent_at > now() - interval '24 hours')
       + (select count(*) from private.status_emails where claimed_at > now() - interval '24 hours');
$$;
revoke all on function private.emails_today() from public;

-- Same as in 20261230010000_complaint_emails.sql, except: it keeps the address for the status emails, forgets addresses
-- of complaints that were resolved with nothing new for 30 days, and counts both kinds of email in the daily limit.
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
  if private.emails_today() >= 200 then return null; end if;

  v_hash := sha256(convert_to(
    regexp_replace(split_part(v_address, '@', 1), '\+.*$', '') || '@' || split_part(v_address, '@', 2), 'UTF8'));
  delete from private.email_counts where hour < v_hour;
  select sent into v_sent from private.email_counts where address_hash = v_hash and hour = v_hour;
  if v_sent >= 5 then return null; end if;

  delete from private.ticket_contacts c using public.tickets t
    where t.id = c.ticket_id and t.status = 'Resolved' and not exists (
      select 1 from public.ticket_events e where e.ticket_id = t.id and e.created_at > now() - interval '30 days');

  insert into private.email_counts as c (address_hash, hour) values (v_hash, v_hour)
    on conflict (address_hash, hour) do update set sent = c.sent + 1;
  insert into private.complaint_emails (ticket_id) values (v_ticket.id);
  insert into private.ticket_contacts (ticket_id, email) values (v_ticket.id, trim(p_email));
  return jsonb_build_object('ticket_no', v_ticket.ticket_no, 'category', v_ticket.category, 'created_at', v_ticket.created_at);
end $$;
revoke all on function public.claim_complaint_email(text, text) from public, anon, authenticated;
grant execute on function public.claim_complaint_email(text, text) to service_role;

-- After staff save a new status: note it, and ask the Edge Function to send the email. Only the note's random id is
-- passed, so nobody can make the function send anything that staff did not do. At most 5 a day for one ticket.
-- A problem here must never stop staff from saving the status, so errors only give a warning in the database log.
create or replace function private.notify_status_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  begin
    if exists (select 1 from private.ticket_contacts where ticket_id = new.id)
       and (select count(*) from private.status_emails
            where ticket_id = new.id and created_at > now() - interval '24 hours') < 5 then
      delete from private.status_emails where created_at < now() - interval '7 days';
      insert into private.status_emails (ticket_id, status) values (new.id, new.status) returning id into v_id;
      perform net.http_post(
        url := 'https://txfhlgbgeskzkglpxmzw.supabase.co/functions/v1/complaint-email',
        body := jsonb_build_object('changeId', v_id),
        timeout_milliseconds := 30000);
    end if;
  exception when others then
    raise warning 'Status email not queued: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function private.notify_status_change() from public;

drop trigger if exists tickets_status_email on public.tickets;
create trigger tickets_status_email after update of status on public.tickets
  for each row when (new.status is distinct from old.status) execute function private.notify_status_change();

-- Returns what one status email needs and marks it as sent; null when it was already taken, is over an hour old, the
-- status has changed again since (the newer change has its own email), or the daily limit is reached.
create or replace function public.claim_status_email(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_out jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('claim_complaint_email', 0));
  if private.emails_today() >= 200 then return null; end if;
  update private.status_emails s set claimed_at = now()
    from public.tickets t, private.ticket_contacts c
    where s.id = p_id and s.claimed_at is null and s.created_at > now() - interval '1 hour'
      and t.id = s.ticket_id and t.status = s.status and c.ticket_id = s.ticket_id
    returning jsonb_build_object('email', c.email, 'ticket_no', t.ticket_no, 'category', t.category,
      'status', s.status, 'changed_at', s.created_at) into v_out;
  return v_out;
end $$;
-- Only the Edge Function (service_role) may call it: it returns the address.
revoke all on function public.claim_status_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_status_email(uuid) to service_role;
