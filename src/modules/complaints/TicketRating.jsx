// Rating after a ticket is resolved: 1 to 5 stars and an optional short comment, once per ticket.
// Shown under a ticket's progress on the Feedback page and on My complaints. The database decides who may rate and
// when (rate_ticket in 20261231010000_ticket_ratings.sql); this form only offers what it will accept.
import { useEffect, useState } from 'react';
import { notSetUp } from '../../shared/supabase.js';
import { getTicketRating, rateTicket } from './api.js';

export const COMMENT_MAX = 500;
const LABELS = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Very good'];

// "★★★★☆", read out as "4 out of 5 stars".
export const Stars = ({ n }) => (
  <span className="rate-shown" role="img" aria-label={`${n} out of 5 stars`}>{'★'.repeat(n)}{'☆'.repeat(5 - n)}</span>
);

export default function TicketRating({ ticketNo, status }) {
  const resolved = status === 'Resolved';
  const [state, setState] = useState(null); // what ticket_rating says; null while loading or when there is nothing to show
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    setState(null); setStars(0); setComment(''); setErr('');
    if (!resolved) return undefined;
    getTicketRating(ticketNo).then((s) => { if (live) setState(s); }, (e) => {
      // Before the ratings migration has been run, the form simply stays hidden.
      if (notSetUp(e)) console.warn('Ticket ratings are not set up in the database yet.');
      else console.error(e);
    });
    return () => { live = false; };
  }, [ticketNo, resolved]);

  if (!resolved) {
    return <p className="mut rate-later">Once this complaint is resolved, you can rate how it was handled.</p>;
  }
  if (!state) return null;
  if (state.rated) {
    return (
      <div className="rate" role="status">
        <h3>Your rating</h3>
        <p><Stars n={state.stars} /> Thank you for telling us how this was handled.</p>
      </div>
    );
  }
  if (!state.allowed) {
    return state.sign_in
      ? <p className="note rate-later">To rate this older complaint, sign in and open it from My complaints.</p>
      : null;
  }

  const send = async (e) => {
    e.preventDefault();
    if (!stars) { setErr('Choose from 1 to 5 stars.'); return; }
    setSending(true); setErr('');
    try {
      await rateTicket(ticketNo, stars, comment);
      setState({ ...state, rated: true, stars });
    } catch (ex) {
      // Rated meanwhile (e.g. in another tab): show that rating instead of an error.
      if (ex?.hint === 'rating_exists') {
        try { setState(await getTicketRating(ticketNo)); return; } catch (again) { console.error(again); }
      }
      console.error(ex);
      // The database's own messages are written for residents (rate_ticket); anything else gets a general one.
      setErr(ex?.hint?.startsWith('rating_') ? ex.message : 'Could not send your rating. Please try again later.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="rate" onSubmit={send} noValidate>
      <h3>Rate how this was handled</h3>
      <fieldset className="rate-stars">
        <legend>How happy are you with how the team handled your complaint?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= stars ? 'on' : undefined} title={LABELS[n]}>
            <input type="radio" name={`stars-${ticketNo}`} value={n} checked={stars === n}
              onChange={() => { setStars(n); setErr(''); }} />
            <span aria-hidden="true">★</span><span className="vh">{n} {n === 1 ? 'star' : 'stars'}, {LABELS[n]}</span>
          </label>
        ))}
        {stars > 0 && <span className="mut rate-word" aria-hidden="true">{LABELS[stars]}</span>}
      </fieldset>
      <div>
        <label htmlFor={`rc-${ticketNo}`}>Comment (optional)</label>
        <textarea id={`rc-${ticketNo}`} className="in" rows={3} maxLength={COMMENT_MAX} value={comment}
          aria-describedby={`rch-${ticketNo}`} onChange={(e) => setComment(e.target.value)} />
        <p className="mut rate-count" id={`rch-${ticketNo}`}>{comment.length} / {COMMENT_MAX} · Only the project team can read it.</p>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send rating'}</button>
    </form>
  );
}
