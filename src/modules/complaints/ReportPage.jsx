// Report page: sends a complaint to the database and shows the ticket number, with a QR code that opens its status.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { isPhotoOk } from '../../shared/supabase.js';
import ZoneSelect, { useZones } from '../../shared/ZoneSelect.jsx';
import { LocationPicker } from '../advisories/AdvisoryMap.jsx';
import { inPenang } from '../map/mapkit.js';
import { areaOf } from './area.js';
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
    ? 'Please try again later, or untick “Submit without my name and email” to send it with your name.'
    : resident
      ? 'Please try again later.'
      : 'Please try again later, or sign in and send it with your name.';
  const why = limit === 'visitor'
    ? 'Too many complaints have been sent from your internet connection this hour.'
    : 'A lot of complaints have been sent without an account in the last hour.';
  return `${why} ${tip} What you wrote is still in the form.`;
}

// Address of this page with the location already filled in, e.g. from the map or an advisory. at is the pin, when there is one.
export const reportUrl = (location, at) => {
  const q = new URLSearchParams();
  if (location) q.set('location', location);
  if (at?.lat != null && at?.lng != null) q.set('at', `${at.lat},${at.lng}`);
  return q.size ? `/report?${q}`.replaceAll('+', '%20') : '/report';
};
const placeIn = (params) => {
  const [lat, lng] = (params.get('at') || '').split(',').map(Number);
  return { location: (params.get('location') || '').slice(0, LOCATION_MAX), pin: inPenang(lat, lng) ? { lat, lng } : null };
};

export default function ReportPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fileRef = useRef(null);
  const blank = { category: CATEGORIES[0], description: '', ...placeIn(params), zoneId: null, name: null, email: null, anonymous: false };
  const [v, setV] = useState(blank);
  const [errs, setErrs] = useState({}); // what to correct, by the id of its box
  const [sendErr, setSendErr] = useState('');
  const [round, setRound] = useState(0); // counts the complaints sent, to start each one with a fresh map
  const [mail, setMail] = useState(null); // the confirmation email: { no, to, state: 'sending' | 'sent' | 'failed' }
  const [sending, setSending] = useState(false);
  const [limitMsg, setLimitMsg] = useState(''); // the hourly complaint limit was reached
  const [ticket, setTicket] = useState('');
  const [photoLost, setPhotoLost] = useState(false); // the complaint was saved, but its photo was not
  const [linked, setLinked] = useState(false); // the new ticket is in My complaints (sent by a resident, with a name)
  // Signed-in residents' complaints go to My complaints, unless sent without a name.
  const account = useStaff();
  const resident = !!account?.resident;
  // name and email are null until their box is changed. Until then a resident's own are filled in.
  const name = v.name ?? ((resident && account.profile?.full_name) || '');
  const email = v.email ?? ((resident && account.user?.email) || '');
  // The area is also null until chosen. Until then it follows the pin.
  const zones = useZones();
  const zoneId = v.zoneId ?? areaOf(v.pin, zones);

  // Opening the page again from another marker or advisory fills in the new place.
  useEffect(() => { setV((x) => ({ ...x, ...placeIn(params) })); }, [params]);

  // Saves what was changed, and takes away the messages it answers.
  const edit = (change, ...ids) => {
    setV((x) => ({ ...x, ...change }));
    setErrs((x) => Object.fromEntries(Object.entries(x).filter(([id]) => !ids.includes(id))));
  };
  const field = (k, id) => ({ value: v[k], onChange: (e) => edit({ [k]: e.target.value }, id) });

  const invalid = (id, note) => ({ 'aria-invalid': !!errs[id], 'aria-describedby': [note, errs[id] && `${id}-err`].filter(Boolean).join(' ') || undefined });
  const err = (id) => errs[id] && <p className="err" id={`${id}-err`}>{errs[id]}</p>;

  const submit = async (e) => {
    e.preventDefault();
    const d = v.description.trim(), file = fileRef.current.files[0];
    const who = v.anonymous ? '' : name.trim(), to = v.anonymous ? '' : email.trim();
    const where = v.location.trim();
    // In the order of the form, so the first one can be brought into view.
    const found = {};
    if (d.length < 5) found.rd = 'Please describe the issue (at least 5 characters).'; // the database needs 5 to 2000
    if (!v.pin && !where) found.rl = 'Please mark the spot on the map, or write the street or landmark here.';
    if (!v.pin && !zoneId) found.rz = 'Please choose the area, or mark the spot on the map.';
    if (file && !isPhotoOk(file)) found.rp = 'Photo must be a JPG or PNG up to 5 MB.';
    if (!v.anonymous && !who) found.rn = 'Please enter your name, or tick the box above to submit without it.';
    if (!v.anonymous && !isEmail(to)) found.re = to ? 'Please check the email address.' : 'Please enter your email, or tick the box above to submit without it.';
    setErrs(found); setSendErr(''); setLimitMsg('');
    const first = Object.keys(found)[0];
    if (first) { document.getElementById(first).focus(); return; }
    setSending(true);
    try {
      const sent = await submitTicket({
        category: v.category, description: d, pin: v.pin, zoneId, name: who, anonymous: v.anonymous, file,
        // Every page that lists complaints shows this text, so a pin without words is written out.
        location: where || `Map pin ${v.pin.lat.toFixed(5)}, ${v.pin.lng.toFixed(5)}`,
      });
      setTicket(sent.ticketNo);
      setPhotoLost(sent.photoFailed);
      setLinked(resident && !v.anonymous);
      const no = sent.ticketNo;
      setMail(to ? { no, to, state: 'sending' } : null);
      // Not awaited: the ticket number shows straight away, and the line about the email changes when it is done.
      if (to) emailTicket(no, to).then((went) => setMail((m) => (m?.no === no ? { no, to, state: went ? 'sent' : 'failed' } : m)));
      setV({ ...blank, location: '', pin: null });
      setRound((n) => n + 1);
      fileRef.current.value = '';
    } catch (ex) {
      const limit = limitReached(ex);
      // Reaching the limit is expected, not a fault, so it is not logged as an error.
      if (limit) setLimitMsg(limitMessage(limit, { resident, anonymous: v.anonymous }));
      else { console.error(ex); setSendErr(`Could not send your complaint: ${ex.message}`); }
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
          <div><label htmlFor="rd">Describe the issue</label><textarea id="rd" className="in" rows={4} maxLength={2000} placeholder="What happened and when?" {...field('description', 'rd')} {...invalid('rd')} />
            {err('rd')}</div>
          <fieldset className="plain">
            <legend>Where is it?</legend>
            <p className="mut small" style={{ marginBottom: 10 }}>Mark the exact spot, so the team knows where to go.</p>
            <LocationPicker key={`${round} ${params}`} value={v.pin} onChange={(pin) => edit({ pin }, 'rl', 'rz')} place="reported spot" locate wheelZoom={false}
              empty="No pin yet. Tap or click the map where the problem is. If you cannot, fill in the two boxes below." />
          </fieldset>
          <div><label htmlFor="rl">Street or landmark</label><input id="rl" className="in" maxLength={LOCATION_MAX} autoComplete="off" placeholder="e.g. Opposite the school gate, Jalan ABC" {...field('location', 'rl')} {...invalid('rl')} />
            {err('rl')}</div>
          <div><label htmlFor="rz">Area</label><ZoneSelect id="rz" all={v.pin ? 'Not sure' : 'Choose an area'} value={zoneId} onChange={(z) => edit({ zoneId: z }, 'rz')} {...invalid('rz')} />
            {err('rz')}
            {v.zoneId === null && zoneId && <p className="mut small">Filled in from your pin. Change it if it is wrong.</p>}</div>
          <div><label htmlFor="rp">Photo (JPG or PNG, up to 5 MB)</label><input id="rp" ref={fileRef} type="file" accept="image/jpeg,image/png" className="in" onChange={() => edit({}, 'rp')} {...invalid('rp')} />
            {err('rp')}</div>
          <label style={{ fontWeight: 400 }}><input type="checkbox" checked={v.anonymous} onChange={(e) => edit({ anonymous: e.target.checked }, 'rn', 're')} /> Submit without my name and email</label>
          {v.anonymous ? (
            <p className="mut small">We cannot email you about this complaint. Keep the ticket number you get, to track it.</p>
          ) : (
            <>
              <div><label htmlFor="rn">Your name</label><input id="rn" className="in" maxLength={NAME_MAX} autoComplete="name" value={name} onChange={(e) => edit({ name: e.target.value }, 'rn')} {...invalid('rn')} />
                {err('rn')}</div>
              <div><label htmlFor="re">Email for updates</label><input id="re" type="email" className="in" maxLength={EMAIL_MAX} autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => edit({ email: e.target.value }, 're')} {...invalid('re', 're-note')} />
                {err('re')}
                <p id="re-note" className="mut small">We email your ticket number, then each time the status changes. Your address is kept for this, but not shown on the ticket.</p></div>
            </>
          )}
          {resident && (
            <p className="mut small" role="note">
              {v.anonymous
                ? 'This complaint is not linked to your account and will not appear in My complaints.'
                : 'You are signed in, so this complaint will also appear in My complaints.'}
            </p>
          )}
          {sendErr && <p className="err" role="alert">{sendErr}</p>}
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
