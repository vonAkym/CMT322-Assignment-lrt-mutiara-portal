// Forgot password, from the sign-in page to the new password. Supabase's answers are faked, so no email is sent.
import { expect, fakeSignIn, open, overflows, test } from './helpers.js';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', role: 'authenticated', exp, aud: 'authenticated' })}.sig`;

test('asking for a link from the sign-in page', async ({ page, errors }) => {
  let url, asked;
  await page.route('**/auth/v1/recover*', (r) => { url = new URL(r.request().url()); asked = r.request().postDataJSON(); return r.fulfill({ json: {} }); });
  await open(page, '/login');
  await page.locator('#le').fill('mei@example.com');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByLabel('Email')).toHaveValue('mei@example.com');
  expect(await overflows(page)).toBe(false);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeVisible();
  expect(asked.email).toBe('mei@example.com');
  expect(url.searchParams.get('redirect_to')).toMatch(/\/\?reset=1$/);
  expect(errors).toEqual([]);
});

test('the link opens the new password page, which saves it', async ({ page, errors }) => {
  await fakeSignIn(page, 'resident', 'Mei Ling');
  let saved;
  await page.route('**/auth/v1/user', (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    saved = r.request().postDataJSON();
    return r.fulfill({ json: { id: '00000000-0000-4000-8000-000000000001', email: 'staff@example.com' } });
  });
  await page.goto(`./?reset=1#access_token=${token}&expires_at=${exp}&expires_in=3600&refresh_token=fake-refresh&token_type=bearer&type=recovery`);
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeVisible();
  expect(page.url()).not.toContain('access_token');
  expect(await overflows(page)).toBe(false);
  await page.getByLabel('New password').fill('a-new-password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your password is changed' })).toBeVisible();
  expect(saved.password).toBe('a-new-password');
  expect(errors).toEqual([]);
});

test('a link that is too old asks for the email again', async ({ page }) => {
  await page.goto('./?error=access_denied&error_code=otp_expired&reset=1#error=access_denied&error_code=otp_expired');
  await expect(page.getByRole('heading', { level: 1, name: 'This link did not work' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send me a link' })).toBeVisible();
  expect(page.url()).toMatch(/\/#\/forgot\?problem=1$/);
});
