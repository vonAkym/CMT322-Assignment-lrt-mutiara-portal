# MutiaraInfo: setup on your PC (Supabase + Postgres)

Supabase is Postgres plus a ready-made API, login and file storage. Your web pages call it directly, so you need no server of your own.

```
Browser (React app, src/)  -->  Supabase API  -->  Postgres (tables, RLS, functions)
                                          |-- Auth (staff sign in)
                                          '-- Storage (complaint photos)
```

## 1. Install the tools (one time)

| Tool | Why | Check |
| --- | --- | --- |
| Git | Push to your GitHub repo | `git --version` |
| Node.js LTS (22 or newer) | Runs the site with Vite (`npm run dev`) and the Supabase CLI (`npx`) | `node --version` |
| VS Code | Edit the code | |

You do not need Docker. Use a cloud Supabase project (free).

## 2. Create the Supabase project

1. Sign in at supabase.com with GitHub and click **New project**.
2. Name it `mutiarainfo`, set a database password (save it), pick the region closest to you (Singapore).
3. Wait about 2 minutes until it is ready.
4. Open **Project Settings, API** and copy the **Project URL** and the **anon / publishable key**.

Free projects pause after about 7 days with no activity. Open the project or the site once a week, and before your demo, to keep it awake. You can restore a paused project from the dashboard.

## 3. Create the tables

1. Open **SQL Editor, New query**.
2. Paste all of `supabase/migrations/20261028000000_init.sql` and click **Run**.
3. New query again. Paste `supabase/migrations/20261108000000_advisories.sql` (Module 1 advisories) and click **Run**.
4. New query again. Paste `supabase/migrations/20261110000000_ticket_replies.sql` (Module 4 replies and escalation) and click **Run**.
5. New query again. Paste `supabase/migrations/20261113000000_admin_complete.sql` (Module 4 roles, ticket areas, staff accounts) and click **Run**.
6. New query again. Paste `supabase/migrations/20261113010000_advisory_location.sql` (Module 1 map pin for each advisory) and click **Run**.
7. New query again. Paste `supabase/migrations/20261114000000_staff_own_tickets.sql` (Module 4: staff see only the tickets given to them) and click **Run**.
8. New query again. Paste `supabase/migrations/20261226000000_ticket_due_dates.sql` (Module 4: due dates on tickets) and click **Run**.
9. New query again. Paste `supabase/migrations/20261226010000_names_by_admin_only.sql` (Module 4: only admins change account names) and click **Run**.
10. New query again. Paste `supabase/migrations/20261228000000_ticket_security.sql` (ticket numbers and complaint limit) and click **Run**.
11. New query again. Paste `supabase/migrations/20261228010000_complaint_limits.sql` (photos and visitors follow the complaint limit) and click **Run**. On a project whose site is already live, put the newest site live first: an older one cannot send photos after this step.
12. New query again. Paste `supabase/migrations/20261230000000_ticket_visits.sql` (Module 4: visit check-in) and click **Run**.
13. New query again. Paste `supabase/migrations/20261230010000_complaint_emails.sql` (limits for the confirmation emails) and click **Run**.
14. New query again. Paste `supabase/migrations/20261230020000_status_emails.sql` (emails when a ticket's status changes) and click **Run**. On your own project, first change the address in `private.notify_status_change` to your project's.
15. New query again. Paste `supabase/migrations/20261230030000_complaint_pins.sql` (the spot of a complaint on the map) and click **Run**. On a project whose site is already live, run it before putting the newest site live; the older site keeps working.
16. New query again. Paste `supabase/migrations/20261231000000_advisories_realtime.sql` (Module 1: advisories update live, without a refresh) and click **Run**.
17. New query again. Paste `supabase/migrations/20261231010000_ticket_ratings.sql` (residents rate a resolved ticket; the dashboard shows the ratings) and click **Run**.
18. New query again. Paste `supabase/seed.sql` and click **Run**.
19. New query again. Paste `supabase/seed_advisories.sql` and click **Run**. You can run this one again any time to reset the sample advisories.
20. New query again. Paste `supabase/seed_map.sql` (Module 2 map features) and click **Run**. Run it again whenever you re-run `seed_advisories.sql`.
21. Open **Table Editor**. You should see zones, updates, map_features, tickets and the others.

**Already set up before the advisories migration?** Run only steps 3 to 17 and 19.
**Already set up before the replies migration?** Run only steps 4 to 17.
**Already set up before the roles migration?** Run only steps 5 to 17. Until step 5 runs, Manage staff roles says the database needs the latest update, and choosing an area on the Report form fails.
**Already set up before the advisory location migration?** Run only steps 6 to 17. Until it runs, the site still works without map pins
(saving a pin says the database needs the update), but each page logs one refused request in the browser console,
so `npm run test:e2e` fails until it has been run.
**Already set up before the staff tickets migration?** Run only steps 7 to 17. Until step 7 runs, the website already shows staff only their tickets, but the database still lets any staff member read every ticket.
**Already set up before the due dates migration?** Run only steps 8 to 17. Until step 8 runs, the site works as before, but saving a due date says the database needs the latest update.
**Already set up before the names migration?** Run only steps 9 to 17. Until step 9 runs, a staff member could take a colleague's name through the API and open that person's tickets.
**Already set up before the ticket security migration?** Run only steps 10 to 17. Until step 10 runs, new tickets still get the old, easy-to-guess numbers (LRT-2026-0001, LRT-2026-0002, ...) and there is no limit on how many complaints can be sent. Tickets that already exist keep their numbers either way, and the site works with both kinds. After it runs, each signed-in account can send 5 complaints an hour, and visitors and complaints sent without a name 30 an hour in total; the Report form explains when the limit is reached.
**Already set up before the complaint limits migration?** Put the newest site live, then run only steps 11 to 17. Until it runs, photos can be uploaded without sending a complaint, and one visitor can use up the 30 complaints an hour that all visitors share. After it runs, each internet connection can send 10 complaints an hour without an account (100 for all of them together).
**Already set up before the visits migration?** Run only steps 12 to 17. Until step 12 runs, the Check-in page finds tickets but says the database needs the latest update when you record a visit, and staff who are not admins could reply to unassigned tickets through the API.
**Already set up before the complaint emails migration?** Run only steps 13 to 17. Until step 13 runs, complaints still work, but the Report page says the confirmation email could not be sent.
**Already set up before the status emails migration?** Deploy the newest `complaint-email` function (section 5), then run only steps 14 to 17. Until step 14 runs, only the confirmation is sent.
**Already set up before the complaint pins migration?** Run only steps 15 to 17, before putting the newest site live. Until it runs, a complaint with a pin on the map cannot be sent.
**Already set up before the live updates migration?** Run only steps 16 and 17. Until it runs, the site works as before: pages load fresh advisories when they open, but changes made in another browser need a refresh.
To check it worked: **Database, Publications, supabase_realtime** lists `updates`.
**Already set up before the ratings migration?** Run only step 17. Until it runs, the site works as before, without the rating form on resolved tickets or the ratings on the dashboard, and the CSV report has empty rating columns.
To check it worked: **Table Editor** lists `ticket_ratings`, with a lock (row-level security on).

After step 5, each staff role can do only its own part with tickets: **Admin** everything (priority, assignment, due dates, escalation, staff roles); **Construction Team** the status of, and replies to, tickets given to the Construction Team or to them by name; **Government Officer** the same for escalated tickets and tickets given to the Government Officers or to them by name. Admins see every ticket; the Construction Team and Government Officers only see the tickets given to them (step 7), and the dashboard figures count only those.

### Staff features without signing in (no longer needed)

Staff sign-in now works (section 5), so posting, editing and ending advisories (UC06 to UC08) only need a staff account.
If `supabase/dev/demo_without_signin.sql` was ever run on your project, run `supabase/dev/undo_demo_without_signin.sql`:
while the demo rules are on, **anyone** with the site can change advisories.

## 4. Run the site on your PC

1. Open `src/shared/config.js` and check the Project URL and anon key are your project's (the team's project is already filled in).
2. In the project folder, run `npm install` once. It downloads React, Vite and the Supabase library into `node_modules/`.
3. Run `npm run dev` and open the address it prints, usually `http://localhost:5173`. Keep it running while you work: the browser reloads by itself when you save a file.
4. To test the database connection, open `http://localhost:5173/test.html`. It should say "Connected. 3 zones and 7 published advisories found." If not, press F12 and read the Console.

Opening `index.html` by double-click or with Live Server will not work: the React code has to go through Vite. Always use `npm run dev`.

### Publishing the live site

Pushing to `main` starts the workflow in `.github/workflows/deploy.yml`, which runs `npm run build` and publishes the `dist/` folder to GitHub Pages. One-time setup: on GitHub, open **Settings, Pages** and set **Source** to **GitHub Actions**. Progress shows under the repository's **Actions** tab. To check a build yourself, run `npm run build`, then `npm run preview`.

The built site has a Content-Security-Policy (`csp.js`), so the browser blocks anything it does not list. If you add an outside service (another map, font, image host or API), add its address to the right line in `csp.js`, or the browser will refuse to load it. `npm run dev` has no policy, so check with `npm run build`, then `npm run preview`: anything blocked shows in the Console (F12) as an error naming the Content Security Policy. `tests/e2e/csp.spec.js` checks the same.

### Previewing the deployment branch

The `deployment` branch is published at <https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/preview/>. Pushing or merging to `deployment` updates it after a few minutes, and the live site keeps showing `main`. If the preview address gives a 404, its build failed: look at the "Build the preview" step under **Actions**.

The preview uses the same database and the same sign-in as the live site, so complaints sent and changes made there are real. For sign-up confirmation emails to lead back to the preview, its address must also be in Supabase under **Authentication, URL Configuration, Redirect URLs**.

## 5. Create your staff account

1. In the Supabase dashboard, open **Authentication, Users, Add user, Create new user**. Enter the email and a password, and tick "Auto Confirm User". (Residents make their own accounts on the site's **Create a resident account** page, but those always start as residents, so staff accounts are made here or promoted by an admin.)
2. In **SQL Editor** run, with your email:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

Use `'construction'` or `'government'` instead of `'admin'` for the other staff roles. You only need SQL for the first admin: after that, an admin gives other accounts their role and name on **Admin, Manage staff roles**.

3. On the site, click **Sign in** and use that email and password. You land on the admin dashboard, and the header shows **Manage advisories** and **Admin**. You stay signed in on that browser until you click **Sign out**.

Only staff roles can read every ticket they are given, change ticket status and post updates. Residents (the default role, `resident`) can sign in too: they land on **My complaints**, which lists the complaints they reported while signed in (not the ones sent without a name), and the Row Level Security rules only let them read those tickets. Any other role (such as `business`) is refused at sign-in.

### Resident accounts

Residents create an account at **Sign in, Create a resident account** (`/#/signup`) with their name, email and a password of at least 8 characters. Two settings in the Supabase dashboard decide what happens next:

1. **Authentication, Sign In / Providers, Email, Confirm email.** On (the default): Supabase emails a confirmation link, and nobody can sign in with that email until the link is opened. The link opens `/#/confirmed`, already signed in. The page offers to send it again after a minute. Off: the resident is signed in straight away.
2. **Authentication, URL Configuration.** Set **Site URL** to the live site, and add both the live site and `http://localhost:5173/` to **Redirect URLs**, so the confirmation link opens the site instead of Supabase's default page.

Supabase's built-in email service only sends 2 emails per hour, and only to members of your Supabase team, so residents never get theirs. **Set up your own mail account before turning Confirm email on**, or nobody new can sign up:

1. Make a Gmail account for the project and turn on 2-Step Verification. Then create an app password for it (Google Account, Security, App passwords).
2. In Supabase, open **Authentication, Emails, SMTP Settings** and turn on **Custom SMTP**. Sender email and username: the Gmail address. Sender name: `MutiaraInfo`. Host: `smtp.gmail.com`. Port: `465`. Password: the app password.
3. Turn **Confirm email** on and create an account with an email outside your Supabase team to check it.

The app password goes in the Supabase dashboard only. Never put it in this repository. With your own mail account the limit is 30 emails per hour, which you can raise under **Authentication, Rate Limits**.

### Forgotten passwords

**Forgot your password?** on the sign-in page (`/#/forgot`) emails a link for choosing a new one, to residents and staff alike. It uses the same mail account as the confirmation email, so it needs **Custom SMTP** (above) but no other setup. The link works once and opens `/#/new-password`, already signed in. Saving a new password signs the account out on every other device. The page says the same for an email without an account, so it can't be used to find out who has one.

The link comes back to the address that asked for it: the live site and the preview both work. For another address, such as `http://localhost:5173/`, add `http://localhost:5173/**` to **Redirect URLs**, or the link opens the live site instead. The wording of the email is in Supabase under **Authentication, Emails, Reset password**.

### Emails about complaints

The Report form asks for a name and an email address, unless the person ticks **Submit without my name and email**. When there is an address, the Edge Function `complaint-email` (`supabase/functions/complaint-email/`) emails them the ticket number and tracking link from the project Gmail. When staff then change the ticket's status, the database (trigger `tickets_status_email`, through the `pg_net` extension) asks the same function to email the new status. It is free: it runs on Supabase's free plan and uses the same Gmail account as the sign-up emails. Set it up once:

1. Run the migrations in steps 13 and 14 of section 3.
2. Deploy the function: `npx supabase functions deploy complaint-email --project-ref <your project ref>`. `supabase/config.toml` turns "Verify JWT" off for it, because visitors without an account use it.
3. Make an app password for the project Gmail (Google Account, Security, App passwords). Make a new one instead of reusing the sign-up one, so either can be replaced alone.
4. In Supabase, open **Edge Functions, Secrets** and add `GMAIL_USER` (the Gmail address) and `GMAIL_APP_PASSWORD` (the app password). They work straight away. Never put them in this repository or a chat.
5. Send a complaint with your own email address on the site, then change its status as staff, to check both emails. Gmail may put them in spam, as new senders without their own domain often are; the site tells people to look there. If nothing arrives at all, look at **Edge Functions, complaint-email, Logs**.

A confirmation is only sent for a complaint from the last 15 minutes, once for each complaint, and at most 5 an hour to one address. Status emails are at most 5 a day for one ticket. Both together are at most 200 a day (Gmail allows about 500 a day, shared with the sign-up emails).

## 6. Where each module's code lives

Each module has its own folder in `src/modules/`. Inside it, `api.js` holds that module's database calls, `routes.jsx` lists its pages and their addresses, and each page is one `.jsx` file. Shared parts (layout, Supabase connection, area dropdown, icons, styles) are in `src/shared/`.

| Module | Folder | Pages | Database calls (`api.js`) | Still to do |
| --- | --- | --- | --- | --- |
| 1. Advisories | `advisories/` | Home, Advisories, advisory detail, Schedule, Manage advisories (list, new and edit pages), urgent banner | `listAdvisories()`, `getAdvisory()`, `hubSummary()`, `listUrgent()`, `listSchedule()`, `listMyAdvisories()`, `saveAdvisory()`, `publishAdvisory()`, `endAdvisory()`, `uploadAdvisoryPhoto()`, `subscribeToZone()` | Sending the zone alert emails (needs a mail service; sign-ups are already saved) |
| 2. Map | `map/` | Map (OpenStreetMap, drawn with Leaflet), Edit the map (staff) | `listMapFeatures()`, `findPlace()`, `saveMapFeature()`, `deleteMapFeature()`, `listAdvisoryTitles()` | Trace the sample routes onto their real roads with **Edit the map**; check the station positions in `line.js` |
| 3. Complaints | `complaints/` | Report (with a QR code for the new ticket), Feedback, My complaints and one complaint's page (signed-in residents) | `submitTicket()`, `emailTicket()`, `trackTicket()`, `listMyTickets()`, `getMyTicket()` | Done |
| 4. Admin | `admin/` | Sign in (staff and residents), Create a resident account, Forgot password, Admin dashboard (ticket list, filters, figures, overdue list, report download and print), ticket page (reply, escalate), Visit check-in (scans a ticket's QR code), Manage staff roles | `signIn()`, `signUp()`, `requestPasswordReset()`, `setPassword()`, `signOut()`, `myProfile()`, `listTickets()`, `listTicketEvents()`, `getTicket()`, `updateTicket()`, `ticketPhotoUrl()`, `listStaff()`, `replyToTicket()`, `escalateTicket()`, `checkInTicket()`, `listVisits()`, `listAccounts()`, `setAccount()` | Done (UC01 to UC12) |

`listZones()` is shared and lives in `src/shared/supabase.js`; the `ZoneSelect` dropdown uses it.

To add a page: create the `.jsx` file in your module's folder and add one line to that module's `routes.jsx`. Use `staff: true` for staff-only pages and `resident: true` for resident-only pages: anyone not signed in with that kind of account is sent to the sign-in page, and comes back to the page after signing in. In a page, `useStaff()` from `src/shared/staff.jsx` gives `{ staff, resident, profile, signOut }`. Link to other pages with `<Link to="/address">` from `react-router`.

## 7. Suggested order of work (split among 4 members)

1. Database and test page (done in this starter).
2. Updates page and home search.
3. Report form with photo, then ticket tracking.
4. Sign in, then the admin dashboard.
5. Map (new design), then polish, README and demo script.

## 8. Git and security rules

```
git init
git remote add origin https://github.com/<you>/CMT322-Assignment-lrt-mutiara-portal.git
git add . && git commit -m "Add Supabase backend"
git push -u origin main
```

- The anon / publishable key is meant to be public. Safety comes from the RLS rules, which are on for every table.
- **Never** put the `service_role` or secret key in any file in the repo.
- Never commit the database password.
- Because the repo is public, `config.js` with the anon key is fine to commit, but do not put anything else secret in it.
