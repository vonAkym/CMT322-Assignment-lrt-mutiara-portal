// The link in the confirmation email comes back to the site as <site>#access_token=... when it worked, or
// <site>#error=...&error_code=otp_expired when it is too old or was used before. The router also uses the part
// after the #, so main.jsx calls this before the app starts: it lets Supabase read the link and sign the resident in,
// then swaps the address for a real page (which also keeps the sign-in token out of the address bar and history).
import { markActive } from './idle.js';

// 'ok', 'problem', or null when the page was not opened from an email link.
export function readEmailLink(hash) {
  if (!hash || hash.startsWith('#/')) return null;
  const p = new URLSearchParams(hash.slice(1));
  if (p.has('error') || p.has('error_code')) return 'problem';
  return p.has('access_token') ? 'ok' : null;
}

export async function openEmailLink(auth) {
  const link = readEmailLink(window.location.hash);
  if (!link) return;
  let worked = link === 'ok';
  try {
    const { error } = await auth.initialize(); // waits for the check Supabase started by itself; never runs it twice
    if (error) worked = false;
  } catch (e) {
    console.error(e);
    worked = false;
  }
  if (worked) markActive(); // the link just signed them in, so an old time must not sign them out again
  window.history.replaceState(null, '', `${window.location.pathname}#/confirmed${worked ? '' : '?problem=1'}`);
}
