// Residents create their own account here (name, email and password). Every new account is a resident:
// the database gives it that role, and only an admin can change it (Manage staff).
// If the Supabase project asks new accounts to confirm their email, the page says so; otherwise they are signed in
// straight away and go on like after signing in.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { HOME, useStaff } from '../../shared/staff.jsx';
import PageHero from '../../shared/PageHero.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import { explain } from './LoginPage.jsx';
import ResendLink from './ResendLink.jsx';

export const MIN_PASSWORD = 8;

export default function SignUpPage() {
  usePageTitle('Create an account');
  const { ready, kind, signUp } = useStaff();
  const navigate = useNavigate();
  const { state } = useLocation();
  const to = state?.from && state.need === 'resident' ? state.from : HOME.resident;

  const [v, setV] = useState({ name: '', email: '', password: '' });
  const [errs, setErrs] = useState({});
  const [formErr, setFormErr] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState(''); // the email the confirmation link went to

  // Already signed in: nothing to do here.
  if (ready && kind && !busy) return <Navigate to={kind === 'staff' ? HOME.staff : to} replace />;

  const field = (k) => ({
    value: v[k],
    onChange: (e) => { setV({ ...v, [k]: e.target.value }); if (errs[k]) setErrs({ ...errs, [k]: '' }); setFormErr(''); },
  });

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    const name = v.name.trim();
    if (name.length < 2 || name.length > 80) next.name = 'Enter your name (2 to 80 characters).';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) next.email = 'Enter your email, for example name@example.com.';
    if (v.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters for your password.`;
    setErrs(next);
    const first = ['name', 'email', 'password'].find((k) => next[k]);
    if (first) {
      document.getElementById({ name: 'sn', email: 'se', password: 'sp' }[first]).focus();
      return;
    }
    setBusy(true); setFormErr('');
    try {
      const res = await signUp(name, v.email, v.password);
      if (res.confirm) { setSentTo(v.email.trim()); setBusy(false); return; }
      navigate(to, { replace: true });
    } catch (err) {
      console.error(err);
      setFormErr(explain(err));
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <section>
        <PageHero kicker="Account" title="Check your email" sub="One more step before you can sign in." />
        <div className="card stack" style={{ maxWidth: 640 }}>
          <p className="ok" role="status">We sent a confirmation link to <b>{sentTo}</b>. Open it to confirm the address is yours. You can't sign in until you do.</p>
          <p className="mut">No email after a few minutes? Check your spam folder, or send it again.</p>
          <ResendLink email={sentTo} justSent />
          <p><Link className="btn" to="/login" state={state}>Go to sign in</Link></p>
        </div>
      </section>
    );
  }

  return (
    <section>
      <PageHero kicker="Account" title="Create a resident account" sub="Keep the complaints you report in one place and follow their progress." />
      <div className="row r3">
        <form className="card stack" noValidate onSubmit={submit} aria-describedby={formErr ? 'sf-err' : undefined}>
          <div>
            <label htmlFor="sn">Full name</label>
            <input id="sn" className="in" autoComplete="name" maxLength={80}
              aria-invalid={!!errs.name} aria-describedby={errs.name ? 'sn-err' : undefined} {...field('name')} />
            {errs.name && <p className="err" id="sn-err">{errs.name}</p>}
          </div>
          <div>
            <label htmlFor="se">Email</label>
            <input id="se" className="in" type="email" autoComplete="email" inputMode="email" spellCheck={false}
              aria-invalid={!!errs.email} aria-describedby={errs.email ? 'se-err' : undefined} {...field('email')} />
            {errs.email && <p className="err" id="se-err">{errs.email}</p>}
          </div>
          <div>
            <label htmlFor="sp">Password</label>
            <div className="pw">
              <input id="sp" className="in" type={show ? 'text' : 'password'} autoComplete="new-password"
                aria-invalid={!!errs.password} aria-describedby={errs.password ? 'sp-err sp-hint' : 'sp-hint'} {...field('password')} />
              <button type="button" className="pw-btn" aria-pressed={show} aria-controls="sp" onClick={() => setShow(!show)}>
                {show ? 'Hide' : 'Show'}
              </button>
            </div>
            {errs.password && <p className="err" id="sp-err">{errs.password}</p>}
            <p className="mut small" id="sp-hint">At least {MIN_PASSWORD} characters.</p>
          </div>
          {formErr && <p className="err" id="sf-err" role="alert">{formErr}</p>}
          <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }} disabled={busy || !ready}>
            {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <div className="card">
          <h2>Already have an account?</h2>
          <p><Link className="btn o" to="/login" state={state}>Sign in</Link></p>
          <p className="mut">Staff accounts are not made here: an admin sets them up.</p>
          <p className="mut">You don&apos;t need an account to report a complaint or follow it: use your ticket number on the Feedback page.</p>
        </div>
      </div>
    </section>
  );
}
