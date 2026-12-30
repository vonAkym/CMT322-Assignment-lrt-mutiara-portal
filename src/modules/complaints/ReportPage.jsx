// Report page: sends a complaint to the database and shows the ticket number, with a QR code that opens its status.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { isPhotoOk } from '../../shared/supabase.js';
import ZoneSelect from '../../shared/ZoneSelect.jsx';
import { submitTicket, emailTicket, limitReached } from './api.js';
import { trackUrl } from './TrackPage.jsx';
import TicketQr from './TicketQr.jsx';
import { myComplaintUrl } from './MyComplaintsPage.jsx';
import { useStaff } from '../../shared/staff.jsx';
import PageHero from '../../shared/PageHero.jsx';

// The longest location and name the database accepts (20261228010000_complaint_limits.sql).
const LOCATION_MAX = 200, NAME_MAX = 100, EMAIL_MAX = 254;
// The same check as the email function (supabase/functions/complaint-email/message.js): one plain address.
const isEmail = (s) => /^[^\s@,;:<>()[\]"\\]+@[^\s@,;:<>()[\]"\\]+\.[^\s@,;:<>()[\]"\\]+$/.test(s);
const CATEGORIES = ['Noise', 'Dust', 'Road damage', 'Safety hazard', 'Blocked access', 'Other'];

// What to say when the database refuses a complaint because of the hourly limit (see limitReached in api.js).
// The form keeps what was typed, so nothing has to be written again.
export function limitMessage(limit, { resident, anonymous }) {
  if (limit === 'account') {
    return 'You have sent 5 complaints in the last hour, the most allowed. Please wait a while before sending another. What you wrote is still in the form.';
  }
  const tip = resident && anonymous
    ? 'Please try again later, or untick “Submit without my name” to send it with your name.'
    : resident
      ? 'Please try again later.'
      : 'Please try again later, or sign in and send it with your name.';
  const why = limit === 'visitor'
    ? 'Too many complaints have been sent from your internet connection this hour.'
    : 'A lot of complaints have been sent without an account in the last hour.';
  return `${why} ${tip} What you wrote is still in the form.`;
}

// Address of this page with the location already filled in, e.g. from the map or an advisory.
export const reportUrl = (location) => (location ? `/report?location=${encodeURIComponent(location)}` : '/report');

export default function ReportPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fileRef = useRef(null);
  const blank = { category: CATEGORIES[0], description: '', location: (params.get('location') || '').slice(0, LOCATION_MAX), zoneId: '', name: '', email: null, anonymous: false };
  const [v, setV] = useState(blank);
  const [descErr, setDescErr] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const [emailErr, setEmailErr] = useState(false);
  const [mail, setMail] = useState(null); // the confirmation email: { no, to, state: 'sending' | 'sent' | 'failed' }
  const [sending, setSending] = useState(false);
  const [limitMsg, setLimitMsg] = useState(''); // the hourly complaint limit was reached
  const [ticket, setTicket] = useState('');
  const [photoLost, setPhotoLost] = useState(false); // the complaint was saved, but its photo was not
  const [linked, setLinked] = useState(false); // the new ticket is in My complaints (sent by a resident, with a name)
  // Signed-in residents' complaints go to My complaints, unless sent without a name.
  const account = useStaff();
  const resident = !!account?.resident;
  // v.email is null until the box is changed. Until then a resident's own address is filled in, except for a complaint
  // without a name: the address is kept with the complaint, so it would no longer be anonymous.
  const email = v.email ?? ((resident && !v.anonymous && account.user?.email) || '');

  // Opening the page again from another marker or advisory fills in the new location.
  useEffect(() => { setV((x) => ({ ...x, location: (params.get('location') || '').slice(0, LOCATION_MAX) })); }, [params]);

  const field = (k) => ({ value: v[k], onChange: (e) => setV({ ...v, [k]: e.target.value }) });

  const submit = async (e) => {
    e.preventDefault();
    // The database needs 5 to 2000 characters, so check that here first.
    const d = v.description.trim(), to = email.trim(), file = fileRef.current.files[0];
    let ok = true;
    setDescErr(d.length < 5); if (d.length < 5) ok = false;
    setPhotoErr(''); setLimitMsg('');
    if (file && !isPhotoOk(file)) { setPhotoErr('Photo must be a JPG or PNG up to 5 MB.'); ok = false; }
    setEmailErr(!!to && !isEmail(to)); if (to && !isEmail(to)) ok = false;
    if (!ok) return;
    setSending(true);
    try {
      const sent = await submitTicket({ ...v, description: d, file });
      setTicket(sent.ticketNo);
      setPhotoLost(sent.photoFailed);
      setLinked(resident && !v.anonymous);
      const no = sent.ticketNo;
      setMail(to ? { no, to, state: 'sending' } : null);
      // Not awaited: the ticket number shows straight away, and the line about the email changes when it is done.
      if (to) emailTicket(no, to).then((went) => setMail((m) => (m?.no === no ? { no, to, state: went ? 'sent' : 'failed' } : m)));
      setV({ ...blank, location: '' });
      fileRef.current.value = '';
    } catch (err) {
      const limit = limitReached(err);
      // Reaching the limit is expected, not a fault, so it is not logged as an error.
      if (limit) setLimitMsg(limitMessage(limit, { resident, anonymous: v.anonymous }));
      else { console.error(err); setPhotoErr(`Could not send your complaint: ${err.message}`); }
    } finally {
      setSending(false);
    }
  };

  return (
    <section>
      <PageHero kicker="Report" photo="advisory-footpath.jpg" title="Report a complaint"
        sub="Noise, dust, damage or blocked access near the works? Tell the team and get a ticket number straight away." />
      <div className="row r3">
        <form className="card stack" noValidate onSubmit={submit}>
          <div><label htmlFor="rc">Category</label><select id="rc" className="in" {...field('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label htmlFor="rd">Describe the issue</label><textarea id="rd" className="in" rows={4} maxLength={2000} placeholder="What happened and when?" {...field('description')} />
            {descErr && <p className="err">Please describe the issue (at least 5 characters).</p>}</div>
          <div><label htmlFor="rl">Location</label><input id="rl" className="in" maxLength={LOCATION_MAX} placeholder="Street or landmark" {...field('location')} /></div>
          <div><label htmlFor="rz">Area (optional)</label><ZoneSelect id="rz" all="Not sure" value={v.zoneId} onChange={(z) => setV({ ...v, zoneId: z })} /></div>
          <div><label htmlFor="rp">Photo (JPG or PNG, up to 5 MB)</label><input id="rp" ref={fileRef} type="file" accept="image/jpeg,image/png" className="in" />
            {photoErr && <p className="err">{photoErr}</p>}</div>
          <div><label htmlFor="rn">Your name (optional)</label><input id="rn" className="in" maxLength={NAME_MAX} {...field('name')} /></div>
          <div><label htmlFor="re">Email for updates (optional)</label><input id="re" type="email" className="in" maxLength={EMAIL_MAX} autoComplete="email" placeholder="you@example.com" aria-describedby="re-note" value={email} onChange={(e) => setV({ ...v, email: e.target.value })} />
            {emailErr && <p className="err">Please check the email address, or leave it empty.</p>}
            <p id="re-note" className="mut small">
              {v.anonymous
                ? 'Leave this empty to stay anonymous. If you fill it in, your address is kept with the complaint.'
                : 'We email your ticket number, then each time the status changes. Your address is kept for this, but not shown on the ticket.'}
            </p></div>
          <label style={{ fontWeight: 400 }}><input type="checkbox" checked={v.anonymous} onChange={(e) => setV({ ...v, anonymous: e.target.checked })} /> Submit without my name</label>
          {resident && (
            <p className="mut small" role="note">
              {v.anonymous
                ? 'Sent without your name, this complaint is not linked to your account and will not appear in My complaints. Keep the ticket number to track it.'
                : 'You are signed in, so this complaint will also appear in My complaints.'}
            </p>
          )}
          {limitMsg && <p className="err" role="alert">{limitMsg}</p>}
          <button className="btn" type="submit" style={{ alignSelf: 'flex-start' }} disabled={sending}>{sending ? 'Sending…' : 'Submit complaint'}</button>
        </form>
        <div className="stack">
          <div className="card"><h2>What happens next</h2><p>1. You submit the complaint.<br />2. You receive a ticket number and a QR code.<br />3. The team reviews and replies.<br />4. You track progress with your ticket number, or by scanning the QR code.</p></div>
          {ticket && (
            <div className="ok" role="status">
              <b>Your ticket number</b>
              <div style={{ fontSize: 24, fontWeight: 600 }}>{ticket}</div>
              <p>Keep it to track your complaint.</p>
              {mail?.state === 'sending' && <p>Sending a confirmation to {mail.to}…</p>}
              {mail?.state === 'sent' && <p>We sent a confirmation to {mail.to}, and will email you there when the status changes. <b>Check your spam folder:</b> if it is there, choose “Not spam” so the next ones reach your inbox.</p>}
              {mail?.state === 'failed' && <p><b>The confirmation email could not be sent.</b> Your complaint is saved, so please write down the ticket number.</p>}
              {photoLost && <p><b>Your photo could not be uploaded.</b> The team has your complaint, but without the photo.</p>}
              <TicketQr ticketNo={ticket} />
              <button className="btn s" type="button" style={{ marginTop: 10 }} onClick={() => navigate(trackUrl(ticket))}>Track this ticket</button>
              {linked && <p style={{ marginTop: 10 }}>It is also saved in <Link to={myComplaintUrl(ticket)}>My complaints</Link>.</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
