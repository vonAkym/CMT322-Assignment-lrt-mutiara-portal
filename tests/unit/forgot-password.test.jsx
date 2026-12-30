// "Forgot your password?": reading the link from the email, asking for one, and choosing the new password.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fake } from './helpers/fakeSupabase.js';

vi.mock('../../src/shared/supabase.js', async (orig) => {
  const { fake: f } = await import('./helpers/fakeSupabase.js');
  return { ...(await orig()), sb: f.sb };
});
vi.mock('../../src/modules/admin/api.js', async (orig) => ({
  ...(await orig()), requestPasswordReset: vi.fn(), setPassword: vi.fn(), signOut: vi.fn(async () => {}),
  myProfile: vi.fn(), listTickets: vi.fn(async () => []),
}));
vi.mock('../../src/modules/advisories/api.js', async (orig) => ({
  ...(await orig()), listAdvisories: vi.fn(async () => []), listUrgent: vi.fn(async () => []),
}));

const api = await import('../../src/modules/admin/api.js');
const { default: App } = await import('../../src/App.jsx');
const { isResetting, openEmailLink, readEmailLink } = await import('../../src/shared/emailLink.js');

const RESIDENT = { full_name: 'Mei Ling', role: 'resident' };
async function openApp(hash, profile = null) {
  window.location.hash = hash;
  api.myProfile.mockResolvedValue(profile);
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(fake.authListener).toBeTypeOf('function'));
  act(() => fake.authListener('INITIAL_SESSION', profile ? { user: { id: 'u1', email: 'mei@example.com' } } : null));
  return user;
}
const heading = (name) => screen.findByRole('heading', { level: 1, name });

beforeEach(() => {
  vi.clearAllMocks(); fake.authListener = null; sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  api.requestPasswordReset.mockResolvedValue({}); api.setPassword.mockResolvedValue({});
});

describe('the link in the email', () => {
  const auth = { initialize: async () => ({ error: null }) };
  it('is told apart from the confirmation link', () => {
    expect(readEmailLink('#access_token=a&type=recovery')).toBe('reset');
    expect(readEmailLink('#access_token=a&type=signup')).toBe('ok');
    expect(readEmailLink('#/login')).toBeNull();
  });
  it('opens the page for a new password, and keeps the token out of the address', async () => {
    window.history.replaceState(null, '', '/?reset=1#access_token=a&type=recovery');
    await openEmailLink(auth);
    expect(window.location.hash).toBe('#/new-password');
    expect(window.location.search).toBe('');
    expect(isResetting()).toBe(true);
  });
  it('that is too old asks for a new one', async () => {
    window.history.replaceState(null, '', '/?error_code=otp_expired&reset=1#error=access_denied&error_code=otp_expired');
    await openEmailLink(auth);
    expect(window.location.hash).toBe('#/forgot?problem=1');
    expect(isResetting()).toBe(false);
  });
  it('that Supabase refuses does not open the new password page', async () => {
    window.history.replaceState(null, '', '/?reset=1#access_token=a&type=recovery');
    await openEmailLink({ initialize: async () => ({ error: new Error('bad') }) });
    expect(window.location.hash).toBe('#/forgot?problem=1');
    expect(isResetting()).toBe(false);
  });
  it('leaves the confirmation link as it was', async () => {
    window.history.replaceState(null, '', '/#access_token=a&type=signup');
    await openEmailLink(auth);
    expect(window.location.hash).toBe('#/confirmed');
    window.history.replaceState(null, '', '/#error=access_denied');
    await openEmailLink(auth);
    expect(window.location.hash).toBe('#/confirmed?problem=1');
  });
});

describe('asking for a link', () => {
  it('starts on the sign-in page and brings the typed email along', async () => {
    const user = await openApp('#/login');
    await user.type(await screen.findByLabelText('Email'), 'mei@example.com');
    await user.click(screen.getByRole('link', { name: 'Forgot your password?' }));
    await heading('Forgot your password?');
    expect(screen.getByLabelText('Email')).toHaveValue('mei@example.com');
    await user.click(screen.getByRole('button', { name: 'Send me a link' }));
    await heading('Check your email');
    expect(api.requestPasswordReset).toHaveBeenCalledWith('mei@example.com');
    expect(screen.getByRole('status')).toHaveTextContent('If mei@example.com has an account');
    expect(screen.getByRole('button', { name: /Send the link again in \d+s/ })).toBeDisabled();
  });
  it('checks the email first', async () => {
    const user = await openApp('#/forgot');
    await user.click(await screen.findByRole('button', { name: 'Send me a link' }));
    expect(screen.getByText(/Enter your email, for example/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(api.requestPasswordReset).not.toHaveBeenCalled();
  });
  it('says so when too many emails were asked for', async () => {
    api.requestPasswordReset.mockRejectedValue(new Error('email rate limit exceeded'));
    const user = await openApp('#/forgot?problem=1');
    await heading('This link did not work');
    await user.type(screen.getByLabelText('Email'), 'mei@example.com');
    await user.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many emails were asked for.');
  });
});

describe('choosing a new password', () => {
  it('saves it, then the page closes', async () => {
    sessionStorage.setItem('mutiarainfo-resetting', '1');
    const user = await openApp('#/new-password', RESIDENT);
    await heading('Choose a new password');
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeInTheDocument();
    expect(api.setPassword).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('New password'), 'er-no-more');
    await user.click(screen.getByRole('button', { name: 'Save new password' }));
    await heading('Your password is changed');
    expect(api.setPassword).toHaveBeenCalledWith('shorter-no-more');
    expect(screen.getByRole('link', { name: 'Go to My complaints' })).toHaveAttribute('href', '#/my-complaints');
    expect(isResetting()).toBe(false);
  });
  it('explains when it is the same as the old one', async () => {
    sessionStorage.setItem('mutiarainfo-resetting', '1');
    api.setPassword.mockRejectedValue(new Error('New password should be different from the old password.'));
    const user = await openApp('#/new-password', RESIDENT);
    await user.type(await screen.findByLabelText('New password'), 'longenough');
    await user.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That is already your password.');
  });
  it('is closed to someone signed in who did not come from the email', async () => {
    await openApp('#/new-password', RESIDENT);
    await heading('Ask for a link first');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });
  it('is closed to visitors', async () => {
    await openApp('#/new-password');
    await heading('Ask for a link first');
  });
});
