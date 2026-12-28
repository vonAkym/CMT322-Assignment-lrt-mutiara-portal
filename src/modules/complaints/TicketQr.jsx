// A QR code for one ticket. Scanning it opens the Feedback page with that ticket already looked up, so the resident
// can follow their complaint from their phone without typing the number.
// The code is drawn in the browser (qrcode library): the ticket number is never sent to an outside QR service.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { trackUrl } from './TrackPage.jsx';

// The full address of the tracking page for a ticket, e.g. https://site/repo/#/track?ticket=LRT-2026-0003-K7F2QX.
// The site uses addresses after a # (HashRouter), so the page part goes after the current page's address.
export const trackLink = (ticketNo) =>
  `${window.location.origin}${window.location.pathname}#${trackUrl(ticketNo)}`;

export default function TicketQr({ ticketNo }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const link = trackLink(ticketNo);

  useEffect(() => {
    let live = true;
    setSrc(''); setFailed(false);
    // Black on white with a quiet border, so phone cameras read it in light and dark mode alike.
    QRCode.toDataURL(link, { width: 480, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then((url) => { if (live) setSrc(url); })
      .catch((e) => { console.error(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [link]);

  // Without a QR code the ticket number and the Track button still work, so only say so briefly.
  if (failed) return <p className="mut small">The QR code could not be made. Use the ticket number instead.</p>;

  return (
    <figure className="tqr">
      {src
        ? <img src={src} width={200} height={200} alt={`QR code for ticket ${ticketNo}. Scan it to see the status of your complaint.`} />
        : <span className="tqr-wait" role="status">Making your QR code…</span>}
      <figcaption>
        Scan with your phone camera to check the status at any time.
        {src && <><br /><a href={src} download={`${ticketNo}.png`}>Download QR code</a></>}
      </figcaption>
    </figure>
  );
}
