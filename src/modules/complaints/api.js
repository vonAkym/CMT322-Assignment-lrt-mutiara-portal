// Module 3: complaints and ticket tracking. Database calls for tickets from the public live here.
import { sb, ok, checkPhoto, photoName } from '../../shared/supabase.js';

// zoneId is the area chosen on the form (optional); staff filter and count tickets by it (Module 4).
export async function submitTicket({ category, description, location, zoneId, name, anonymous, file }) {
  let photoPath = null;
  if (file) {
    checkPhoto(file);
    photoPath = photoName(file);
    const up = await sb.storage.from('ticket-photos').upload(photoPath, file);
    if (up.error) throw up.error;
  }
  return ok(await sb.rpc('submit_ticket', {
    p_category: category, p_description: description, p_location: location || null,
    p_photo_path: photoPath, p_name: name || null, p_anonymous: !!anonymous,
    ...(zoneId ? { p_zone_id: +zoneId } : {}),
  })); // returns the ticket number, e.g. LRT-2026-0003-K7F2QX
}

// submit_ticket refuses a complaint when too many were sent in the last hour (20261228000000_ticket_security.sql).
// Returns which limit was reached: 'account' (5 an hour for a signed-in account) or 'no_reporter' (30 an hour in total
// for visitors and complaints sent without a name). Null for any other error.
export function limitReached(err) {
  if (err?.hint !== 'complaint_rate_limit') return null;
  return err.details === 'account' ? 'account' : 'no_reporter';
}

// Returns the ticket's status and history, or null when there is no ticket with that number.
export const trackTicket = async (ticketNo) => ok(await sb.rpc('track_ticket', { p_ticket_no: ticketNo }));

// ---------- My complaints (signed-in residents) ----------
// Only these columns: the row also holds staff-only fields (escalation reason, priority, due date) that the
// resident's pages must not show, even though Row Level Security lets the reporter read their own row.
const MINE = 'id, ticket_no, category, description, location, status, assigned_to, created_at, escalated_at, '
  + 'photo_path, reporter_name, is_anonymous, zones(name)';

// The signed-in person, or null when nobody is signed in. Supabase also answers "no user" when the check itself fails
// (e.g. the connection dropped), so that error is thrown: the pages then say so, instead of "No complaints yet".
async function signedInUser() {
  const { data, error } = await sb.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  return data.user;
}

// Every complaint the signed-in resident sent with their name, newest first. Anonymous complaints are not linked to
// any account (submit_ticket leaves reporter_id empty), so they are never in this list.
export async function listMyTickets() {
  const user = await signedInUser();
  if (!user) return [];
  return ok(await sb.from('tickets').select(MINE).eq('reporter_id', user.id).order('created_at', { ascending: false }));
}

// One of the signed-in resident's complaints, with its history and the team's replies (from track_ticket, which
// leaves out the staff-only notes). Null when there is no such ticket or it is someone else's.
export async function getMyTicket(ticketNo) {
  const user = await signedInUser();
  if (!user) return null;
  const t = ok(await sb.from('tickets').select(MINE).eq('reporter_id', user.id).eq('ticket_no', ticketNo).maybeSingle());
  if (!t) return null;
  const progress = await trackTicket(t.ticket_no);
  return { ...t, escalated: !!t.escalated_at, history: progress?.history || [] };
}
