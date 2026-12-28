// My complaints: a signed-in resident's own complaints, newest first. Each one opens its details and status.
// Only for residents (resident: true in routes.jsx). Complaints sent without a name are not linked to the account.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ago, when } from '../../shared/util.js';
import PageHero from '../../shared/PageHero.jsx';
import usePageTitle from '../../shared/usePageTitle.js';
import { listMyTickets } from './api.js';

// Address of one complaint's page, e.g. /my-complaints/LRT-2026-0003-K7F2QX.
export const myComplaintUrl = (ticketNo) => `/my-complaints/${encodeURIComponent(ticketNo)}`;

// The status as a coloured label: green when resolved, highlighted while the team is working on it.
export const STATUS_PILL = { Resolved: 'dn', 'In progress': 'on' };
export const StatusPill = ({ status }) => <span className={`pill ${STATUS_PILL[status] || ''}`}>{status}</span>;

export default function MyComplaintsPage() {
  usePageTitle('My complaints');
  const [list, setList] = useState(null); // null while loading
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    listMyTickets()
      .then((rows) => { if (live) setList(rows); })
      .catch((e) => { console.error(e); if (live) setErr('Could not load your complaints. Please try again later.'); });
    return () => { live = false; };
  }, []);

  const open = list ? list.filter((t) => t.status !== 'Resolved').length : 0;

  return (
    <section>
      <PageHero kicker="Account" title="My complaints"
        sub="Every complaint you reported while signed in. Open one to see its details, its status and the team's replies." />
      {err && <p className="err" role="alert">{err}</p>}
      {!err && !list && <p className="mut" role="status">Loading your complaints…</p>}
      {list && list.length === 0 && (
        <div className="card stack" style={{ maxWidth: 640 }}>
          <h2>No complaints yet</h2>
          <p>Complaints you report while signed in will show up here, so you can follow them without keeping the ticket number.</p>
          <p><Link className="btn" to="/report">Report a complaint</Link></p>
        </div>
      )}
      {list && list.length > 0 && (
        <>
          <p className="mut" role="status">
            {list.length} complaint{list.length === 1 ? '' : 's'} · {open} still open
          </p>
          <ul className="mylist">
            {list.map((t) => (
              <li key={t.ticket_no}>
                <Link className="card mycard" to={myComplaintUrl(t.ticket_no)}>
                  <span className="mycard-top">
                    <b>{t.ticket_no}</b>
                    <StatusPill status={t.status} />
                  </span>
                  <span className="mycard-cat">{t.category}{t.location ? ` · ${t.location}` : ''}</span>
                  <span className="mycard-desc">{t.description}</span>
                  <span className="mut small"><time dateTime={t.created_at} title={when(t.created_at)}>Reported {ago(t.created_at)}</time></span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mut small mynote">Complaints sent with &ldquo;Submit without my name&rdquo; are not linked to your account, so they are not listed here. Use their ticket number on the <Link to="/track">Feedback</Link> page.</p>
        </>
      )}
    </section>
  );
}
