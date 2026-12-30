// Reading ticket QR codes: finding the ticket number in a code's text, and decoding a picture or the live camera.
// Decoding happens in the browser (jsQR library), so no picture leaves the device. jsQR is loaded only when needed.

// LRT-2026-0003-K7F2QX, or LRT-2026-0001 for tickets from before the random part was added.
const TICKET_NO = /^LRT-\d{4}-\d{4,}(-[A-Z0-9]{6})?$/;

// The ticket number in a scanned code or typed text, or null. A ticket's QR code holds the address of its Feedback page
// (trackLink in TicketQr.jsx), e.g. https://site/#/track?ticket=LRT-2026-0003-K7F2QX. The address itself is never
// opened: only the number is used, and only when it looks like one of ours.
export function ticketNoFrom(text) {
  const s = String(text || '').trim();
  let no = s;
  if (/^https?:/i.test(s)) no = new URLSearchParams(s.slice(s.lastIndexOf('?') + 1)).get('ticket') || '';
  no = no.trim().toUpperCase();
  return TICKET_NO.test(no) ? no : null;
}

const loadJsQr = async () => (await import('jsqr')).default;
const LONGEST = 1000; // larger pictures are made smaller first: quicker, and still sharp enough for a QR code

// Draws a video frame or a picture on the canvas and returns the text of the QR code in it, or null.
function decode(jsQR, canvas, source, width, height) {
  if (!width || !height) return null;
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height)?.data || null;
}

// Reads the QR code in a picture file, e.g. a screenshot of the ticket. Null when there is none.
export async function readQrFile(file) {
  const jsQR = await loadJsQr();
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return decode(jsQR, document.createElement('canvas'), img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Shows the camera in `video` and calls onText with each code it reads, about 6 times a second, until the returned
// stop() is called (which also turns the camera off). Throws when there is no camera or it is not allowed.
export async function startCamera(video, onText) {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No camera support', 'NotFoundError');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
  let timer = 0, stopped = false;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };
  try {
    const jsQR = await loadJsQr();
    const canvas = document.createElement('canvas');
    video.srcObject = stream;
    await video.play();
    const look = () => {
      if (stopped) return;
      const text = decode(jsQR, canvas, video, video.videoWidth, video.videoHeight);
      if (text) onText(text);
      if (!stopped) timer = setTimeout(look, 160);
    };
    look();
  } catch (e) {
    stop();
    throw e;
  }
  return stop;
}

// Plain words for a camera that did not start.
export function cameraError(e) {
  if (e?.name === 'NotAllowedError') return 'The camera is blocked. Allow it in the browser’s site settings, or use a picture or the ticket number.';
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return 'No camera was found. Use a picture or the ticket number.';
  return 'The camera could not be started. Another app may be using it. Use a picture or the ticket number.';
}
