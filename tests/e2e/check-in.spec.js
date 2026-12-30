// Visit check-in in a real browser: the QR code a resident gets is read back from a picture and from a camera.
// The staff account, the tickets and the camera are pretend (helpers.js, fakeCamera), so nothing real is changed.
import QRCode from 'qrcode';
import { test, expect, open, fakeSignIn, fakeTickets, signInAsStaff, overflows } from './helpers.js';

const NO = 'LRT-2026-0003-K7F2QX';
const LINK = `https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/#/track?ticket=${NO}`;
const TICKETS = [
  { id: 3, ticket_no: NO, category: 'Blocked access', description: 'Shop entrance blocked by barriers', location: 'Lebuh Chulia', photo_path: null, reporter_name: 'Mei Ling', is_anonymous: false, status: 'Under review', priority: 'Low', assigned_to: 'Construction Team', created_at: '2026-11-02T02:00:00Z' },
];

// Replaces the camera with a moving picture of a QR code holding `text`, or with a refusal when text is null.
const fakeCamera = async (page, text) => page.addInitScript((src) => {
  navigator.mediaDevices.getUserMedia = async () => {
    if (!src) throw new DOMException('Permission denied', 'NotAllowedError');
    const img = new Image(); img.src = src; await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const draw = () => { const c = canvas.getContext('2d'); c.fillStyle = '#888'; c.fillRect(0, 0, 640, 480); c.drawImage(img, 170, 90, 300, 300); };
    draw(); setInterval(draw, 50);
    const stream = canvas.captureStream(20);
    window.cameraTrack = stream.getTracks()[0];
    return stream;
  };
}, text && await QRCode.toDataURL(text, { width: 480, margin: 2 }));

let saved;
const start = async (page, role = 'construction') => {
  await fakeSignIn(page, role, 'Ravi');
  saved = await fakeTickets(page, TICKETS);
  await signInAsStaff(page);
  await open(page, '/admin/check-in');
};

test('the camera reads the code, then turns off, and the visit is saved and shown everywhere', async ({ page, errors }) => {
  await fakeCamera(page, LINK);
  await start(page);
  await page.getByRole('button', { name: 'Scan with the camera' }).click();
  await expect(page.getByRole('heading', { name: NO })).toBeVisible();
  await expect(page.getByText('Mei Ling')).toBeVisible();
  expect(await page.evaluate(() => window.cameraTrack.readyState)).toBe('ended');
  await expect(page.getByRole('button', { name: 'Check in this visit' })).toBeInViewport(); // also on a phone
  await page.getByRole('button', { name: 'Check in this visit' }).click();
  await expect(page.getByText('Visit recorded')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Checked in today: 1' })).toBeVisible();
  expect(saved.events.at(-1)).toMatchObject({ ticket_id: 3, kind: 'visit' });
  expect(await overflows(page)).toBe(false);

  // The same code again: no second visit.
  await page.getByRole('button', { name: 'Scan with the camera' }).click();
  await expect(page.getByText('Already checked in today')).toBeVisible();
  await page.getByRole('link', { name: 'Open the full ticket' }).click();
  await expect(page.locator('.thist li.k-visit')).toContainText('Visit checked in');
  void errors;
});

test('a picture of the code works too, and a picture without one says so', async ({ page, errors }) => {
  await start(page);
  const input = page.getByLabel('Or choose a picture of the QR code');
  await input.setInputFiles('public/assets/img/advisory-piling.jpg');
  await expect(page.getByText('No QR code was found in that picture.')).toBeVisible();
  await input.setInputFiles({ name: 'ticket.png', mimeType: 'image/png', buffer: await QRCode.toBuffer(LINK, { width: 480 }) });
  await expect(page.getByRole('heading', { name: NO })).toBeVisible();
  void errors;
});

test('a blocked camera is explained, and the ticket number still works', async ({ page, errors }) => {
  await fakeCamera(page, null);
  await start(page);
  await page.getByRole('button', { name: 'Scan with the camera' }).click();
  await expect(page.getByRole('alert')).toContainText('The camera is blocked');
  await page.getByLabel('Ticket number').fill(NO.toLowerCase());
  await page.getByRole('button', { name: 'Find ticket' }).click();
  await expect(page.getByRole('heading', { name: NO })).toBeVisible();
  void errors;
});

test('visitors are sent to the sign-in page', async ({ page }) => {
  await page.goto('./#/admin/check-in');
  await expect(page.locator('h1')).toHaveText('Sign in');
});
