-- Module 4: only admins change the name on an account.
-- Tickets can be given to a staff member by name (can_handle_ticket in 20261113000000_admin_complete.sql). Accounts
-- could change their own name through the API, so a staff member could take a colleague's name and see, change and
-- reply to that person's tickets. The website never offered this: names are set at sign-up, and by admins on
-- Manage staff roles (set_account, which checks for an admin and keeps working).
-- Run once after 20261226000000_ticket_due_dates.sql (SQL Editor, or: npx supabase db push).

drop policy if exists profiles_update_own on public.profiles;
revoke update (full_name) on public.profiles from authenticated;
