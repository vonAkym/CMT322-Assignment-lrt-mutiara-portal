// The links in our account emails (confirm your email, choose a new password) open the site, and this file reads them.
// The link in the confirmation email comes back to the site as <site>#access_token=... when it worked, or
// <site>#error=...&error_code=otp_expired when it is too old or was used before. The router also uses the part
// after the #, so main.jsx calls this before the app starts: it lets Supabase read the link and sign the resident in,
// then swaps the address for a real page (which also keeps the sign-in token out of the address bar and history).
//
// The link in the "forgot password" email works the same way, but says type=recovery when it worked. An error does not
// say which email it came from, so that link is sent with ?reset=1 in its address (see requestPasswordReset in admin/api.js).
import { markActive } from './idle.js';

// Remembers, in this tab only, that the person came from a "forgot password" email. Without it the page for choosing a
// new password stays closed, so nobody can change the password of an account that was left signed in.
const RESETTING = 'mutiarainfo-resetting';
export const isResetting = () => sessionStorage.getItem(RESETTING) === '1';
export const clearResetting = () => sessionStorage.removeItem(RESETTING);

// 'ok', 'reset' (choose a new password), 'problem', or null when the page was not opened from an email link.
export function readEmailLink(hash) {
  if (!hash || hash.startsWith('#/')) return null;
  const p = new URLSearchParams(hash.slice(1));
  if (p.has('error') || p.has('error_code')) return 'problem';
  if (!p.has('access_token')) return null;
  return p.get('type') === 'recovery' ? 'reset' : 'ok';
}

export async function openEmailLink(auth) {
  const link = readEmailLink(window.location.hash);
  if (!link) return;
  let worked = link !== 'problem';
  const reset = link === 'reset' || new URLSearchParams(window.location.search).has('reset');
  try {
    const { error } = await auth.initialize(); // waits for the check Supabase started by itself; never runs it twice
    if (error) worked = false;
  } catch (e) {
    console.error(e);
    worked = false;
  }
  if (worked) markActive(); // the link just signed them in, so an old time must not sign them out again
  if (worked && reset) sessionStorage.setItem(RESETTING, '1');
  const page = reset ? (worked ? '/new-password' : '/forgot?problem=1') : (worked ? '/confirmed' : '/confirmed?problem=1');
  window.history.replaceState(null, '', `${window.location.pathname}#${page}`);
}
