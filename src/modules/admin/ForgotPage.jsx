// "Forgot your password?": residents and staff ask for an email with a link to choose a new one.
// A link that is too old or was used before also opens this page (?problem=1, see shared/emailLink.js).
import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import usePageTitle from '../../shared/usePageTitle.js';
import { requestPasswordReset } from './api.js';
import AuthPage from './AuthPage.jsx';
import { explain } from './LoginPage.jsx';
import ResendLink from './ResendLink.jsx';

export default function ForgotPage() {
  const [params] = useSearchParams();
  const problem = params.has('problem');
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email || ''); // typed on the sign-in page already
  const [err, setErr] = useState('');
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');
  usePageTitle(sentTo ? 'Check your email' : problem ? 'Link not working' : 'Forgot your password');

  const submit = async (e) => {
    e.preventDefault();
    const to = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      setErr('Enter your email, for example name@example.com.');
      document.getElementById('fe').focus();
      return;
    }
    setBusy(true); setFormErr('');
    try {
      await requestPasswordReset(to);
      setSentTo(to);
    } catch (e2) {
      console.error(e2);
      setFormErr(explain(e2));
    }
    setBusy(false);
  };

  if (sentTo) {
    return (
      <AuthPage title="Check your email" sub="The link in it lets you choose a new password.">
        <div className="auth-form">
          {/* Never says whether the account exists, so nobody can use this to test which emails have one. */}
          <p className="ok" role="status">If <b>{sentTo}</b> has an account, a link is on its way to it.</p>
          <p className="mut">No email after a few minutes? Check your spam folder and the spelling of your email, or send it again.</p>
          <ResendLink email={sentTo} justSent send={requestPasswordReset}
            sent="If this email has an account, a new link is on its way. Only the newest link works." />
          <p><Link className="btn" to="/login" state={state}>Back to sign in</Link></p>
        </div>
      </AuthPage>
    );
  }

  return (
    <AuthPage title={problem ? 'This link did not work' : 'Forgot your password?'}
      sub={problem ? 'It may be too old, or it was already used. Enter your email to get a new one.'
        : 'Enter the email you sign in with. We will send you a link to choose a new password.'}>
      <form className="auth-form" noValidate onSubmit={submit} aria-describedby={formErr ? 'ff-err' : undefined}>
        <div>
          <label htmlFor="fe">Email</label>
          <input id="fe" className="in" type="email" autoComplete="username" inputMode="email" spellCheck={false}
            aria-invalid={!!err} aria-describedby={err ? 'fe-err' : undefined}
            value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); setFormErr(''); }} />
          {err && <p className="err" id="fe-err">{err}</p>}
        </div>
        {formErr && <p className="err" id="ff-err" role="alert">{formErr}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send me a link'}</button>
      </form>
      <div className="auth-next">
        <h2>Remembered it?</h2>
        <Link className="btn s" to="/login" state={state}>Back to sign in</Link>
      </div>
    </AuthPage>
  );
}
