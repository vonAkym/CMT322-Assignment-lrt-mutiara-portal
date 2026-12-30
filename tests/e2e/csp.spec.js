// The Content-Security-Policy of the built site (csp.js, added by vite.config.js at build time).
// Each page is opened while the browser reports anything the policy blocks, and the test fails if there is any.
// Saving, sign-in, the place search and the photos are faked (helpers.js), but the map tiles come from OpenStreetMap.
import { fillReport, test, expect, open, fakeWrites, fakeSignIn, fakeTickets, fakeAdvisories, signInAsStaff } from './helpers.js';

// A 1 x 1 PNG, used for every faked photo.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const png = (r) => r.fulfill({ contentType: 'image/png', body: PNG });

// Collects every blocked load or script ('securitypolicyviolation' events) on the page, also across reloads.
let blocked;
test.beforeEach(async ({ page }) => {
  blocked = [];
  await page.exposeFunction('reportBlocked', (v) => blocked.push(v));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) =>
    window.reportBlocked(`${e.violatedDirective} blocked ${e.blockedURI || 'inline'} (${e.sourceFile || 'page'}:${e.lineNumber})`)));
});
test.afterEach(() => expect(blocked, 'loads blocked by the Content-Security-Policy').toEqual([]));

// True once an <img> has really been drawn (not blocked, not broken).
const drawn = (img) => img.evaluate((el) => el.complete && el.naturalWidth > 0);

test('the built page starts with the policy, and it allows no inline or eval scripts', async ({ page, request }) => {
  const html = await (await request.get('./')).text();
  const head = html.slice(html.indexOf('<head>') + 6).trim();
  expect(head).toMatch(/^<meta charset="utf-8">\s*<meta http-equiv="Content-Security-Policy"/);
  const policy = head.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const scriptSrc = policy.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));
  expect(scriptSrc).toBe("script-src 'self'");
  expect(policy).not.toMatch(/unsafe-inline|unsafe-eval/);
  expect(head.indexOf('Content-Security-Policy')).toBeLessThan(head.search(/<link|<script/));
  // Every script is a file of the site's own; none is written into the page.
  expect(html).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/);
  // The browser has read it too.
  await open(page, '/');
  expect(await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content)).toBe(policy);
});

for (const path of ['/', '/advisories', '/schedule', '/track', '/login', '/signup', '/landing', '/landing/a', '/landing/b', '/landing/c', '/landing/d']) {
  test(`${path} loads nothing the policy blocks`, async ({ page, errors }) => {
    await open(page, path);
    await page.waitForLoadState('networkidle');
    void errors;
  });
}

test('the Google font loads', async ({ page, errors }) => {
  await open(page, '/');
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Outfit'); })).toBe(true);
  void errors;
});

test('an advisory shows its photos, from the site and from Supabase storage', async ({ page, errors }) => {
  const ad = {
    id: 9101, title: 'Piling at Komtar', body: 'Piling works.', category: 'Road closure', status: 'Ongoing', severity: 'Medium',
    state: 'Published', location: 'Jalan Penang', lat: 5.4143, lng: 100.3297, starts_on: '2026-11-01', ends_on: '2099-12-31',
    work_hours: null, detour: null, affected_businesses: null, photo_paths: ['assets/img/advisory-piling.jpg', 'csp-test.png'],
    zone_id: null, zones: null, created_by: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
  };
  await fakeAdvisories(page, [ad], ad);
  await page.route('**/storage/v1/object/public/update-photos/**', png);
  await open(page, `/advisories/${ad.id}`);
  for (const src of ['assets/img/advisory-piling.jpg', '.supabase.co/storage/v1/object/public/update-photos/csp-test.png']) {
    const photo = page.locator(`main img[src*="${src}"]`).first();
    await expect(photo).toBeVisible();
    await expect.poll(() => drawn(photo)).toBe(true);
  }
  void errors;
});

test('the map draws OpenStreetMap tiles and finds places with Nominatim', async ({ page, errors }) => {
  // The search answer is faked, so the test does not depend on OpenStreetMap's search being up.
  await page.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({
    json: [{ name: 'Test Place', display_name: 'Test Place, George Town, Penang', lat: '5.4141', lon: '100.3288' }],
  }));
  const tile = page.waitForResponse((r) => r.url().startsWith('https://tile.openstreetmap.org/') && r.ok());
  await open(page, '/map');
  await tile;
  await expect(page.locator('.lmap img.leaflet-tile-loaded').first()).toBeVisible();
  await expect(page.locator('.lmap .mpin-station')).toHaveCount(21);
  await page.getByLabel('Search station, street or business').fill('Somewhere not on our map');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('heading', { name: 'Test Place', level: 3 })).toBeVisible();
  await expect(page.locator('.lmap .mpin-spot')).toBeVisible();
  void errors;
});

test('a new complaint shows its QR code (saving is faked)', async ({ page, errors }) => {
  await fakeWrites(page, { ticketNo: 'LRT-2099-0003-K7F2QX' });
  await open(page, '/report');
  await page.getByLabel('Describe the issue').fill('Dust on the shop front');
  await fillReport(page);
  await page.getByRole('button', { name: 'Submit complaint' }).click();
  const qr = page.getByRole('img', { name: /QR code for ticket LRT-2099-0003-K7F2QX/ });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute('src')).toMatch(/^data:image\/png/);
  await expect.poll(() => drawn(qr)).toBe(true);
  void errors;
});

test.describe('staff pages', () => {
  const TICKET = {
    id: 1, ticket_no: 'LRT-2026-0001', category: 'Noise', description: 'Piling after 10 pm', location: 'Komtar', photo_path: 'csp-test.jpg',
    reporter_name: 'Ali', is_anonymous: false, status: 'Submitted', priority: 'Medium', assigned_to: null, escalated_at: null,
    zone_id: null, created_at: '2026-11-01T02:00:00Z',
  };

  test.beforeEach(async ({ page }) => {
    await fakeSignIn(page, 'admin');
    await fakeTickets(page, [TICKET]);
    await signInAsStaff(page);
  });

  test('the dashboard, a ticket with its photo, Manage advisories and the map editor', async ({ page, errors }) => {
    // Ticket photos are private: the page asks Supabase for a signed link, then shows the photo from Supabase.
    await page.route('**/storage/v1/object/sign/ticket-photos/**', (r) => (r.request().method() === 'POST'
      ? r.fulfill({ json: { signedURL: '/object/sign/ticket-photos/csp-test.jpg?token=fake' } })
      : png(r)));
    await expect(page.locator('h1')).toHaveText('Operational dashboard');
    await page.getByRole('link', { name: 'LRT-2026-0001' }).click();
    const photo = page.getByRole('img', { name: 'Photo sent with LRT-2026-0001' });
    await expect(photo).toBeVisible();
    expect(await photo.getAttribute('src')).toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\//);
    await expect.poll(() => drawn(photo)).toBe(true);
    await open(page, '/manage');
    await page.waitForLoadState('networkidle');
    await open(page, '/map/edit');
    await expect(page.locator('.lmap img.leaflet-tile-loaded').first()).toBeVisible();
    void errors;
  });

  test('the advisory form previews a chosen photo', async ({ page, errors }) => {
    await fakeAdvisories(page, []);
    await open(page, '/manage/new');
    await page.getByLabel(/^Site photos/).setInputFiles({ name: 'site.png', mimeType: 'image/png', buffer: PNG });
    const preview = page.getByRole('img', { name: 'Photo 1' });
    await expect(preview).toBeVisible();
    expect(await preview.getAttribute('src')).toMatch(/^blob:/);
    await expect.poll(() => drawn(preview)).toBe(true);
    void errors;
  });
});
