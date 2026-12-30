// Visit check-in (Module 4): staff scan the QR code on a resident's ticket, see whose ticket it is, and record the visit.
// The code can come from the camera, a picture, or the ticket number typed in. The database decides who may check a
// ticket in, and refuses a second visit on the same day (20261230000000_ticket_visits.sql).
// Address: #/admin/check-in
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import PageHero from '../../shared/PageHero.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import { checkInTicket, getTicket, listVisits } from './api.js';
import { cameraError, readQrFile, startCamera, ticketNoFrom } from './qrScan.js';
import { actionError, reporter, submittedAt, visitToday } from './tickets.js';

const NOT_OURS = 'That is not a MutiaraInfo ticket code.';
const time = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function CheckInPage() {
  usePageTitle('Visit check-in');
  const [camera, setCamera] = useState('off'); // off, starting, on
  const [no, setNo] = useState('');
  const [t, setT] = useState(null);      // the ticket that was scanned
  const [busy, setBusy] = useState('');  // 'find' or 'save'
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null); // the visit just saved
  const [visits, setVisits] = useState([]);

  const videoRef = useRef(null), stopRef = useRef(null);
  const run = useRef(0); // goes up when the camera is stopped, so a camera that starts too late is turned off again

  // On a phone the result is below the form, so bring it into view.
  const resultRef = useRef(null);
  useEffect(() => { if (t || err) resultRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [t, err]);

  const stop = () => {
    run.current += 1;
    stopRef.current?.(); stopRef.current = null;
    setCamera('off');
  };
  const loadVisits = () => listVisits().then(setVisits, (e) => console.error(e));
  useEffect(() => { loadVisits(); return () => { run.current += 1; stopRef.current?.(); }; }, []);

  // Finds the ticket for a scanned or typed code.
  const find = async (text) => {
    setErr(''); setDone(null); setT(null);
    const number = ticketNoFrom(text);
    if (!number) { setErr(NOT_OURS); return; }
    setNo(number); setBusy('find');
    try {
      const found = await getTicket(number);
      if (found) setT(found);
      else setErr(`No ticket ${number}, or it is not given to you.`);
    } catch (e) {
      console.error(e); setErr('Could not look up the ticket. Please try again.');
    } finally { setBusy(''); }
  };

  const scan = async () => {
    setErr(''); setDone(null); setT(null); setCamera('starting');
    const mine = ++run.current;
    try {
      const stopCamera = await startCamera(videoRef.current, (text) => {
        if (mine !== run.current) return;
        if (!ticketNoFrom(text)) { setErr(NOT_OURS); return; } // keep looking: another code may be in view
        stop(); find(text);
      });
      if (mine !== run.current) { stopCamera(); return; }
      stopRef.current = stopCamera; setCamera('on');
    } catch (e) {
      if (mine !== run.current) return;
      setCamera('off'); setErr(cameraError(e));
    }
  };

  const picture = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so the same picture can be chosen again
    if (!file) return;
    stop(); setErr(''); setDone(null); setT(null);
    let text = null;
    try { text = await readQrFile(file); } catch (ex) { console.error(ex); }
    if (text) find(text); else setErr('No QR code was found in that picture.');
  };

  const checkIn = async () => {
    setBusy('save'); setErr('');
    try {
      const visit = await checkInTicket(t.id);
      setDone(visit);
      setT({ ...t, history: [...t.history, visit] });
      loadVisits();
    } catch (e) {
      // Someone else checked it in since it was scanned: load it again, which shows when.
      if (e?.hint === 'already_checked_in') await find(t.ticket_no);
      else { console.error(e); setErr(actionError(e, 'record the visit')); }
    } finally { setBusy(''); }
  };

  const earlier = t && visitToday(t.history);
  const today = visits.filter((v) => visitToday([v]));
  return (
    <section>
      <PageHero kicker="Staff" title="Visit check-in" sub="Scan the QR code on a resident’s ticket when you meet them, and the visit is added to the ticket’s history." />
      <div className="row r3">
        <div className="stack">
          <div className="card stack">
            <h2>Scan the ticket</h2>
            <video ref={videoRef} className="scanview" hidden={camera === 'off'} muted playsInline aria-label="Camera view" />
            {camera === 'on' && <p className="mut" role="status">Hold the QR code in front of the camera.</p>}
            {camera === 'off'
              ? <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={scan}>Scan with the camera</button>
              : <button type="button" className="btn s" style={{ alignSelf: 'flex-start' }} onClick={stop}>{camera === 'starting' ? 'Starting the camera… Cancel' : 'Stop the camera'}</button>}
          </div>
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); stop(); find(no); }}>
            <h2>No camera?</h2>
            <div><label htmlFor="cn">Ticket number</label>
              <input id="cn" className="in" placeholder="LRT-2026-0003-K7F2QX" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={no} onChange={(e) => setNo(e.target.value)} /></div>
            <button className="btn s" type="submit" style={{ alignSelf: 'flex-start' }} disabled={!no.trim() || !!busy}>Find ticket</button>
            <div><label htmlFor="cp">Or choose a picture of the QR code</label>
              <input id="cp" className="in" type="file" accept="image/*" onChange={picture} /></div>
          </form>
        </div>
        <div className="stack">
          <div className="stack ckresult" ref={resultRef}>
          {busy === 'find' && <p className="mut" role="status">Looking up the ticket…</p>}
          {err && <p className="err" role="alert">{err}</p>}
          {t && (
            <div className="card stack">
              <h2>{t.ticket_no}</h2>
              <dl className="facts">
                <dt>Reported by</dt><dd>{reporter(t)}</dd>
                <dt>Category</dt><dd>{t.category}</dd>
                <dt>Location</dt><dd>{t.location || 'Not given'}</dd>
                <dt>Status</dt><dd>{t.status}</dd>
                <dt>Assigned to</dt><dd>{t.assigned_to || 'Unassigned'}</dd>
              </dl>
              {done ? <p className="ok" role="status"><b>Visit recorded</b> at {time(done.created_at)}. The resident sees it when they track this ticket.</p>
                : earlier ? <p className="note" role="status"><b>Already checked in today</b> at {time(earlier.created_at)}. A ticket is checked in once a day.</p>
                  : <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={!!busy} onClick={checkIn}>{busy === 'save' ? 'Saving…' : 'Check in this visit'}</button>}
              <Link className="cklink" style={{ marginTop: 8 }} to={`/admin/tickets/${t.ticket_no}`}>Open the full ticket</Link>
            </div>
          )}
          </div>
          <div className="card stack">
            <h2>Checked in today: {today.length}</h2>
            {today.length ? (
              <ul className="cklist">
                {today.map((v) => (
                  <li key={v.id}><Link className="cklink" to={`/admin/tickets/${v.tickets?.ticket_no}`}>{v.tickets?.ticket_no}</Link>
                    <span className="mut"> · {submittedAt(v.created_at)}</span></li>
                ))}
              </ul>
            ) : <p className="mut">Nobody yet. Each visit you record appears here.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
