// One of a signed-in resident's complaints: what they reported, its status, and the history with the team's replies.
// Opened from My complaints. Someone else's ticket number shows "not found", the same as a number that does not exist.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { when } from '../../shared/util.js';
import Icon from '../../shared/Icon.jsx';
import PageHero from '../../shared/PageHero.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import { getMyTicket } from './api.js';
import { StatusPill } from './MyComplaintsPage.jsx';
import TicketProgress from './TicketProgress.jsx';
import TicketRating from './TicketRating.jsx';
import TicketQr from './TicketQr.jsx';

const Back = () => <Link className="back" to="/my-complaints"><Icon name="back" size={18} />All my complaints</Link>;

export default function MyComplaintPage() {
  const { no } = useParams();
  usePageTitle(`Complaint ${no}`);
  const [t, setT] = useState(undefined); // undefined while loading, null when not found
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    setT(undefined); setErr('');
    getMyTicket(no)
      .then((row) => { if (live) setT(row); })
      .catch((e) => { console.error(e); if (live) setErr('Could not load this complaint. Please try again later.'); });
    return () => { live = false; };
  }, [no]);

  if (err) return <section><Back /><p className="err" role="alert">{err}</p></section>;
  if (t === undefined) return <section><Back /><p className="mut" role="status">Loading the complaint…</p></section>;
  if (t === null) {
    return (
      <section>
        <Back />
        <div className="card stack" style={{ maxWidth: 640 }}>
          <h1>Complaint not found</h1>
          <p>None of your complaints has the number <b>{no}</b>.</p>
        </div>
      </section>
    );
  }

  return (
    <section>
      <Back />
      <PageHero kicker="My complaints" title={t.ticket_no} sub={`${t.category} · reported ${when(t.created_at)}`} />
      <div className="row r3">
        <div className="card">
          <h2>Status <StatusPill status={t.status} /></h2>
          <TicketProgress t={t} />
          <TicketRating ticketNo={t.ticket_no} status={t.status} />
        </div>
        <div className="card">
          <h2>What you reported</h2>
          <dl className="mydl">
            <dt>Category</dt><dd>{t.category}</dd>
            <dt>Description</dt><dd className="hnote">{t.description}</dd>
            <dt>Location</dt><dd>{t.location || 'Not given'}</dd>
            <dt>Area</dt><dd>{t.zones?.name || 'Not given'}</dd>
            <dt>Photo</dt><dd>{t.photo_path ? 'Attached (only the team can view it)' : 'None'}</dd>
            <dt>Name on the complaint</dt><dd>{t.reporter_name || 'Not given'}</dd>
            <dt>Handled by</dt><dd>{t.assigned_to || 'Not assigned yet'}</dd>
          </dl>
          <TicketQr ticketNo={t.ticket_no} />
        </div>
      </div>
    </section>
  );
}
