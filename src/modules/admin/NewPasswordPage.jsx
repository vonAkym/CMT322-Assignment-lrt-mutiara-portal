// The page the link in the "forgot password" email opens (see shared/emailLink.js). The link has already signed the
// person in, so they only choose a new password. Anyone who did not come from such a link is sent to ask for one.
import { useState } from 'react';
import { Link } from 'react-router';
import { clearResetting, isResetting } from '../../shared/emailLink.js';
import { HOME, useStaff } from '../../shared/staff.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import { setPassword } from './api.js';
import AuthPage from './AuthPage.jsx';
import { explain } from './LoginPage.jsx';
import { MIN_PASSWORD } from './SignUpPage.jsx';

export default function NewPasswordPage() {
  const { ready, user, kind } = useStaff();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [formErr, setFormErr] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  usePageTitle(done ? 'Password changed' : 'Choose a new password');

  if (!ready) return <p className="mut" role="status" style={{ padding: '40px 0' }}>Checking your sign-in…</p>;

  if (done) {
    return (
      <AuthPage title="Your password is changed" sub="You are signed in here, and signed out on every other device.">
        <div className="auth-form">
          <p className="ok" role="status">Use your new password the next time you sign in.</p>
          <p>
            <Link className="btn" to={HOME[kind] || '/'}>
              {{ staff: 'Go to the dashboard', resident: 'Go to My complaints' }[kind] || 'Go to the home page'}
            </Link>
          </p>
        </div>
      </AuthPage>
    );
  }

  if (!user || !isResetting()) {
    return (
      <AuthPage title="Ask for a link first" sub="To choose a new password, open the link we send to your email.">
        <div className="auth-form"><Link className="btn" to="/forgot">Get a link</Link></div>
      </AuthPage>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) {
      setErr(`Use at least ${MIN_PASSWORD} characters for your password.`);
      document.getElementById('np').focus();
      return;
    }
    setBusy(true); setFormErr('');
    try {
      await setPassword(pw);
      clearResetting();
      setDone(true);
    } catch (e2) {
      console.error(e2);
      setFormErr(explain(e2));
    }
    setBusy(false);
  };

  return (
    <AuthPage title="Choose a new password" sub={user.email ? `For the account ${user.email}.` : undefined}>
      <form className="auth-form" noValidate onSubmit={submit} aria-describedby={formErr ? 'nf-err' : undefined}>
        {/* Not shown: tells password managers which account the new password is for. */}
        <input type="text" autoComplete="username" value={user.email || ''} readOnly hidden />
        <div>
          <label htmlFor="np">New password</label>
          <div className="pw">
            <input id="np" className="in" type={show ? 'text' : 'password'} autoComplete="new-password"
              aria-invalid={!!err} aria-describedby={err ? 'np-err np-hint' : 'np-hint'}
              value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); setFormErr(''); }} />
            <button type="button" className="pw-btn" aria-pressed={show} aria-controls="np" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {err && <p className="err" id="np-err">{err}</p>}
          <p className="mut small" id="np-hint">At least {MIN_PASSWORD} characters.</p>
        </div>
        {formErr && <p className="err" id="nf-err" role="alert">{formErr}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
      </form>
    </AuthPage>
  );
}
