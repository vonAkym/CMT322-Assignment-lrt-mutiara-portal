// "Send the link again", for someone whose confirmation email (or "forgot password" email) did not arrive or whose link is too old.
// Used after signing up, on the sign-in page, on the page the link opens and on the forgot password page.
import { useEffect, useState } from 'react';
import { resendConfirmation } from './api.js';
import { explain } from './LoginPage.jsx';

// Supabase refuses a second email to the same person within a minute, so the button waits that long.
export const WAIT_SECONDS = 60;

// justSent: an email went out a moment ago, so start with the wait. send and sent: which email, and what to say afterwards.
export default function ResendLink({
  email, justSent = false, send: sendEmail = resendConfirmation,
  sent = 'If this account is waiting to be confirmed, a new link is on its way. Only the newest link works.',
}) {
  const [wait, setWait] = useState(justSent ? WAIT_SECONDS : 0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!wait) return undefined;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async () => {
    const to = email.trim();
    setDone(false); setErr('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { setErr('Enter your email, for example name@example.com.'); return; }
    setBusy(true);
    try {
      await sendEmail(to);
      setDone(true); setWait(WAIT_SECONDS);
    } catch (e) {
      console.error(e);
      setErr(explain(e));
    }
    setBusy(false);
  };

  return (
    <div>
      <button type="button" className="btn s" onClick={send} disabled={busy || wait > 0}>
        {busy ? 'Sending…' : wait > 0 ? `Send the link again in ${wait}s` : 'Send the link again'}
      </button>
      {/* Supabase answers the same for any address, so nobody can use this to test which emails have accounts. */}
      {done && <p className="mut" role="status">{sent}</p>}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
