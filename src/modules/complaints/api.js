// Module 3: complaints and ticket tracking. Database calls for tickets from the public live here.
import { sb, ok, checkPhoto, photoName } from '../../shared/supabase.js';

// Sends the complaint, then its photo: the database only accepts a photo for a complaint that was just sent, so photos
// follow the hourly limit too (20261228010000_complaint_limits.sql). Returns { ticketNo, photoFailed }; ticketNo is e.g.
// LRT-2026-0003-K7F2QX. photoFailed is true when the complaint was saved but its photo was not.
// pin is the spot marked on the map, { lat, lng } or null; staff see it on the ticket (20261230030000_complaint_pins.sql).
// zoneId is the area chosen on the form (required without a pin); staff filter and count tickets by it (Module 4).
export async function submitTicket({ category, description, location, pin, zoneId, name, anonymous, file }) {
  if (file) checkPhoto(file);
  const photoPath = file ? photoName(file) : null;
  const ticketNo = ok(await sb.rpc('submit_ticket', {
    p_category: category, p_description: description, p_location: location || null,
    p_photo_path: photoPath, p_name: name || null, p_anonymous: !!anonymous,
    ...(pin ? { p_lat: pin.lat, p_lng: pin.lng } : {}),
    ...(zoneId ? { p_zone_id: +zoneId } : {}),
  }));
  if (!file) return { ticketNo, photoFailed: false };
  // The complaint is already saved here, so a failed upload must not look like a failed complaint.
  let error;
  try { ({ error } = await sb.storage.from('ticket-photos').upload(photoPath, file)); } catch (e) { error = e; }
  if (error) console.error(error);
  return { ticketNo, photoFailed: !!error };
}

// Emails the ticket number and tracking link to the address typed on the form. The database keeps the
// address (where no page can read it) to email each status change too. Returns true when the mail service accepted it. Never throws: the complaint is already
// saved, so the page only has to say that the email did not go out.
export async function emailTicket(ticketNo, email) {
  try {
    return ok(await sb.functions.invoke('complaint-email', { body: { ticketNo, email } }))?.sent === true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

// submit_ticket refuses a complaint when too many were sent in the last hour (20261228010000_complaint_limits.sql).
// Returns which limit was reached: 'account' (5 an hour for a signed-in account), 'visitor' (10 an hour from one internet
// connection, without a name or account) or 'no_reporter' (100 an hour for all of those together). Null for any other error.
export function limitReached(err) {
  if (err?.hint !== 'complaint_rate_limit') return null;
  return ['account', 'visitor'].includes(err.details) ? err.details : 'no_reporter';
}

// Returns the ticket's status and history, or null when there is no ticket with that number.
export const trackTicket = async (ticketNo) => ok(await sb.rpc('track_ticket', { p_ticket_no: ticketNo }));

// ---------- Rating after a ticket is resolved (20261231010000_ticket_ratings.sql) ----------
// Until the migration has been run, the rating form stays hidden (notSetUp in shared/supabase.js tells that error apart).
// { rated, stars, allowed, sign_in } for the rating form, or null when there is no such ticket. Never the comment.
export const getTicketRating = async (ticketNo) => ok(await sb.rpc('ticket_rating', { p_ticket_no: ticketNo }));

// Saves 1 to 5 stars and an optional comment. The database refuses a ticket that is not Resolved or already rated.
export const rateTicket = async (ticketNo, stars, comment) =>
  ok(await sb.rpc('rate_ticket', { p_ticket_no: ticketNo, p_stars: stars, p_comment: comment?.trim() || null }));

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
