<p align="center"><img src="docs/banner.svg" alt="MutiaraInfo" width="100%"></p>

<p align="center">
<em>Keeping Penang informed, one road closure at a time.</em><br><br>
<img alt="React" src="https://img.shields.io/badge/React-123E6B?style=flat-square">
<img alt="Vite" src="https://img.shields.io/badge/Vite-123E6B?style=flat-square">
<img alt="Leaflet" src="https://img.shields.io/badge/Leaflet-123E6B?style=flat-square">
<img alt="Backend: Supabase" src="https://img.shields.io/badge/backend-Supabase-E8A317?style=flat-square">
</p>

---

## About the project

Building a railway through a living city asks a great deal of the people who live and work beside it. Roads close, pavements move, shop entrances shift, and the schedule changes from one week to the next. Residents need to know what is happening, and they need a dependable way to say when something goes wrong.

**MutiaraInfo**, the community portal for the LRT Mutiara Line, answers both needs. It is a web platform where project teams and government bodies publish construction news, where residents and business owners see what is affected on a map, and where every complaint becomes a numbered ticket that can be followed until it is resolved.

This repository holds the full-stack web application built for the group project of *CMT322 Web Engineering & Technologies* (2026/2027, Semester 1), Universiti Sains Malaysia. The site is written in React and stores its data in a Supabase (PostgreSQL) database, with real sign-in for staff and residents. Roads, zones and dates are sample data.

**Live site:** https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/

## Who it serves

| Stakeholder | What they need from the portal |
| --- | --- |
| **Residents** | Clear notices on closures and schedules, and a simple way to raise complaints |
| **Business owners** | Information on how customers and deliveries can reach their premises |
| **Government bodies** | A view of public complaints and a way to review and respond |
| **Construction teams** | A channel to post updates and act on assigned tickets |

## Screenshots

These pictures show the site at the turn of 2027, with sample data. The complaint form, ticket tracking and dashboard use test tickets.

<p align="center"><img src="docs/screenshots/0-home.jpg" alt="Home page" width="85%"><br><sub><b>Home.</b> Search with an area filter, today's figures, the latest advisories and common questions.</sub></p>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/1-updates.jpg" alt="Advisories page"><br><sub><b>Advisories.</b> Notices with status labels, and filters by area, type, status and date.</sub></td>
<td width="50%"><img src="docs/screenshots/2-map.jpg" alt="Map page"><br><sub><b>Disruption map.</b> Closures, detours, walkways and shop entrances as layers, a date slider and marker details.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/3-report.jpg" alt="Report page"><br><sub><b>Report a complaint.</b> A form with a map pin that returns a ticket number and a QR code.</sub></td>
<td width="50%"><img src="docs/screenshots/4-track.jpg" alt="Track page"><br><sub><b>Feedback and ticket tracking.</b> Status steps, history, and a star rating once the ticket is resolved.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/5-admin.jpg" alt="Admin dashboard"><br><sub><b>Admin dashboard.</b> Ticket counts, charts, resident ratings, reports and ticket management.</sub></td>
</tr>
</table>

## The four modules

| Module | Purpose | Main features |
| --- | --- | --- |
| **1. Construction Information Hub** | Share timely and reliable news | Posting advisories with photos and a map pin, works schedule, urgent alert banner, filters by area, type, status and date, pages that update without a refresh |
| **2. Interactive Construction & Disruption Map** | Show what is affected, and where | Route map with stations, legend layers, zoom and pan, date slider, search, marker details, report from the map |
| **3. Community Feedback & Complaint** | Give residents a voice | Category form with a map pin and photo check, ticket number with QR code, emails about the ticket, tracking with the team's replies, star rating for resolved tickets, resident accounts |
| **4. Admin & Feedback Tracking** | Turn complaints into action | Priority, assignment, status, replies and escalation, QR visit check-in, operational dashboard, CSV report and print to PDF, staff roles |

## How the modules connect

Each module uses the result of the one before it. Updates feed the map, the map leads into the complaint form, and complaints arrive on the admin dashboard.

```mermaid
flowchart LR
    A["Module 1<br/>Information Hub"] -->|"closures and notices"| B["Module 2<br/>Disruption Map"]
    B -->|"Report an issue here<br/>(location filled in)"| C["Module 3<br/>Feedback and Complaint"]
    C -->|"new ticket"| D["Module 4<br/>Admin and Tracking"]
    D -->|"status change"| C
    D -->|"published update"| A
```

## A ticket's journey

A resident reports a complaint and receives a ticket number. Staff then move the ticket through four stages, and the resident can check the current stage at any time.

```mermaid
sequenceDiagram
    actor R as Resident
    participant P as Portal
    actor S as Staff
    R->>P: Submit complaint (category, description, photo)
    P-->>R: Ticket number, e.g. LRT-2026-0003-K7F2QX
    P->>S: Ticket appears on dashboard
    S->>P: Set priority and assignee
    S->>P: Update status
    R->>P: Enter ticket number
    P-->>R: Current status and history
```

```mermaid
stateDiagram-v2
    [*] --> Submitted
    Submitted --> UnderReview
    UnderReview --> InProgress
    InProgress --> Resolved
    Resolved --> [*]
```

## How it is built

The portal is a single-page app built with **React** and **Vite**, with **Supabase** (Postgres) as the database. The code is split into one folder per module, so each team member works in their own folder. Every page has its own address (for example `#/advisories/12`), so links can be shared and the browser's back button works.

```mermaid
flowchart TB
    subgraph Browser["Browser: React app"]
      M1["Module 1: advisories<br/>home, advisories, schedule, Manage advisories"]
      M2["Module 2: map"]
      M3["Module 3: complaints<br/>report, feedback"]
      M4["Module 4: admin<br/>sign-in, sign-up, new password, dashboard"]
    end
    subgraph Supabase
      DB[("Postgres<br/>tables, RLS rules, functions")]
      ST["Storage<br/>photos"]
      AU["Auth<br/>accounts, sessions"]
    end
    M1 & M2 & M3 & M4 --> DB
    M1 & M3 --> ST
    M4 --> AU
```

Advisories, zones and tickets are stored in Supabase, so everyone sees the same data. Row Level Security rules in the database decide who may read or change each table. The map is OpenStreetMap, drawn with the Leaflet library; its closures, routes and business access points are stored in Supabase too.

### Accounts and roles

| Who | Sign-in | What they can do |
| --- | --- | --- |
| **Visitor** | Not needed | Read advisories, use the map, report a complaint, track it by ticket number |
| **Resident** | Creates an account on the site | The same as a visitor, with complaints sent while signed in linked to the account |
| **Construction Team** | Account set up by an admin | Post advisories, edit the map, update and reply to the tickets given to them |
| **Government Officer** | Account set up by an admin | Post advisories, edit the map, update and reply to escalated tickets and tickets given to them |
| **Admin** | Account set up by another admin | Everything, including priority, assignment, escalation and staff roles |

### Security

- **Passwords** are hashed and checked by Supabase Auth. The site never stores them.
- **Row Level Security** is on for every table, so the database itself decides who may read or change each row. Only admins can change the name or role on an account. Visitors reach tickets only through two database functions, one to submit and one to track.
- **Ticket numbers are hard to guess.** Anyone with a ticket number can see its status, so each new number ends in 6 random characters from a secure random source (for example `LRT-2026-0003-K7F2QX`), not only a number that counts up. Tickets from before keep their numbers.
- **Complaint limit:** the database accepts at most 5 complaints an hour from each signed-in account, 10 an hour from each internet connection without an account or a name, and 100 an hour from all of those together, even when many arrive at the same moment. A photo is only accepted for a complaint that was just sent, so photos follow the same limit. To count visitors, the database keeps their internet address with the hour, but not which complaint they sent, and deletes it when the next complaint arrives in a later hour. The Report form explains when the limit is reached and keeps what was typed.
- **Where a complaint is:** people mark the spot on a map, by hand, by search or with their device's location (only when they press the button and the browser allows it). Only staff and the signed-in resident who sent it can read the saved pin; when no street or landmark is written, its coordinates are shown as the location instead, also when tracking the ticket.
- **Emails about complaints:** a confirmation, then one for each status change, unless the person submits without their name and email. The database keeps the address where no page, not even a staff page, can read it, and deletes it when a new complaint with an email arrives more than 30 days after the ticket was resolved. The address may not belong to the person typing it, so the emails repeat nothing they wrote, always link to the live site, and are limited by the database: one confirmation for each new complaint, 5 an hour to one address, 5 status emails a day for one ticket, 200 emails a day in total. The mail password is a secret in Supabase, never in the code.
- **Visit check-in:** scanning a ticket's QR code only finds the ticket. The database checks that the staff member may handle it, and accepts one visit a day for each ticket. The camera picture is read in the browser and never sent anywhere.
- **Input checks** run in the form and again in the database (allowed values, text length, dates, photo type and size).
- **Script injection:** React escapes text by default, and map marker names are shown as plain text.
- **Sessions** end on sign-out, and staff and residents are signed out after 15 minutes without activity.
- **HTTPS** is used for the site and every call to Supabase.
- **Content-Security-Policy:** the built site only runs its own scripts (no inline scripts, no `eval`) and only connects to Supabase (https and wss), Google Fonts, OpenStreetMap map tiles and its Nominatim place search. Pictures may also be `data:` (QR codes) and `blob:` (photo previews). The policy is in `csp.js` and `npm run build` adds it to `index.html`; `npm run dev` runs without it.

### Web engineering principles applied

- **Accessibility:** labelled form fields, keyboard-operable map markers, visible focus and sufficient colour contrast
- **Responsive design:** layouts that stack on narrow screens
- **Light and dark themes:** colours follow the visitor's system setting
- **Input validation:** required fields and photo type and size checks before a ticket is created
- **Separation of concerns:** one folder per module, each with its own pages (React components) and its own database calls (`api.js`); shared parts live in `src/shared/`

## Try it

Open the [live site](https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/).

Or run it locally (needs Node.js):

```
npm install
npm run dev
```

Then open the address it prints, usually `http://localhost:5173`. The page reloads by itself when you save a file. See [SETUP.md](SETUP.md) for the database setup.

**A suggested walkthrough**

1. On **Home**, select one of today's numbers or search for an advisory, then read the questions at the bottom.
2. On **Advisories**, filter by area, type and status, then open an advisory.
3. On **Map**, move the date slider, select a closed road and press *Report an issue here*.
4. Submit the form and note the ticket number.
5. Open **Feedback** and enter that number.
6. Press **Sign in** and use a staff account ([SETUP.md](SETUP.md) shows how to make one). Change the ticket's status, then check **Feedback** again.
7. Open **Check-in**, scan the ticket's QR code and record the visit. It appears in the ticket's history.

## Tests

`npm test` runs the unit and component tests, and `npm run test:e2e` clicks through the site in a real browser. See [TESTING.md](TESTING.md).

## Repository structure

```text
.
├── index.html              starts the React app (Vite entry page)
├── csp.js                  Content-Security-Policy, added to the built page by vite.config.js
├── src/
│   ├── main.jsx            starts React
│   ├── App.jsx             puts every module's pages inside the shared layout
│   ├── shared/             used by all modules
│   │   ├── Layout.jsx      header, menu, footer
│   │   ├── supabase.js     the Supabase connection and small helpers
│   │   ├── config.js       Supabase URL and anon key
│   │   ├── ZoneSelect.jsx  area dropdown, Icon.jsx icons, util.js dates and lists
│   │   ├── staff.jsx       sign-in for staff and residents, idle sign-out (idle.js)
│   │   └── styles.css      all styles
│   └── modules/            one folder per module, each with api.js (database calls) and routes.jsx (pages)
│       ├── advisories/     Module 1: home, advisories, advisory detail, schedule, Manage advisories, urgent banner
│       ├── map/            Module 2: disruption map
│       ├── complaints/     Module 3: report a complaint, ticket tracking
│       └── admin/          Module 4: sign-in, sign-up and staff dashboard
├── public/assets/img/      photos used by the site and the sample advisories
├── supabase/               database schema and sample data
├── .github/workflows/      builds the site and publishes it to GitHub Pages
├── test.html               Supabase connection test (open /test.html while npm run dev runs)
├── README.md           this file
└── docs/
    ├── banner.svg
    └── screenshots/    page images used above
```

## Limitations

- All roads, zones and dates are sample data, not official project information.
- The site emails people about their account and their complaints, but not about new advisories. Zone alert sign-ups are hidden until it can.
- The government approval step and the language switch are not included.
- On the free plan, Supabase pauses a project that is not used for about a week. Open it before a demo.

## The team

| Name | Main area |
| --- | --- |
| Ahmad Asyraf Bin Ahmad Johari | Module 1: Construction Information Hub |
| Muhammad Darwish Azrel Bin Mohd Zahir | Module 2: Interactive Construction & Disruption Map |
| Hazim Muhsin Bin Munir | Module 3: Community Feedback & Complaint, resident accounts |
| Danial Hakim Bin Kamal Azwa | Module 4: Admin & Feedback Tracking, database setup |

*Course:* CMT322 Web Engineering & Technologies, School of Computer Sciences, Universiti Sains Malaysia.
