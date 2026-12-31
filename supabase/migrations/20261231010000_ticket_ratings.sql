-- Rating after a ticket is resolved: the person who complained gives 1 to 5 stars and an optional short comment.
--   * One rating per ticket, 1 to 5 stars and the Resolved status are rules of the database, not only of the page.
--   * Ratings are written only through rate_ticket. Nobody can write to ticket_ratings directly, and rate_ticket never
--     changes the ticket itself, so the public cannot touch any other field.
--   * Visitors and residents cannot read ratings. Staff read the ratings of the tickets they can already see.
--   * Tickets from before 20261228000000_ticket_security.sql have numbers that are easy to guess (LRT-2026-0001, ...).
--     Those can only be rated by the signed-in resident who sent them (from My complaints), so a stranger who guesses
--     a number cannot rate it. Newer numbers end in 6 random characters (LRT-2026-0003-K7F2QX).
-- Run once after 20261231000000_advisories_realtime.sql (SQL Editor, or: npx supabase db push). Safe to run again.

-- ---------- The ratings ----------
-- ticket_id is the primary key, so a ticket can have only one rating.
create table if not exists public.ticket_ratings (
  ticket_id bigint primary key references public.tickets(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  comment text check (comment is null or char_length(comment) between 1 and 500),
  created_at timestamptz not null default now()
);

alter table public.ticket_ratings enable row level security;
-- No insert, update or delete policy: rate_ticket below is the only way in. The grants are taken away as well.
revoke all on public.ticket_ratings from anon;
revoke insert, update, delete, truncate on public.ticket_ratings from authenticated;

-- Staff only, and only for tickets they can see: the subquery is checked with the staff member's own rules on
-- tickets (tickets_read in 20261114000000_staff_own_tickets.sql), so the Construction Team and Government Officers
-- see the ratings of the tickets given to them, and admins all of them.
drop policy if exists ratings_staff_read on public.ticket_ratings;
create policy ratings_staff_read on public.ticket_ratings for select to authenticated
  using (public.is_staff() and exists (select 1 from public.tickets t where t.id = ticket_ratings.ticket_id));

-- ---------- Who may rate a ticket ----------
-- True for the new, hard-to-guess numbers, and for the signed-in resident who sent the ticket (any number).
create or replace function public.may_rate_ticket(p_ticket_no text, p_reporter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_ticket_no ~ '^LRT-[0-9]{4}-[0-9]{4,}-[A-Z0-9]{6}$'
      or (auth.uid() is not null and p_reporter = auth.uid());
$$;
-- Only the functions below use it. Supabase gives new functions to anon and authenticated by default, so take it back.
revoke all on function public.may_rate_ticket(text, uuid) from public, anon, authenticated;

-- ---------- Rate a ticket (called with supabase.rpc) ----------
-- Errors carry a hint the website turns into a message (src/modules/complaints/TicketRating.jsx):
--   rating_invalid       not 1 to 5 stars, or the comment is over 500 characters
--   rating_not_found     no ticket with that number
--   rating_sign_in       an older ticket number: sign in and rate it from My complaints
--   rating_not_resolved  the ticket is not Resolved
--   rating_exists        the ticket already has a rating
create or replace function public.rate_ticket(p_ticket_no text, p_stars int, p_comment text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.tickets;
  v_comment text := nullif(trim(p_comment), '');
begin
  if p_stars is null or p_stars not between 1 and 5 then
    raise exception 'Choose from 1 to 5 stars.' using errcode = '22023', hint = 'rating_invalid';
  end if;
  if char_length(v_comment) > 500 then
    raise exception 'Keep the comment to 500 characters or fewer.' using errcode = '22023', hint = 'rating_invalid';
  end if;
  select * into t from public.tickets where ticket_no = upper(trim(p_ticket_no));
  if t.id is null then
    raise exception 'No ticket found with that number.' using errcode = 'P0002', hint = 'rating_not_found';
  end if;
  if not public.may_rate_ticket(t.ticket_no, t.reporter_id) then
    raise exception 'Sign in and open this complaint from My complaints to rate it.' using errcode = '42501', hint = 'rating_sign_in';
  end if;
  if t.status <> 'Resolved' then
    raise exception 'A ticket can be rated once it is resolved.' using errcode = '22023', hint = 'rating_not_resolved';
  end if;
  insert into public.ticket_ratings (ticket_id, stars, comment) values (t.id, p_stars, v_comment)
    on conflict (ticket_id) do nothing;
  if not found then
    raise exception 'This ticket has already been rated.' using errcode = '23505', hint = 'rating_exists';
  end if;
  return jsonb_build_object('stars', p_stars);
end $$;
revoke all on function public.rate_ticket(text, int, text) from public;
grant execute on function public.rate_ticket(text, int, text) to anon, authenticated;

-- ---------- Has a ticket been rated? (called with supabase.rpc) ----------
-- For the rating form: { rated, stars, allowed, sign_in }, or null when there is no such ticket. Never the comment.
--   allowed   this person may rate it (see may_rate_ticket)
--   sign_in   an older number sent from an account: its owner can rate it after signing in
create or replace function public.ticket_rating(p_ticket_no text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'rated', r.ticket_id is not null,
    'stars', r.stars,
    'allowed', public.may_rate_ticket(t.ticket_no, t.reporter_id),
    'sign_in', not public.may_rate_ticket(t.ticket_no, t.reporter_id) and t.reporter_id is not null
  )
  from public.tickets t left join public.ticket_ratings r on r.ticket_id = t.id
  where t.ticket_no = upper(trim(p_ticket_no));
$$;
revoke all on function public.ticket_rating(text) from public;
grant execute on function public.ticket_rating(text) to anon, authenticated;

-- ---------- Figures for the staff dashboard (called with supabase.rpc) ----------
-- Worked out in the database, so the page never loads every rating. security invoker: it runs with the staff member's
-- own rules (ratings_staff_read above), so each role's figures cover only the tickets it can see.
-- Returns { count, average, stars: { "1": n, ..., "5": n } }; average is null when there are no ratings.
create or replace function public.rating_summary() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'count', count(*),
    'average', round(avg(stars), 1),
    'stars', jsonb_build_object(
      '1', count(*) filter (where stars = 1), '2', count(*) filter (where stars = 2),
      '3', count(*) filter (where stars = 3), '4', count(*) filter (where stars = 4),
      '5', count(*) filter (where stars = 5))
  )
  from public.ticket_ratings;
$$;
revoke all on function public.rating_summary() from public, anon;
grant execute on function public.rating_summary() to authenticated;
