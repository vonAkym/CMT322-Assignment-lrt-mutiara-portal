// A ticket's progress as residents see it: the four status steps, whether it went to the government officers,
// and the history with the team's replies. Used by the Feedback page and by My complaints.
// t is what track_ticket returns: { status, escalated, history: [{ status, at, kind, note }] }.
import { STAT, when } from '../../shared/util.js';

export default function TicketProgress({ t, heading = 'h3' }) {
  const H = heading;
  const i = STAT.indexOf(t.status);
  return (
    <>
      <div style={{ margin: '12px 0' }}>
        {STAT.map((s, k) => (
          <div className={`step${k <= i ? ' d' : ''}`} key={s}><i /><span style={k === i ? { fontWeight: 600 } : undefined}>{s}</span></div>
        ))}
      </div>
      {t.escalated && <p className="note">This complaint has been passed to the government officers.</p>}
      <H>History</H>
      <ol className="thist">
        {(t.history || []).map((h, k) => (
          <li key={k} className={h.kind === 'reply' || h.kind === 'visit' ? `k-${h.kind}` : undefined}>
            <b>{h.kind === 'reply' ? 'Reply from the team' : h.kind === 'escalated' ? 'Passed to the government officers' : h.kind === 'visit' ? 'Visit checked in by the team' : h.status}</b>
            {' '}<span className="mut">· {when(h.at)}</span>
            {h.kind === 'reply' && h.note && <span className="hnote">{h.note}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
