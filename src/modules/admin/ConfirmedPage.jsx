// The page the link in the confirmation email opens (see shared/emailLink.js).
// When the link worked, the resident is confirmed and already signed in. When it is too old or was used before,
// they can ask for a new one.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useStaff } from '../../shared/staff.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import AuthPage from './AuthPage.jsx';
import ResendLink from './ResendLink.jsx';

export default function ConfirmedPage() {
  const [params] = useSearchParams();
  const problem = params.has('problem');
  usePageTitle(problem ? 'Link not working' : 'Email confirmed');
  const { ready, kind } = useStaff();
  const [email, setEmail] = useState('');

  if (problem) {
    return (
      <AuthPage title="This link did not work" sub="It may be too old, or it was already used.">
        <div className="auth-form">
          <p>Already opened the link once? Your email may be confirmed, so try signing in first.</p>
          <p><Link className="btn" to="/login">Go to sign in</Link></p>
          <div>
            <label htmlFor="ce">Email, to get a new link</label>
            <input id="ce" className="in" type="email" autoComplete="email" inputMode="email" spellCheck={false}
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <ResendLink email={email} />
        </div>
      </AuthPage>
    );
  }

  if (!ready) return <p className="mut" role="status" style={{ padding: '40px 0' }}>Checking your sign-in…</p>;

  // Opened without coming from the email link: nothing was confirmed, so do not say so.
  if (!kind) {
    return (
      <AuthPage title="Sign in to continue" sub="Open the link in your confirmation email first if you just created an account.">
        <div className="auth-form"><Link className="btn" to="/login">Go to sign in</Link></div>
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Your email is confirmed" sub="Your account is ready and you are signed in.">
      <div className="auth-form">
        <p className="ok" role="status">Thank you. We now know this email address is yours.</p>
        <p><Link className="btn" to="/">Go to the home page</Link></p>
      </div>
    </AuthPage>
  );
}
