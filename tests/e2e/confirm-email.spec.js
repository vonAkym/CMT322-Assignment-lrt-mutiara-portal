// The link in the confirmation email: opening it, and opening one that is too old. Supabase's answers are faked.
import { allow, expect, fakeSignIn, open, overflows, test } from './helpers.js';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp, aud: 'authenticated' })}.sig`;

test('the link in the email confirms the resident and signs them in', async ({ page, errors }) => {
  await fakeSignIn(page, 'resident', 'Mei Ling');
  await page.goto(`./#access_token=${token}&expires_at=${exp}&expires_in=3600&refresh_token=fake-refresh&token_type=bearer&type=signup`);
  await expect(page.getByRole('heading', { level: 1, name: 'Your email is confirmed' })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign out' })).toBeAttached();
  expect(page.url()).not.toContain('access_token');
  expect(errors).toEqual([]);
});

test('a link that is too old offers a new one', async ({ page }) => {
  let asked;
  await page.route('**/auth/v1/resend*', (r) => { asked = r.request().postDataJSON(); return r.fulfill({ json: {} }); });
  await page.goto('./#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.getByRole('heading', { level: 1, name: 'This link did not work' })).toBeVisible();
  expect(await overflows(page)).toBe(false);
  await page.getByLabel('Email, to get a new link').fill('mei@example.com');
  await page.getByRole('button', { name: 'Send the link again' }).click();
  await expect(page.getByText('a new link is on its way')).toBeVisible();
  expect(asked).toMatchObject({ type: 'signup', email: 'mei@example.com' });
});

test('signing in before confirming explains why and offers a new link', async ({ page, errors }) => {
  await page.route('**/auth/v1/token?grant_type=password', (r) => r.fulfill({ status: 400, json: { code: 'email_not_confirmed', error_code: 'email_not_confirmed', msg: 'Email not confirmed' } }));
  await open(page, '/login');
  await page.locator('#le').fill('mei@example.com');
  await page.locator('#lp').fill('longenough');
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('This email has not been confirmed yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send the link again' })).toBeVisible();
  allow(errors, /400/, /Email not confirmed/);
});
