// My complaints: a signed-in resident's own complaints. Sign-in, the tickets and the history are faked (helpers.js).
import { test, expect, allow, open, fakeSignIn, fakeTickets, fakeWrites } from './helpers.js';

const header = (page) => page.locator('header.top');
const isPhone = (page) => page.viewportSize().width < 600;

const TICKETS = [
  { id: 1, ticket_no: 'LRT-2099-0011', category: 'Dust', description: 'Dust on the shop front every morning', location: 'Jalan Sample',
    status: 'In progress', assigned_to: 'Construction Team', created_at: '2026-12-20T02:00:00Z', escalated_at: null,
    photo_path: null, reporter_name: 'Mei Ling', is_anonymous: false, zones: { name: 'George Town' } },
  { id: 2, ticket_no: 'LRT-2099-0010', category: 'Noise', description: 'Piling after 10 pm', location: null,
    status: 'Resolved', assigned_to: null, created_at: '2026-12-10T02:00:00Z', escalated_at: null,
    photo_path: null, reporter_name: 'Mei Ling', is_anonymous: false, zones: null },
];

async function signInAsResident(page) {
  await fakeSignIn(page, 'resident', 'Mei Ling');
  await fakeTickets(page, TICKETS);
  await fakeWrites(page, {
    track: { ticket_no: 'LRT-2099-0011', status: 'In progress', escalated: false, history: [
      { status: 'Submitted', at: '2026-12-20T02:00:00Z', kind: 'status' },
      { status: 'In progress', at: '2026-12-21T02:00:00Z', kind: 'status' },
      { status: 'In progress', at: '2026-12-22T02:00:00Z', kind: 'reply', note: 'Water spraying starts Monday.' },
    ] },
  });
  await open(page, '/login');
  const form = page.locator('main form');
  await form.getByLabel('Email').fill('staff@example.com');
  await form.getByLabel('Password').fill('correct-password');
  await form.getByRole('button', { name: 'Sign in' }).click();
}

test('a resident lands on My complaints, opens one and sees its details and status', async ({ page, errors }) => {
  await signInAsResident(page);
  await expect(page).toHaveURL(/#\/my-complaints$/);
  await expect(page.locator('h1')).toHaveText('My complaints');
  const cards = page.locator('.mycard');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('LRT-2099-0011');
  await expect(cards.first()).toContainText('In progress');
  await expect(page.getByText('2 complaints · 1 still open')).toBeVisible();

  await cards.first().click();
  await expect(page).toHaveURL(/#\/my-complaints\/LRT-2099-0011$/);
  await expect(page.locator('h1')).toHaveText('LRT-2099-0011');
  await expect(page.getByText('Dust on the shop front every morning')).toBeVisible();
  await expect(page.getByText('Water spraying starts Monday.')).toBeVisible();
  await page.getByRole('link', { name: /All my complaints/ }).click();
  await expect(page.locator('h1')).toHaveText('My complaints');
  void errors;
});

test('My complaints is in the header for residents, and is marked on its pages', async ({ page, errors }) => {
  await signInAsResident(page);
  await expect(page.locator('h1')).toHaveText('My complaints');
  if (isPhone(page)) await header(page).getByRole('button', { name: 'Menu' }).click();
  const link = header(page).getByRole('link', { name: 'My complaints' });
  await expect(link).toHaveAttribute('aria-current', 'page');
  await header(page).getByRole('link', { name: 'Schedule' }).click();
  await expect(page).toHaveURL(/#\/schedule/);
  if (isPhone(page)) await header(page).getByRole('button', { name: 'Menu' }).click();
  await header(page).getByRole('link', { name: 'My complaints' }).click();
  await expect(page).toHaveURL(/#\/my-complaints$/);
  void errors;
});

test('visitors do not see My complaints in the header, and the page asks them to sign in', async ({ page, errors }) => {
  await open(page, '/');
  await expect(header(page).getByRole('link', { name: 'My complaints' })).toHaveCount(0);
  await page.goto('./#/my-complaints');
  await expect(page.locator('h1')).toHaveText('Sign in');
  void errors;
});

test('a dropped connection shows an error, not "No complaints yet" or "not found"', async ({ page, errors }) => {
  await signInAsResident(page);
  await expect(page.locator('.mycard')).toHaveCount(2);
  await page.goto('./#/schedule');
  await expect(page.locator('h1')).not.toHaveText('My complaints');
  await page.route('**/auth/v1/user', (r) => r.abort());
  await page.goto('./#/my-complaints');
  await expect(page.getByRole('alert')).toHaveText('Could not load your complaints. Please try again later.');
  await expect(page.getByText('No complaints yet')).toHaveCount(0);
  await page.goto('./#/my-complaints/LRT-2099-0011');
  await expect(page.getByRole('alert')).toHaveText('Could not load this complaint. Please try again later.');
  allow(errors, /Failed to load resource/, /AuthRetryableFetchError|Failed to fetch/);
});
