// Rating after a ticket is resolved, in a real browser: a resident rates on the tracking page, and staff see the
// ratings on the dashboard and in the CSV report. Every rating request gets a fake reply, so nothing real is changed.
import { readFile } from 'node:fs/promises';
import { test, expect, open, overflows, fakeSignIn, fakeTickets } from './helpers.js';

const NO = 'LRT-2099-0007-K7F2QX';
const resolved = { ticket_no: NO, category: 'Noise', location: 'Komtar', status: 'Resolved', assigned_to: 'Ravi',
  history: [{ status: 'Submitted', at: '2026-12-01T02:00:00Z' }, { status: 'Resolved', at: '2026-12-03T02:00:00Z' }] };

test('a resident rates a resolved ticket once, and the rating stays shown', async ({ page, errors }) => {
  let sent = null;
  await page.route('**/rest/v1/rpc/track_ticket', (r) => r.fulfill({ json: resolved }));
  await page.route('**/rest/v1/rpc/ticket_rating', (r) => r.fulfill({
    json: sent ? { rated: true, stars: sent.p_stars, allowed: true, sign_in: false } : { rated: false, stars: null, allowed: true, sign_in: false },
  }));
  await page.route('**/rest/v1/rpc/rate_ticket', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { stars: sent.p_stars } }); });

  await open(page, `/track?ticket=${NO}`);
  await expect(page.getByRole('heading', { name: NO, exact: true })).toBeVisible();
  await page.locator('.rate-stars label').nth(3).click(); // the fourth star: the radio button itself is hidden
  await expect(page.getByRole('radio', { name: /4 stars/ })).toBeChecked();
  await page.getByLabel('Comment (optional)').fill('Fixed within two days');
  expect(await overflows(page)).toBe(false);
  await page.getByRole('button', { name: 'Send rating' }).click();

  await expect(page.getByRole('img', { name: '4 out of 5 stars' })).toBeVisible();
  expect(sent).toEqual({ p_ticket_no: NO, p_stars: 4, p_comment: 'Fixed within two days' });
  await page.reload();
  await expect(page.getByRole('img', { name: '4 out of 5 stars' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send rating' })).toHaveCount(0);
  void errors;
});

test('a ticket that is not resolved yet says it can be rated later', async ({ page, errors }) => {
  let asked = false;
  await page.route('**/rest/v1/rpc/track_ticket', (r) => r.fulfill({ json: { ...resolved, status: 'In progress', history: resolved.history.slice(0, 1) } }));
  await page.route('**/rest/v1/rpc/ticket_rating', (r) => { asked = true; return r.fulfill({ json: {} }); });
  await open(page, `/track?ticket=${NO}`);
  await expect(page.getByText(/Once this complaint is resolved, you can rate/)).toBeVisible();
  expect(asked).toBe(false);
  void errors;
});

test('staff see the ratings on the dashboard and in the CSV report', async ({ page, errors }) => {
  await fakeSignIn(page, 'admin');
  await fakeTickets(page, [{ id: 7, ticket_no: NO, category: 'Noise', description: 'Piling at night', location: 'Komtar', photo_path: null,
    reporter_name: null, is_anonymous: true, status: 'Resolved', priority: 'Medium', assigned_to: 'Ravi', escalated_at: null, zone_id: null, created_at: '2026-12-01T02:00:00Z' }]);
  await page.route('**/rest/v1/rpc/rating_summary', (r) => r.fulfill({ json: { count: 1, average: 4, stars: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 } } }));
  await page.route('**/rest/v1/ticket_ratings*', (r) => r.fulfill({ json: [{ ticket_id: 7, stars: 4, comment: 'Fixed within two days' }] }));
  await page.goto('./#/login');
  const form = page.locator('main form');
  await form.getByLabel('Email').fill('staff@example.com');
  await form.getByLabel('Password').fill('correct-password');
  await form.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('heading', { name: 'Resident ratings' })).toBeVisible();
  await expect(page.getByText(/out of 5, from 1 rating/)).toBeVisible();
  expect(await overflows(page)).toBe(false);

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download report (CSV)' }).click(),
  ]);
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain('Average rating (out of 5),4');
  expect(text).toMatch(new RegExp(`${NO},.*,4,Fixed within two days(\\r?\\n|$)`));
  void errors;
});
