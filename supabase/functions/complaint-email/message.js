// The two emails about a complaint: the confirmation, and one for each status change. Kept apart from index.ts so the unit tests can check it.
// They hold only what the site itself knows (ticket number, category, status, date). Anything the visitor typed (description,
// location, name) is left out on purpose: the email goes to an address nobody has checked, so a stranger could
// otherwise use the form to send their own words, or a link, to someone else from the project's mailbox.

// Always the live site, never an address sent by the browser, so the link cannot be pointed at another website.
export const SITE = 'https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/';

export const trackLink = (ticketNo) => `${SITE}#/track?ticket=${encodeURIComponent(ticketNo)}`;

// One plain address: no spaces, commas or brackets, so it can never become two addresses or an extra header.
export const isEmail = (s) => typeof s === 'string' && s.length <= 254
  && /^[^\s@,;:<>()[\]"\\]+@[^\s@,;:<>()[\]"\\]+\.[^\s@,;:<>()[\]"\\]+$/.test(s);

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const when = (time) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })
  .format(new Date(time)) + ' (Malaysia time)';

// Both emails look the same: a first line, one large line, a few facts, the tracking link and the small print.
function layout({ subject, intro, label, big, facts, ticketNo, note }) {
  const link = trackLink(ticketNo);
  const small = 'If you did not send a complaint, someone may have typed your address by mistake. You can ignore this email. '
    + 'This mailbox is not read, so please do not reply.';
  return {
    subject,
    text: [intro, '', `${label}: ${big}`, ...facts, '', 'See its status and the team\'s replies:', link, '', note, '', small].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d2733;max-width:520px">
<p>${escape(intro)}</p>
<p style="margin:0">${escape(label)}</p>
<p style="margin:0 0 12px;font-size:22px;font-weight:bold">${escape(big)}</p>
<p>${facts.map(escape).join('<br>')}</p>
<p><a href="${escape(link)}">See its status and the team's replies</a></p>
<p>${escape(note)}</p>
<p style="font-size:13px;color:#5b6673">${escape(small)}</p>
</div>`,
  };
}

export const complaintEmail = ({ ticketNo, category, createdAt }) => layout({
  subject: `We received your complaint: ${ticketNo}`,
  intro: 'Thank you. The MutiaraInfo team has received your complaint. We will email you when its status changes.',
  label: 'Ticket number', big: ticketNo, facts: [`Category: ${category}`, `Received: ${when(createdAt)}`], ticketNo,
  note: 'If this email was in your spam folder, please mark it as "Not spam" so the next ones reach your inbox. '
    + 'Anyone with the ticket number can see the status, so share it only with people you trust.',
});

export const statusEmail = ({ ticketNo, category, status, changedAt }) => layout({
  subject: `Your complaint is now ${status}: ${ticketNo}`,
  intro: 'The MutiaraInfo team has updated your complaint.',
  label: 'New status', big: status, facts: [`Ticket number: ${ticketNo}`, `Category: ${category}`, `Changed: ${when(changedAt)}`], ticketNo,
  note: status === 'Resolved'
    ? 'If the problem is still there, please send a new complaint on the site.'
    : 'We will email you again when the status next changes.',
});
