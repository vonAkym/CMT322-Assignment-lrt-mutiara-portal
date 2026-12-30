// UC01 Login: one sign-in page for staff and residents, with their email and password.
// Afterwards they go back to the page they asked for, if it is one for their kind of account,
// or else to their own start page: the dashboard for staff, the home page for residents (HOME in shared/staff.jsx).
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { HOME, kindOf, useStaff } from '../../shared/staff.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import AuthPage from './AuthPage.jsx';
import ResendLink from './ResendLink.jsx';

// Supabase's messages, in plain words (the other account pages use it too).
export function explain(err) {
  const m = err?.message || '';
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password. Please check them and try again.';
  if (/email not confirmed/i.test(m)) return 'This email has not been confirmed yet. Open the link in the confirmation email first.';
  if (/user already registered|already been registered/i.test(m)) return 'An account with this email already exists. Sign in instead.';
  if (/for security purposes|rate limit/i.test(m)) return 'Too many emails were asked for. Please wait a while and try again.';
  if (/error sending|not authorized/i.test(m)) return 'We could not send the email. Check the address, or try again later.';
  if (/failed to fetch|network/i.test(m)) return 'Could not reach the server. Check your connection and try again.';
  if (/different from the old password/i.test(m)) return 'That is already your password. Choose a different one, or keep it and go on.';
  if (/session missing|session_not_found|session from session_id/i.test(m)) return 'This link has run out. Ask for a new one from the sign-in page.';
  return m || 'Could not sign in. Please try again.';
}

// What each kind of page is called, for the note shown when someone signed in as the other kind tries to open one.
const NEED = { staff: 'staff', resident: 'residents' };

export default function LoginPage() {
  usePageTitle('Sign in');
  const { ready, kind, signIn } = useStaff();
  const navigate = useNavigate();
  const { state } = useLocation();
  // The page asked for, only for the kind of account it is for. Anyone else starts at their own start page.
  const to = (k) => (state?.from && state.need === k ? state.from : HOME[k]);
  // Signed in, but as the wrong kind of account for the page asked for (e.g. a resident opening /admin).
  const wrongKind = ready && kind && state?.need && state.need !== kind;

  const [v, setV] = useState({ email: '', password: '' });
  const [errs, setErrs] = useState({});
  const [formErr, setFormErr] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false); // right password, but the email was never confirmed
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  // Already signed in: nothing to do here, unless they need a different kind of account for the page they asked for.
  if (ready && kind && !busy && !wrongKind) return <Navigate to={to(kind)} replace />;

  const field = (k) => ({
    value: v[k],
    onChange: (e) => { setV({ ...v, [k]: e.target.value }); if (errs[k]) setErrs({ ...errs, [k]: '' }); setFormErr(''); setUnconfirmed(false); },
  });

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) next.email = 'Enter your email, for example name@example.com.';
    if (!v.password) next.password = 'Enter your password.';
    setErrs(next);
    if (Object.keys(next).length) {
      document.getElementById(next.email ? 'le' : 'lp').focus();
      return;
    }
    setBusy(true); setFormErr(''); setUnconfirmed(false);
    try {
      const profile = await signIn(v.email, v.password);
      navigate(to(kindOf(profile)), { replace: true });
    } catch (err) {
      console.error(err);
      setFormErr(explain(err));
      setUnconfirmed(/email not confirmed/i.test(err?.message || ''));
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Sign in" sub="Residents sign in to follow their complaints. Staff sign in to manage tickets and advisories.">
      {wrongKind && (
        <p className="note" role="status">That page is for {NEED[state.need]} only. You are signed in with a {kind} account: sign in with a {state.need} account to open it.</p>
      )}
      <form className="auth-form" noValidate onSubmit={submit} aria-describedby={formErr ? 'lf-err' : undefined}>
        <div>
          <label htmlFor="le">Email</label>
          <input id="le" className="in" type="email" autoComplete="username" inputMode="email" spellCheck={false}
            aria-invalid={!!errs.email} aria-describedby={errs.email ? 'le-err' : undefined} {...field('email')} />
          {errs.email && <p className="err" id="le-err">{errs.email}</p>}
        </div>
        <div>
          <label htmlFor="lp">Password</label>
          <div className="pw">
            <input id="lp" className="in" type={show ? 'text' : 'password'} autoComplete="current-password"
              aria-invalid={!!errs.password} aria-describedby={errs.password ? 'lp-err' : undefined} {...field('password')} />
            <button type="button" className="pw-btn" aria-pressed={show} aria-controls="lp" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {errs.password && <p className="err" id="lp-err">{errs.password}</p>}
          <Link className="auth-forgot" to="/forgot" state={{ ...state, email: v.email }}>Forgot your password?</Link>
        </div>
        {formErr && <p className="err" id="lf-err" role="alert">{formErr}</p>}
        {unconfirmed && <ResendLink email={v.email} />}
        <button className="btn" type="submit" disabled={busy || !ready}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="auth-next">
        <h2>New here?</h2>
        <p>Residents can create a free account to keep their complaints in one place.</p>
        <Link className="btn s" to="/signup" state={state}>Create a resident account</Link>
      </div>
      <div className="auth-foot">
        <p>You don&apos;t need an account to <Link to="/report">report a complaint</Link> or <Link to="/track">follow it with your ticket number</Link>.</p>
        <p>Staff accounts are set up by an admin.</p>
      </div>
    </AuthPage>
  );
}
