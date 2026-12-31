// Ticket rules shared by the dashboard and the ticket page: the lists of choices, search and filters (UC03),
// and the counts on the dashboard (UC10). No database calls here, so all of it can be tested on its own.
import { STAT, day, daysBetween, todayISO } from '../../shared/util.js';
import { ROLE_NAMES } from '../../shared/staff.jsx';

// The same categories the Report form offers (and the database accepts).
export const CATEGORIES = ['Noise', 'Dust', 'Road damage', 'Safety hazard', 'Blocked access', 'Other'];
export const PRIORITIES = ['Low', 'Medium', 'High'];
export const STATUSES = STAT; // Submitted, Under review, In progress, Resolved

// UC06: a ticket goes to a whole team or to one staff member. Teams first, then people by name.
export const TEAMS = ['Construction Team', 'Government Officers'];
export function assigneeOptions(staff, current) {
  const people = staff.filter((p) => p.full_name)
    .map((p) => ({ value: p.full_name, label: `${p.full_name} (${ROLE_NAMES[p.role] || p.role})` }));
  const options = [...TEAMS.map((t) => ({ value: t, label: t })), ...people];
  // Keep a value saved earlier even if that person no longer has a staff account.
  if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: current });
  return options;
}

// What each staff role may do with a ticket (use case diagram, Figure 4). The database checks the same rule
// (can_handle_ticket and guard_ticket_update in migration 20261113000000_admin_complete.sql); this copy only
// decides which controls to offer.
//   manage: change priority, assignee and due date, escalate (UC05, UC06, UC09). Admins only.
//   handle: change the status and reply to the resident (UC07, UC08). Admins on every ticket; the Construction Team
//           on tickets given to the Construction Team or to them by name; Government Officers on escalated tickets,
//           tickets given to the Government Officers, or to them by name.
export function ticketRights(profile, t) {
  const role = profile?.role, name = profile?.full_name;
  const mine = !!name && t.assigned_to === name;
  const handle = role === 'admin'
    || (role === 'construction' && (t.assigned_to === 'Construction Team' || mine))
    || (role === 'government' && (!!t.escalated_at || t.assigned_to === 'Government Officers' || mine));
  return { manage: role === 'admin', handle };
}

// Which tickets a staff member sees at all: admins every ticket; the Construction Team and Government Officers only
// the tickets they may work on (handle above). The database applies the same rule
// (supabase/migrations/20261114000000_staff_own_tickets.sql).
export const visibleTickets = (list, profile) =>
  (profile?.role === 'admin' ? list : list.filter((t) => ticketRights(profile, t).handle));

// UC03: the filters, read from the page address (e.g. #/admin?status=Submitted&zone=2).
export const FILTER_KEYS = ['q', 'category', 'zone', 'status', 'priority', 'assigned', 'escalated', 'overdue'];
export const readFilters = (params) => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']));

// Keyword search covers the ticket number, description, location and reporter name.
// zone = 'none' keeps tickets without an area; assigned = 'none' keeps unassigned tickets, and assigned = 'mine'
// keeps the tickets the signed-in person may work on (needs profile); escalated = '1' keeps escalated tickets (UC09);
// overdue = '1' keeps overdue tickets, the longest overdue first.
export function filterTickets(list, f, profile) {
  const words = (f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = list.filter((t) => {
    if (f.category && t.category !== f.category) return false;
    if (f.zone === 'none' ? t.zone_id != null : f.zone && String(t.zone_id) !== f.zone) return false;
    if (f.status && t.status !== f.status) return false;
    if (f.priority && t.priority !== f.priority) return false;
    if (f.escalated && !t.escalated_at) return false;
    if (f.overdue && !isOverdue(t)) return false;
    if (f.assigned === 'mine') { if (!ticketRights(profile, t).handle) return false; }
    else if (f.assigned === 'none' ? !!t.assigned_to : f.assigned && t.assigned_to !== f.assigned) return false;
    const text = [t.ticket_no, t.description, t.location, t.reporter_name].filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return f.overdue ? found.sort((a, b) => a.due_on.localeCompare(b.due_on)) : found;
}

// ---------- Due dates ----------
// due_on is a day ('YYYY-MM-DD') set by an admin, or empty. A ticket is overdue from the day after its due date
// until it is Resolved.
export const isOverdue = (t, today = todayISO()) => !!t.due_on && t.status !== 'Resolved' && t.due_on < today;

// "3 days overdue", "Due today", "Due in 2 days", or '' for a resolved ticket or one without a due date.
export function dueText(t, today = todayISO()) {
  if (!t.due_on || t.status === 'Resolved') return '';
  const n = daysBetween(today, t.due_on);
  if (n === 0) return 'Due today';
  const days = `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'}`;
  return n < 0 ? `${days} overdue` : `Due in ${days}`;
}

// UC10 (first part): how many tickets per status, per category and per priority.
export function countBy(list, key, keys) {
  const counts = Object.fromEntries((keys || []).map((k) => [k, 0]));
  list.forEach((t) => { counts[t[key]] = (counts[t[key]] || 0) + 1; });
  return counts;
}

// UC08 and UC09: a reply or an escalation reason must say something, but not an essay (same limits as the database).
export const NOTE_MIN = 5;
export const NOTE_MAX = 1000;
export function checkNote(text, what) {
  const n = text.trim().length;
  if (n < NOTE_MIN) return `Write the ${what} (at least ${NOTE_MIN} characters).`;
  if (n > NOTE_MAX) return `Keep the ${what} under ${NOTE_MAX} characters.`;
  return '';
}

// A history entry as staff see it: what happened, and the note that goes with it.
export function historyItem(h) {
  if (h.kind === 'reply') return { title: 'Reply to resident', note: h.note };
  if (h.kind === 'escalated') return { title: 'Escalated to the government', note: h.note ? `Reason: ${h.note}` : null };
  if (h.kind === 'visit') return { title: 'Visit checked in', note: h.note };
  return { title: h.status, note: h.note };
}

// Plain words for a failed staff action. "Function not found" means the UC08/UC09 migration has not been run yet.
export function actionError(e, what) {
  if (/check_in_ticket/.test(e?.message || '')) {
    return `Could not ${what}: the database needs the latest update (supabase/migrations/20261230000000_ticket_visits.sql).`;
  }
  if (e?.code === 'PGRST202' || /could not find the function/i.test(e?.message || '')) {
    return `Could not ${what}: the database needs the latest update (supabase/migrations/20261110000000_ticket_replies.sql).`;
  }
  // "Column not found" when saving a due date means the due date migration has not been run yet.
  if (e?.code === 'PGRST204' && /due_on/.test(e.message || '')) {
    return `Could not ${what}: the database needs the latest update (supabase/migrations/20261226000000_ticket_due_dates.sql).`;
  }
  // A refusal from the role rules (e.g. "This ticket is not assigned to you") or a missing ticket: say why.
  if ((e?.code === 'P0002' || e?.code === '42501') && e.message) return `Could not ${what}: ${e.message}.`;
  return `Could not ${what}. Please try again.`;
}

// "9 Nov 2026, 14:05" in the visitor's time zone.
export const submittedAt = (ts) => new Date(ts).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

// The person shown on a ticket: their name, "Anonymous", or "Not given".
export const reporter = (t) => (t.is_anonymous ? 'Anonymous' : t.reporter_name || 'Not given');

// ---------- Visit check-in ----------
// The day in Malaysia, where the database also counts days for visits, whatever the device's time zone.
const malaysiaDay = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });

// The visit recorded today in a ticket's history, or undefined. A ticket can be checked in once a day.
export const visitToday = (history, now = Date.now()) =>
  history.find((h) => h.kind === 'visit' && malaysiaDay(h.created_at) === malaysiaDay(now));

// How many visits these tickets had, and how many of the tickets had at least one.
export function visitStats(tickets, events) {
  const ids = new Set(tickets.map((t) => t.id));
  const visits = events.filter((e) => e.kind === 'visit' && ids.has(e.ticket_id));
  return { visits: visits.length, tickets: new Set(visits.map((e) => e.ticket_id)).size };
}

// ---------- UC10: response time ----------
// A ticket's first response is the first history entry after it was sent that shows the team acting on it:
// a status other than Submitted, a reply, an escalation, or a visit. Returns the time in milliseconds, or null if none yet.
export function firstResponse(t, events) {
  const start = new Date(t.created_at).getTime();
  const acted = events
    .filter((e) => e.ticket_id === t.id && (e.kind === 'reply' || e.kind === 'escalated' || e.kind === 'visit' || e.status !== 'Submitted'))
    .map((e) => new Date(e.created_at).getTime())
    .filter((at) => at >= start);
  return acted.length ? Math.min(...acted) - start : null;
}

// The average first response over the tickets that have one, and how many are still waiting for one.
export function responseStats(tickets, events) {
  const times = tickets.map((t) => firstResponse(t, events)).filter((ms) => ms !== null);
  return {
    average: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
    answered: times.length,
    waiting: tickets.length - times.length,
  };
}

// "45 min", "5.5 h", "2.3 days", or "–" when there is nothing to measure.
export function duration(ms) {
  if (ms == null) return '–';
  const min = ms / 60000;
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = min / 60;
  if (h < 48) return `${Math.round(h * 10) / 10} h`;
  return `${Math.round((h / 24) * 10) / 10} days`;
}

// ---------- UC11: summary report ----------
// One CSV cell: quoted when it holds a comma, quote or line break, with quotes doubled.
// CSV formula injection: Excel and Google Sheets run a cell that starts with = + - @ (or a tab or line break before
// one) as a formula, so a resident could type =HYPERLINK(...) in a complaint or comment and it would run on a staff
// computer. Text that starts with one of those gets a ' in front, which the spreadsheet shows as plain text.
// Numbers are written as they are, so counts like -1 never change.
const FORMULA_START = /^[=+\-@\t\r\n]/;
export const safeCell = (v) => (typeof v === 'string' && FORMULA_START.test(v) ? `'${v}` : v);
const cell = (v) => {
  const s = v == null ? '' : String(safeCell(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n');

// The summary report: when it was made and for which filters, the dashboard figures, then one row per ticket.
// Opens in Excel or Google Sheets. zoneName(id) gives an area's name.
// ratings: the residents' ratings, [{ ticket_id, stars, comment }] (listRatings); tickets without one stay blank.
export function summaryReport({ tickets, events, zoneName, filters = {}, now = new Date(), ratings = [] }) {
  const ratingOf = Object.fromEntries(ratings.map((r) => [r.ticket_id, r]));
  const rated = tickets.map((t) => ratingOf[t.id]).filter(Boolean);
  const average = rated.length ? Math.round((rated.reduce((n, r) => n + r.stars, 0) / rated.length) * 10) / 10 : null;
  const shown = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ') || 'none';
  const resp = responseStats(tickets, events);
  const section = (title, counts) => [[], [title, 'Tickets'], ...Object.entries(counts).map(([k, n]) => [k, n])];
  const zones = {};
  tickets.forEach((t) => { const z = zoneName(t.zone_id); zones[z] = (zones[z] || 0) + 1; });
  return toCsv([
    ['MutiaraInfo ticket summary report'],
    ['Generated', submittedAt(now)],
    ['Filters', shown],
    ['Tickets', tickets.length],
    ['Average first response', duration(resp.average)],
    ['Waiting for a first response', resp.waiting],
    ['Escalated to the government', tickets.filter((t) => t.escalated_at).length],
    ['Overdue', tickets.filter((t) => isOverdue(t)).length],
    ['Visits checked in', visitStats(tickets, events).visits],
    ['Average rating (out of 5)', average == null ? '–' : average],
    ['Ratings', rated.length],
    ...section('By status', countBy(tickets, 'status', STATUSES)),
    ...section('By category', countBy(tickets, 'category', CATEGORIES)),
    ...section('By priority', countBy(tickets, 'priority', PRIORITIES)),
    ...section('By area', zones),
    [],
    ['Ticket', 'Submitted', 'Category', 'Area', 'Location', 'Priority', 'Status', 'Assigned to', 'Due date', 'Overdue', 'Escalated', 'First response', 'Description', 'Rating', 'Rating comment'],
    ...tickets.map((t) => [
      t.ticket_no, submittedAt(t.created_at), t.category, zoneName(t.zone_id), t.location || '', t.priority, t.status,
      t.assigned_to || 'Unassigned', t.due_on ? day(t.due_on) : '', isOverdue(t) ? 'Yes' : 'No', t.escalated_at ? 'Yes' : 'No', duration(firstResponse(t, events)), t.description,
      ratingOf[t.id]?.stars ?? '', ratingOf[t.id]?.comment || '',
    ]),
  ]);
}
