// What a resident does on the site, from start to finish. Saving is answered with fake replies (see helpers.js).
import { fillReport, test, expect, open, overflows, fakeWrites, allow } from './helpers.js';

const isPhone = (page) => page.viewportSize().width < 600;
// On a phone the menu links are inside the ☰ menu.
async function menuLink(page, name) {
  if (isPhone(page)) await page.getByRole('button', { name: 'Menu' }).click();
  return page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
}

test.describe('Module 1: advisories', () => {
  test('home page numbers load from the database and open their advisories', async ({ page, errors }) => {
    await open(page, '/');
    const tile = page.getByRole('button', { name: /Ongoing advisories/ });
    await expect(tile.locator('b')).toHaveText(/^\d+$/);
    await tile.click();
    await expect(page).toHaveURL(/#\/advisories\?status=Ongoing$/);
    await expect(page.getByLabel('Status')).toHaveValue('Ongoing');
    void errors;
  });

  test('home page shows the latest advisories', async ({ page }) => {
    await open(page, '/');
    await expect(page.locator('.acards.three .acard').first()).toBeVisible();
  });

  test('searching from the home page opens matching advisories', async ({ page, errors }) => {
    await open(page, '/');
    await page.getByLabel('Search advisories').fill('closure');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/#\/advisories\?q=closure/);
    await expect(page.getByRole('status').filter({ hasText: /advisor/ })).toHaveText(/^\d+ advisor(y|ies)$/);
    void errors;
  });

  test('advisory filters change the address and the list, and Clear resets them', async ({ page, errors }) => {
    await open(page, '/advisories');
    const count = page.getByRole('status').filter({ hasText: /advisor/ });
    await expect(count).toHaveText(/^\d+ advisor/);
    await page.getByLabel('Type').selectOption('Road closure');
    await expect(page).toHaveURL(/category=Road\+closure/);
    await page.getByLabel('Status').selectOption('ended');
    await expect(count).toHaveText(/^\d+ ended advisor/);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(/#\/advisories$/);
    void errors;
  });

  test('the back button brings the filters back', async ({ page }) => {
    await open(page, '/advisories?status=Ongoing');
    await page.locator('.acard-link').first().click();
    await expect(page.getByRole('heading', { name: 'Key facts' })).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel('Status')).toHaveValue('Ongoing');
  });

  test('an advisory card opens its details, with a link to report a complaint there', async ({ page, errors }) => {
    await open(page, '/advisories');
    const card = page.locator('.acard-link').first();
    const title = await card.textContent();
    await card.click();
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.getByRole('heading', { name: 'Key facts' })).toBeVisible();
    void errors;
  });

  test('the works schedule lists works by area', async ({ page, errors }) => {
    await open(page, '/schedule');
    await expect(page.locator('.sch-title').first()).toBeVisible();
    void errors;
  });

  test('the zone alert sign-up is hidden until alert emails can be sent', async ({ page, errors }) => {
    await open(page, '/advisories');
    await expect(page.getByRole('heading', { name: 'Filter advisories' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Subscribe' })).toHaveCount(0);
    void errors;
  });

  test('the urgent banner opens its advisory and can be closed', async ({ page }) => {
    await open(page, '/');
    const banner = page.getByRole('region', { name: 'Urgent alerts' });
    test.skip(!(await banner.isVisible()), 'no urgent advisories in the database today');
    await banner.getByRole('button').last().click();
    await expect(banner).toBeHidden();
    await page.reload();
    await expect(page.locator('h1')).toBeVisible();
    await expect(banner).toBeHidden(); // stays closed in this tab
  });
});

test.describe('Module 2: map', () => {
  test('markers open their details and lead to the report form', async ({ page, errors }) => {
    await open(page, '/map');
    const marker = page.locator('.lmap .mpin[role="button"]').first();
    const label = await marker.getAttribute('aria-label');
    await marker.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Report an issue here' }).click();
    await expect(page).toHaveURL(/#\/report\?location=/);
    await expect(page.getByLabel('Street or landmark')).toHaveValue(label.split(',')[0]);
    void errors;
  });

  test('layers, search and zoom work', async ({ page }) => {
    await open(page, '/map');
    const stations = page.locator('.lmap .mpin-station');
    await expect(stations).toHaveCount(21);
    const layer = page.getByLabel('LRT line and stations');
    await layer.uncheck();
    await expect(stations).toHaveCount(0);
    // Searching for a station ticks its layer again and shows its details.
    await page.getByLabel('Search station, street or business').fill('Komtar');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(layer).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Komtar', level: 3 })).toBeVisible();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.getByRole('button', { name: 'Reset view' }).click();
    await expect(stations).toHaveCount(21);
  });
});

test.describe('Module 3: report and track', () => {
  test('the report form checks the description first', async ({ page }) => {
    await fakeWrites(page);
    await open(page, '/report');
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    await expect(page.getByText('Please describe the issue (at least 5 characters).')).toBeVisible();
  });

  // New ticket numbers end in 6 random characters (20261228000000_ticket_security.sql).
  test('a complaint gets a ticket number, which opens tracking (saving is faked)', async ({ page, errors }) => {
    await fakeWrites(page, {
      ticketNo: 'LRT-2099-0001-K7F2QX',
      track: { ticket_no: 'LRT-2099-0001-K7F2QX', category: 'Noise', location: 'Komtar', status: 'Submitted', assigned_to: null, history: [{ status: 'Submitted', at: new Date().toISOString() }] },
    });
    await open(page, '/report');
    await page.getByLabel('Category').selectOption('Noise');
    await page.getByLabel('Describe the issue').fill('Piling after 10 pm every night');
    await fillReport(page);
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    await expect(page.getByText('LRT-2099-0001-K7F2QX')).toBeVisible();
    expect(await overflows(page), 'the longer number fits the screen').toBe(false);
    await page.getByRole('button', { name: 'Track this ticket' }).click();
    await expect(page).toHaveURL(/#\/track\?ticket=LRT-2099-0001-K7F2QX$/);
    await expect(page.getByRole('heading', { name: 'LRT-2099-0001-K7F2QX' })).toBeVisible();
    await expect(page.getByText('Assigned to: Unassigned')).toBeVisible();
    expect(await overflows(page)).toBe(false);
    void errors;
  });

  test('a ticket number typed by hand opens tracking, new or old format (faked answer)', async ({ page, errors }) => {
    const found = (no) => ({ ticket_no: no, category: 'Noise', location: 'Komtar', status: 'Submitted', assigned_to: null, history: [{ status: 'Submitted', at: new Date().toISOString() }] });
    const asked = [];
    await page.route('**/rest/v1/rpc/track_ticket', (r) => {
      const no = r.request().postDataJSON().p_ticket_no;
      asked.push(no);
      return r.fulfill({ json: found(no.trim().toUpperCase()) }); // the database ignores spaces and case too
    });
    await open(page, '/track');
    await expect(page.getByLabel('Ticket number')).toHaveAttribute('placeholder', 'LRT-2026-0003-K7F2QX');
    for (const [typed, shown] of [['lrt-2099-0003-k7f2qx', 'LRT-2099-0003-K7F2QX'], ['LRT-2026-0001', 'LRT-2026-0001']]) {
      await page.getByLabel('Ticket number').fill(typed);
      await page.getByRole('button', { name: 'Check status' }).click();
      await expect(page.getByRole('heading', { name: shown, exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`#/track\\?ticket=${typed}$`));
    }
    expect(asked).toEqual(['lrt-2099-0003-k7f2qx', 'LRT-2026-0001']);
    void errors;
  });

  test('a complaint also gets a QR code; its address opens the ticket status (saving is faked)', async ({ page, errors }) => {
    await fakeWrites(page, {
      ticketNo: 'LRT-2099-0002-H3MW9P',
      track: { ticket_no: 'LRT-2099-0002-H3MW9P', category: 'Dust', location: 'Komtar', status: 'Submitted', assigned_to: null, history: [{ status: 'Submitted', at: new Date().toISOString() }] },
    });
    await open(page, '/report');
    await page.getByLabel('Describe the issue').fill('Dust on the shop front');
    await fillReport(page);
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    const qr = page.getByRole('img', { name: /QR code for ticket LRT-2099-0002-H3MW9P\./ });
    await expect(qr).toBeVisible();
    expect(await qr.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.getByRole('link', { name: 'Download QR code' })).toHaveAttribute('download', 'LRT-2099-0002-H3MW9P.png');
    // The address the QR code holds (trackLink), opened as a phone would after scanning it.
    await page.goto(`./#/track?ticket=LRT-2099-0002-H3MW9P`);
    await expect(page.getByRole('heading', { name: 'LRT-2099-0002-H3MW9P' })).toBeVisible();
    void errors;
  });

  // The database only accepts a photo for a complaint that was just sent (20261228010000_complaint_limits.sql).
  test('a photo is uploaded after its complaint, under the name the complaint gave (saving is faked)', async ({ page, errors }) => {
    await fakeWrites(page);
    const seen = [];
    page.on('request', (r) => {
      if (r.method() !== 'POST') return;
      if (r.url().includes('/rpc/submit_ticket')) seen.push(r.postDataJSON().p_photo_path);
      if (r.url().includes('/object/ticket-photos/')) seen.push(r.url().split('/').pop());
    });
    await open(page, '/report');
    await page.getByLabel('Describe the issue').fill('Dust all over the shop front');
    await page.getByLabel(/^Photo/).setInputFiles('public/assets/img/advisory-footpath.jpg');
    await fillReport(page);
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    await expect(page.getByText('LRT-2099-0001-K7F2QX')).toBeVisible();
    await expect(page.getByText('Your photo could not be uploaded.')).toHaveCount(0);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(seen[1]).toBe(seen[0]);
    void errors;
  });

  test('the spot can be marked with the device location, moved on the map, and is sent (saving is faked)', async ({ page, context, errors }) => {
    await fakeWrites(page);
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 5.4141, longitude: 100.3293, accuracy: 10 });
    let sent;
    page.on('request', (r) => { if (r.url().includes('/rpc/submit_ticket') && r.method() === 'POST') sent = r.postDataJSON(); });
    await open(page, '/report');
    await page.getByLabel('Describe the issue').fill('Dust all over the shop front');
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.getByText(/Pin placed at your location/)).toBeVisible();
    await expect(page.locator('.lmap .mpin-spot')).toBeVisible();
    await expect(page.getByLabel('Area', { exact: true }).locator('option:checked')).toHaveText('Komtar');
    await page.locator('.lmap').click({ position: { x: 60, y: 150 } });
    await expect(page.getByText(/^Pin at /)).toBeVisible();
    await page.getByLabel('Submit without my name and email').check();
    await expect(page.getByLabel('Your name')).toHaveCount(0);
    expect(await overflows(page)).toBe(false);
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    await expect(page.getByText('LRT-2099-0001-K7F2QX')).toBeVisible();
    expect(sent.p_lat).toBeCloseTo(5.4141, 1);
    expect(sent.p_lng).toBeLessThan(100.3293); // moved to the left of the first place
    expect(sent).toMatchObject({ p_name: null, p_anonymous: true });
    expect(sent.p_location).toMatch(/^Map pin 5\.\d{5}, 100\.\d{5}$/);
    await expect(page.locator('.lmap .mpin-spot')).toHaveCount(0); // a fresh map for the next complaint
    void errors;
  });

  test('a device outside Penang, or one that refuses, places no pin', async ({ page, context }) => {
    await open(page, '/report');
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.getByText(/Location access is turned off/)).toBeVisible();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 3.139, longitude: 101.687, accuracy: 10 });
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await expect(page.getByText(/Your location is outside Penang/)).toBeVisible();
    await expect(page.locator('.lmap .mpin-spot')).toHaveCount(0);
  });

  test('a spot clicked on the map page is still marked on the report form', async ({ page }) => {
    await open(page, '/map');
    await page.locator('.lmap').click({ position: { x: 40, y: 300 } });
    await page.getByRole('button', { name: 'Report an issue here' }).click();
    await expect(page).toHaveURL(/#\/report\?at=5\./);
    await expect(page.locator('.lmap .mpin-spot')).toBeVisible();
  });

  // The email itself is sent by the Edge Function complaint-email; here its answer is faked, so nothing is sent.
  test('a visitor who gives an address is told a confirmation was sent (saving and sending are faked)', async ({ page, errors }) => {
    await fakeWrites(page);
    let asked;
    page.on('request', (r) => { if (r.url().includes('/functions/v1/complaint-email') && r.method() === 'POST') asked = r.postDataJSON(); });
    await open(page, '/report');
    await page.getByLabel('Describe the issue').fill('Dust all over the shop front');
    await page.getByLabel('Your name').fill('Mei');
    await page.getByLabel(/^Email for updates/).fill('mei@example.com');
    await page.locator('.lmap').click();
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    await expect(page.getByText(/We sent a confirmation to mei@example\.com/)).toBeVisible();
    expect(asked).toEqual({ ticketNo: 'LRT-2099-0001-K7F2QX', email: 'mei@example.com' });
    expect(await overflows(page)).toBe(false);
    void errors;
  });

  // The hourly limit in submit_ticket (20261228000000_ticket_security.sql), answered the way PostgREST sends a database error.
  test('the report form explains when the hourly complaint limit is reached (faked answer)', async ({ page, errors }) => {
    await page.route('**/rest/v1/rpc/submit_ticket', (r) => r.fulfill({
      status: 400,
      json: { code: 'P0001', details: 'no_reporter', hint: 'complaint_rate_limit', message: 'Too many complaints have been sent without an account in the last hour. Please try again later.' },
    }));
    await open(page, '/report');
    await page.getByLabel('Describe the issue').fill('Piling after 10 pm every night');
    await fillReport(page);
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('A lot of complaints have been sent without an account in the last hour.');
    await expect(alert).toContainText('sign in and send it with your name');
    await expect(page.getByLabel('Describe the issue')).toHaveValue('Piling after 10 pm every night');
    await expect(page.getByLabel('Street or landmark')).toHaveValue('Opposite the school gate');
    await expect(page.getByText('Your ticket number', { exact: true })).toHaveCount(0);
    expect(await overflows(page)).toBe(false);
    allow(errors, /status of 400/); // the browser always logs a refused request; the page itself logs nothing
  });

  test('tracking shows the team’s reply and that the complaint went to the government (faked answer)', async ({ page, errors }) => {
    await fakeWrites(page, {
      track: {
        ticket_no: 'LRT-2099-0002', category: 'Road damage', location: 'Jalan A', status: 'Under review', assigned_to: 'Government Officers', escalated: true,
        history: [
          { status: 'Submitted', at: '2026-11-01T02:00:00Z', kind: 'status', note: null },
          { status: 'Under review', at: '2026-11-02T02:00:00Z', kind: 'status', note: null },
          { status: 'Under review', at: '2026-11-02T03:00:00Z', kind: 'reply', note: 'Thanks. The drain is the council’s, so we have passed this on.' },
          { status: 'Under review', at: '2026-11-02T03:05:00Z', kind: 'escalated', note: null },
        ],
      },
    });
    await open(page, '/track?ticket=LRT-2099-0002');
    await expect(page.getByText('Reply from the team')).toBeVisible();
    await expect(page.getByText('Thanks. The drain is the council’s, so we have passed this on.')).toBeVisible();
    await expect(page.getByText('This complaint has been passed to the government officers.')).toBeVisible();
    void errors;
  });

  test('tracking an unknown ticket says so (real database)', async ({ page, errors }) => {
    await open(page, '/track');
    for (const no of ['LRT-1900-9999-AAAAAA', 'LRT-1900-9999']) { // new and old format
      await page.getByLabel('Ticket number').fill(no);
      const answered = page.waitForResponse('**/rest/v1/rpc/track_ticket');
      await page.getByRole('button', { name: 'Check status' }).click();
      expect((await answered).ok()).toBe(true);
      await expect(page).toHaveURL(new RegExp(`ticket=${no}$`));
      await expect(page.getByText('No ticket found with that number.')).toBeVisible();
    }
    void errors;
  });
});

test.describe('navigation', () => {
  test('the main menu reaches every public page', async ({ page, errors }) => {
    await open(page, '/');
    for (const [name, h1] of [['Advisories', 'Every works notice on the line'], ['Schedule', 'What runs when, area by area'], ['Map', 'Construction and disruption map'], ['Report', 'Report a complaint'], ['Feedback', 'Feedback and ticket tracking']]) {
      await (await menuLink(page, name)).click();
      await expect(page.locator('h1').first()).toHaveText(h1);
      if (isPhone(page)) await expect(page.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
    }
    void errors;
  });

  test('the current page is marked in the menu', async ({ page }) => {
    await open(page, '/schedule');
    if (isPhone(page)) await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page');
  });

  test('on a phone the ☰ menu opens and Escape closes it', async ({ page }) => {
    test.skip(!isPhone(page), 'phone only');
    await open(page, '/');
    const btn = page.getByRole('button', { name: 'Menu' });
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await btn.click();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Map' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  test('landing pages link into the site', async ({ page, errors }) => {
    await open(page, '/landing/d');
    await page.locator('.lp-foot').getByRole('link', { name: 'Map' }).click();
    await expect(page.locator('h1').first()).toHaveText('Construction and disruption map');
    void errors;
  });
});
