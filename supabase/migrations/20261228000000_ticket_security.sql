-- Ticket security: ticket numbers that are hard to guess, and a limit on how many complaints can be sent.
--   1. New ticket numbers end in 6 random characters, e.g. LRT-2026-0003-K7F2QX. Before, they only counted up
--      (LRT-2026-0001, LRT-2026-0002, ...), so anyone could guess other numbers and track_ticket would show the status,
--      location and replies of other people's complaints. Tickets already made keep their numbers.
--   2. Complaint limit for submit_ticket (added below).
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
-- (Added next: the newest submit_ticket with a limit on complaints per hour.)
