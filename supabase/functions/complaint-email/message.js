// The confirmation email for a new complaint. Kept apart from index.ts so the unit tests can check it.
// It holds only what the site itself knows (ticket number, category, date). Anything the visitor typed (description,
// location, name) is left out on purpose: the email goes to an address nobody has checked, so a stranger could
// otherwise use the form to send their own words, or a link, to someone else from the project's mailbox.

// Always the live site, never an address sent by the browser, so the link cannot be pointed at another website.
export const SITE = 'https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/';

export const trackLink = (ticketNo) => `${SITE}#/track?ticket=${encodeURIComponent(ticketNo)}`;

// One plain address: no spaces, commas or brackets, so it can never become two addresses or an extra header.
export const isEmail = (s) => typeof s === 'string' && s.length <= 254
  && /^[^\s@,;:<>()[\]"\\]+@[^\s@,;:<>()[\]"\\]+\.[^\s@,;:<>()[\]"\\]+$/.test(s);

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function complaintEmail({ ticketNo, category, createdAt }) {
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })
    .format(new Date(createdAt));
  const link = trackLink(ticketNo);
  const ignore = 'If you did not send a complaint, someone may have typed your address by mistake. You can ignore this email.';
  return {
    subject: `We received your complaint: ${ticketNo}`,
    text: [
      'Thank you. The MutiaraInfo team has received your complaint.', '',
      `Ticket number: ${ticketNo}`, `Category: ${category}`, `Received: ${date} (Malaysia time)`, '',
      'See its status and the team\'s replies:', link, '',
      'Anyone with the ticket number can see the status, so share it only with people you trust.', '',
      ignore, 'This mailbox is not read, so please do not reply.',
    ].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d2733;max-width:520px">
<p>Thank you. The MutiaraInfo team has received your complaint.</p>
<p style="margin:0">Your ticket number</p>
<p style="margin:0 0 12px;font-size:22px;font-weight:bold">${escape(ticketNo)}</p>
<p>Category: ${escape(category)}<br>Received: ${escape(date)} (Malaysia time)</p>
<p><a href="${escape(link)}">See its status and the team's replies</a></p>
<p>Anyone with the ticket number can see the status, so share it only with people you trust.</p>
<p style="font-size:13px;color:#5b6673">${ignore} This mailbox is not read, so please do not reply.</p>
</div>`,
  };
}
