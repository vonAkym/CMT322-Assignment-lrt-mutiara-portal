// The whole app with its real routes, header and staff sign-in (Module 4, UC01).
// The database is faked: sign-in answers come from the mocked admin api, and the session events from the fake client.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fake } from './helpers/fakeSupabase.js';

vi.mock('../../src/shared/supabase.js', async (orig) => {
  const { fake: f } = await import('./helpers/fakeSupabase.js');
  const { SAMPLE_ZONES: z } = await import('./helpers/render.jsx');
  return { ...(await orig()), sb: f.sb, listZones: async () => z };
});
vi.mock('../../src/modules/admin/api.js', () => ({
  ratingSummary: vi.fn(async () => null), listRatings: vi.fn(async () => []), // ticket ratings: none
  signIn: vi.fn(), signOut: vi.fn(async () => {}), myProfile: vi.fn(async () => null),
  signUp: vi.fn(), resendConfirmation: vi.fn(async () => ({})), listTickets: vi.fn(async () => []), updateTicket: vi.fn(),
  listStaff: vi.fn(async () => []), getTicket: vi.fn(async () => null), ticketPhotoUrl: vi.fn(),
  listTicketEvents: vi.fn(async () => []), listAccounts: vi.fn(async () => []), setAccount: vi.fn(),
}));
vi.mock('../../src/modules/advisories/api.js', async (orig) => ({
  ...(await orig()),
  listAdvisories: vi.fn(async () => []), listUrgent: vi.fn(async () => []), listSchedule: vi.fn(async () => []),
  hubSummary: vi.fn(async () => ({ closures: 0, active: 0, urgent: 0, thisWeek: 0, latest: [] })),
  getAdvisory: vi.fn(async () => null), listMyAdvisories: vi.fn(async () => []),
}));

const adminApi = await import('../../src/modules/admin/api.js');
const advisoriesApi = await import('../../src/modules/advisories/api.js');
const { default: App } = await import('../../src/App.jsx');

const ADMIN = { full_name: 'Aisyah', role: 'admin' };
const RESIDENT = { full_name: 'Mei Ling', role: 'resident' };

// Opens the app at an address, then plays the saved-session event Supabase sends on start.
async function openApp(hash, { signedInAs = null } = {}) {
  window.location.hash = hash;
  adminApi.myProfile.mockResolvedValue(signedInAs);
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(fake.authListener).toBeTypeOf('function'));
  act(() => fake.authListener('INITIAL_SESSION', signedInAs ? { user: { id: 'u1' } } : null));
  return user;
}
const header = () => screen.getByRole('banner');
// The form's button (the header has a Sign in button too, earlier on the page).
const submitBtn = () => screen.getAllByRole('button', { name: 'Sign in' }).at(-1);

beforeEach(() => { vi.clearAllMocks(); fake.authListener = null; });

describe('staff pages are protected', () => {
  it('sends a visitor from /admin to the sign-in page', async () => {
    await openApp('#/admin');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/login');
  });
  it('sends a visitor from /manage to the sign-in page', async () => {
    await openApp('#/manage');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });
  it('shows a short wait message, not the sign-in page, while the saved session is checked', async () => {
    window.location.hash = '#/admin';
    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in');
    expect(window.location.hash).toBe('#/admin');
  });
  it('opens /admin for signed-in staff, with the staff links in the header', async () => {
    await openApp('#/admin', { signedInAs: ADMIN });
    expect(await screen.findByRole('heading', { level: 1, name: 'Operational dashboard' })).toBeInTheDocument();
    const nav = within(header()).getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Admin', 'Check-in', 'Edit map', 'Manage advisories', 'Manage staff']);
    expect(within(header()).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
  it('shows other staff only their staff pages: no public pages, no Manage staff', async () => {
    await openApp('#/admin', { signedInAs: { full_name: 'C', role: 'construction' } });
    await screen.findByRole('heading', { level: 1, name: 'Operational dashboard' });
    const nav = within(header()).getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Construction', 'Check-in', 'Edit map', 'Manage advisories']);
  });
  it('names the dashboard link after the role: Government Officers see "Government"', async () => {
    await openApp('#/admin', { signedInAs: { full_name: 'G', role: 'government' } });
    await screen.findByRole('heading', { level: 1, name: 'Operational dashboard' });
    const nav = within(header()).getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Government', 'Check-in', 'Edit map', 'Manage advisories']);
  });
  it('does not let a resident account into staff pages, and says why', async () => {
    await openApp('#/admin', { signedInAs: RESIDENT });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('That page is for staff only. You are signed in with a resident account');
  });
  it('sends a visitor from My complaints to the sign-in page', async () => {
    await openApp('#/my-complaints');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/login');
  });
  it('does not let staff into My complaints, and says why', async () => {
    await openApp('#/my-complaints', { signedInAs: ADMIN });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('That page is for residents only.');
  });
  it('brings a resident back to the complaint they asked for after signing in', async () => {
    adminApi.signIn.mockResolvedValue({ user: { id: 'u2' }, session: {} });
    const user = userEvent.setup();
    await openApp('#/my-complaints/LRT-2026-0007');
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    adminApi.myProfile.mockResolvedValue(RESIDENT);
    await user.type(screen.getByLabelText('Email'), 'resident@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(submitBtn());
    await waitFor(() => expect(window.location.hash).toBe('#/my-complaints/LRT-2026-0007'));
  });
  it('sends unknown addresses to the home page', async () => {
    await openApp('#/no-such-page');
    expect(await screen.findByRole('heading', { level: 1, name: 'Know the works before you go' })).toBeInTheDocument();
  });
});

describe('sign-in form (UC01)', () => {
  it('checks both fields before sending and puts the cursor on the first problem', async () => {
    const user = await openApp('#/login');
    await screen.findByLabelText('Email');
    await user.click(submitBtn());
    expect(screen.getByText('Enter your email, for example name@example.com.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(adminApi.signIn).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as the field is typed in', async () => {
    const user = await openApp('#/login');
    const form = await screen.findByRole('textbox', { name: 'Email' });
    await user.click(submitBtn());
    await user.type(form, 'a');
    expect(screen.queryByText(/Enter your email/)).not.toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
  });

  it('shows and hides the password', async () => {
    const user = await openApp('#/login');
    const pw = await screen.findByLabelText('Password');
    expect(pw).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect(pw).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('explains a wrong password in plain words and stays on the page', async () => {
    adminApi.signIn.mockRejectedValue(new Error('Invalid login credentials'));
    const user = await openApp('#/login');
    await user.type(await screen.findByLabelText('Email'), 'staff@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(submitBtn());
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
    expect(window.location.hash).toBe('#/login');
  });

  it('signs staff in and returns them to the page they asked for', async () => {
    adminApi.signIn.mockResolvedValue({ user: { id: 'u1' }, session: {} });
    const user = await openApp('#/manage');
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    adminApi.myProfile.mockResolvedValue(ADMIN);
    await user.type(screen.getByLabelText('Email'), '  staff@example.com ');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(submitBtn());
    expect(adminApi.signIn).toHaveBeenCalledWith('staff@example.com', 'secret');
    expect(await screen.findByRole('heading', { level: 1, name: 'Manage advisories' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/manage');
  });

  it('signs a resident in and takes them to My complaints, with My complaints in the menu and Sign out', async () => {
    adminApi.signIn.mockResolvedValue({ user: { id: 'u2' }, session: {} });
    const user = await openApp('#/login');
    adminApi.myProfile.mockResolvedValue(RESIDENT);
    await user.type(await screen.findByLabelText('Email'), 'resident@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(submitBtn());
    expect(await screen.findByRole('heading', { level: 1, name: 'My complaints' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/my-complaints');
    expect(adminApi.signOut).not.toHaveBeenCalled();
    const nav = within(header()).getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Advisories', 'Schedule', 'Map', 'Report', 'Feedback', 'My complaints']);
    expect(within(header()).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('does not send a resident to the staff page they were sent from', async () => {
    adminApi.signIn.mockResolvedValue({ user: { id: 'u2' }, session: {} });
    const user = await openApp('#/manage');
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    adminApi.myProfile.mockResolvedValue(RESIDENT);
    await user.type(screen.getByLabelText('Email'), 'resident@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(submitBtn());
    await waitFor(() => expect(window.location.hash).toBe('#/my-complaints'));
  });

  it('refuses an account with a role the site has no pages for, and signs it out again', async () => {
    adminApi.signIn.mockResolvedValue({ user: { id: 'u3' }, session: {} });
    const user = await openApp('#/login');
    adminApi.myProfile.mockResolvedValue({ full_name: 'B', role: 'business' });
    await user.type(await screen.findByLabelText('Email'), 'shop@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(submitBtn());
    expect(await screen.findByRole('alert')).toHaveTextContent('This account cannot sign in here.');
    expect(adminApi.signOut).toHaveBeenCalled();
  });

  it('sends residents who are already signed in to My complaints', async () => {
    await openApp('#/login', { signedInAs: RESIDENT });
    expect(await screen.findByRole('heading', { level: 1, name: 'My complaints' })).toBeInTheDocument();
  });

  it('links to the resident sign-up page', async () => {
    const user = await openApp('#/login');
    await user.click(await screen.findByRole('link', { name: 'Create a resident account' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Create a resident account' })).toBeInTheDocument();
  });

  it('sends staff who are already signed in straight to the dashboard', async () => {
    await openApp('#/login', { signedInAs: ADMIN });
    expect(await screen.findByRole('heading', { level: 1, name: 'Operational dashboard' })).toBeInTheDocument();
  });
});

describe('works beside the sign-in form', () => {
  const works = () => screen.findByRole('complementary', { name: 'Works under way' });
  const work = (id, o) => ({ id, title: `Work ${id}`, category: 'Schedule', severity: 'Low', state: 'Published', photo_paths: [], ...o });

  it('shows three of the works under way, urgent ones first, and counts them all', async () => {
    advisoriesApi.listAdvisories.mockResolvedValueOnce([work(1), work(2), work(3), work(4, { severity: 'High' })]);
    await openApp('#/login');
    const box = within(await works());
    expect(await box.findByText('4 advisories under way today')).toBeInTheDocument();
    expect(advisoriesApi.listAdvisories).toHaveBeenCalledWith({ status: 'Ongoing' });
    expect(within(box.getByRole('list')).getAllByRole('link').map((l) => l.getAttribute('href')))
      .toEqual(['#/advisories/4', '#/advisories/1', '#/advisories/2']);
  });

  it('points to the schedule when nothing is under way', async () => {
    await openApp('#/login');
    const box = within(await works());
    expect(await box.findByText('No works are under way today.')).toBeInTheDocument();
    expect(box.getByRole('link', { name: 'See what is planned' })).toHaveAttribute('href', '#/schedule');
  });

  it('keeps the form working when the works cannot be loaded', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    advisoriesApi.listAdvisories.mockRejectedValueOnce(new Error('Failed to fetch'));
    await openApp('#/login');
    await waitFor(() => expect(log).toHaveBeenCalled());
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(within(await works()).queryByText(/under way today/)).not.toBeInTheDocument();
    log.mockRestore();
  });
});

describe('resident sign-up', () => {
  const createBtn = () => screen.getByRole('button', { name: 'Create account' });
  const fill = async (user, { name = 'Mei Ling', email = 'mei@example.com', password = 'longenough' } = {}) => {
    if (name) await user.type(await screen.findByLabelText('Full name'), name);
    if (email) await user.type(screen.getByLabelText('Email'), email);
    if (password) await user.type(screen.getByLabelText('Password'), password);
  };

  it('checks every field before sending and puts the cursor on the first problem', async () => {
    const user = await openApp('#/signup');
    await screen.findByLabelText('Full name');
    await user.click(createBtn());
    expect(screen.getByText('Enter your name (2 to 80 characters).')).toBeInTheDocument();
    expect(screen.getByText('Enter your email, for example name@example.com.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Full name')).toHaveFocus();
    expect(adminApi.signUp).not.toHaveBeenCalled();
  });

  it('refuses a short password', async () => {
    const user = await openApp('#/signup');
    await fill(user, { password: 'short' });
    await user.click(createBtn());
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveFocus();
    expect(adminApi.signUp).not.toHaveBeenCalled();
  });

  it('asks the resident to confirm their email when Supabase sends a confirmation link', async () => {
    adminApi.signUp.mockResolvedValue({ user: { id: 'n1', identities: [{ id: 'i1' }] }, session: null });
    const user = await openApp('#/signup');
    await fill(user, { name: '  Mei Ling ', email: ' mei@example.com ' });
    await user.click(createBtn());
    expect(adminApi.signUp).toHaveBeenCalledWith('mei@example.com', 'longenough', 'Mei Ling');
    expect(await screen.findByRole('heading', { level: 1, name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('We sent a confirmation link to mei@example.com.');
  });

  it('makes them wait a minute before the confirmation email can be sent again', async () => {
    adminApi.signUp.mockResolvedValue({ user: { id: 'n1', identities: [{ id: 'i1' }] }, session: null });
    const user = await openApp('#/signup');
    await fill(user);
    await user.click(createBtn());
    expect(await screen.findByRole('button', { name: /Send the link again in \d+s/ })).toBeDisabled();
  });

  it('offers a new link when signing in before confirming the email', async () => {
    adminApi.signIn.mockRejectedValue(new Error('Email not confirmed'));
    const user = await openApp('#/login');
    await user.type(await screen.findByLabelText('Email'), 'mei@example.com');
    await user.type(screen.getByLabelText('Password'), 'longenough');
    await user.click(submitBtn());
    expect(await screen.findByRole('alert')).toHaveTextContent('This email has not been confirmed yet.');
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));
    expect(adminApi.resendConfirmation).toHaveBeenCalledWith('mei@example.com');
    expect(await screen.findByText(/a new link is on its way/)).toBeInTheDocument();
  });

  it('does not offer a new link for a wrong password', async () => {
    adminApi.signIn.mockRejectedValue(new Error('Invalid login credentials'));
    const user = await openApp('#/login');
    await user.type(await screen.findByLabelText('Email'), 'mei@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(submitBtn());
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /Send the link again/ })).not.toBeInTheDocument();
  });

  it('says the email is confirmed after the link worked', async () => {
    await openApp('#/confirmed', { signedInAs: RESIDENT });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your email is confirmed' })).toBeInTheDocument();
  });

  it('does not claim anything was confirmed to a visitor who is not signed in', async () => {
    await openApp('#/confirmed');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in to continue' })).toBeInTheDocument();
  });

  it('offers a new link when the one in the email is too old', async () => {
    const user = await openApp('#/confirmed?problem=1');
    expect(await screen.findByRole('heading', { level: 1, name: 'This link did not work' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email');
    expect(adminApi.resendConfirmation).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Email, to get a new link'), 'mei@example.com');
    await user.click(screen.getByRole('button', { name: 'Send the link again' }));
    expect(adminApi.resendConfirmation).toHaveBeenCalledWith('mei@example.com');
  });

  it('signs the resident in straight away when no confirmation is needed', async () => {
    adminApi.signUp.mockResolvedValue({ user: { id: 'n1', identities: [{ id: 'i1' }] }, session: {} });
    const user = await openApp('#/signup');
    adminApi.myProfile.mockResolvedValue(RESIDENT);
    await fill(user);
    await user.click(createBtn());
    expect(await screen.findByRole('heading', { level: 1, name: 'My complaints' })).toBeInTheDocument();
    expect(within(header()).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('says so when the email already has an account', async () => {
    // With email confirmation on, Supabase answers a taken email with a user that has no identities.
    adminApi.signUp.mockResolvedValue({ user: { id: 'n1', identities: [] }, session: null });
    const user = await openApp('#/signup');
    await fill(user);
    await user.click(createBtn());
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists. Sign in instead.');
  });

  it('sends people who are already signed in away from the sign-up page', async () => {
    await openApp('#/signup', { signedInAs: ADMIN });
    expect(await screen.findByRole('heading', { level: 1, name: 'Operational dashboard' })).toBeInTheDocument();
  });
});

describe('header', () => {
  it('Sign in opens the sign-in page', async () => {
    const user = await openApp('#/');
    await user.click(within(header()).getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  });
  it('Sign out ends the session and goes home', async () => {
    const user = await openApp('#/admin', { signedInAs: ADMIN });
    await user.click(await within(header()).findByRole('button', { name: 'Sign out' }));
    expect(adminApi.signOut).toHaveBeenCalled();
    act(() => fake.authListener('SIGNED_OUT', null));
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    expect(await within(header()).findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(within(header()).queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });
  // Signing out while on a staff page must go home, not to the sign-in page. jsdom cannot reproduce the browser's
  // timing for that bug, so tests/e2e/staff.spec.js ("Sign out ends the session...") guards it instead.
  it('the phone menu button opens and closes the menu, and Escape closes it', async () => {
    const user = await openApp('#/');
    const btn = within(header()).getByRole('button', { name: 'Menu' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await user.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('site-menu')).toHaveClass('open');
    await user.keyboard('{Escape}');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
  });
  it('closes the phone menu after moving to another page', async () => {
    const user = await openApp('#/');
    const btn = within(header()).getByRole('button', { name: 'Menu' });
    await user.click(btn);
    await user.click(within(header()).getByRole('link', { name: 'Schedule' }));
    await waitFor(() => expect(btn).toHaveAttribute('aria-expanded', 'false'));
  });
  it('shows the logo with the site name in the header and footer', async () => {
    await openApp('#/');
    expect(screen.getAllByRole('link', { name: 'MutiaraInfo, home' })).toHaveLength(2);
  });
});

describe('sign-out after 15 minutes without activity', () => {
  const MIN = 60 * 1000;
  const KEY = 'mutiarainfo-last-active';
  // Opens the home page signed in, with a clock the test moves by hand.
  async function openAt(profile, lastActive) {
    vi.useFakeTimers();
    localStorage.clear();
    if (lastActive) localStorage.setItem(KEY, Date.now() - lastActive);
    window.location.hash = '#/';
    adminApi.myProfile.mockResolvedValue(profile);
    render(<App />);
    act(() => fake.authListener('INITIAL_SESSION', profile ? { user: { id: 'u1' } } : null));
    await act(() => vi.advanceTimersByTimeAsync(10));
  }
  afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

  it.each([['staff', ADMIN], ['residents', RESIDENT]])('signs %s out once 15 minutes pass', async (_, profile) => {
    await openAt(profile);
    await act(() => vi.advanceTimersByTimeAsync(14 * MIN));
    expect(adminApi.signOut).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2 * MIN));
    expect(adminApi.signOut).toHaveBeenCalled();
  });
  it('keeps a resident signed in while they are active', async () => {
    await openAt(RESIDENT);
    for (let i = 0; i < 3; i++) {
      await act(() => vi.advanceTimersByTimeAsync(10 * MIN));
      act(() => { window.dispatchEvent(new Event('keydown')); });
    }
    expect(adminApi.signOut).not.toHaveBeenCalled();
  });
  it('signs a resident out when they come back to a session left open too long', async () => {
    await openAt(RESIDENT, 20 * MIN);
    expect(adminApi.signOut).toHaveBeenCalled();
  });
  it('does nothing for visitors', async () => {
    await openAt(null);
    await act(() => vi.advanceTimersByTimeAsync(20 * MIN));
    expect(adminApi.signOut).not.toHaveBeenCalled();
  });
});
