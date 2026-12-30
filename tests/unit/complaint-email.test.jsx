// The emails about a complaint (confirmation and status changes): their words, asking for it, and what the Report page says.
// Nothing is sent. The limits are in the database (20261230010000_complaint_emails.sql).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { fake } from './helpers/fakeSupabase.js';
import { renderPage } from './helpers/render.jsx';
import { complaintEmail, isEmail, statusEmail, trackLink } from '../../supabase/functions/complaint-email/message.js';

vi.mock('../../src/shared/supabase.js', async (orig) => {
  const { fake: f } = await import('./helpers/fakeSupabase.js');
  return { ...(await orig()), sb: f.sb, listZones: async () => [] };
});
vi.mock('../../src/modules/advisories/AdvisoryMap.jsx', async (orig) => ({
  ...(await orig()), LocationPicker: ({ onChange }) => <button type="button" onClick={() => onChange({ lat: 5.42, lng: 100.335 })}>Mark the spot</button>,
}));
const account = vi.hoisted(() => ({ value: null }));
vi.mock('../../src/shared/staff.jsx', () => ({ useStaff: () => account.value }));
const api = await import('../../src/modules/complaints/api.js');
const { default: ReportPage } = await import('../../src/modules/complaints/ReportPage.jsx');

const NO = 'LRT-2026-0042-K7F2QX';
const RESIDENT = { resident: true, user: { email: 'mei@example.com' }, profile: { full_name: 'Mei Ling' } };
beforeEach(() => { fake.reset(); vi.restoreAllMocks(); account.value = null; });

describe('the email', () => {
  const mail = complaintEmail({ ticketNo: NO, category: 'Dust', createdAt: '2026-12-30T17:05:00Z' });
  it('has the ticket number, the Malaysian date and a link to the live site', () => {
    expect(mail.subject).toBe(`We received your complaint: ${NO}`);
    expect(mail.text).toContain('31 December 2026');
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain(NO);
      expect(part).toContain(`https://vonakym.github.io/CMT322-Assignment-lrt-mutiara-portal/#/track?ticket=${NO}`);
    }
  });
  it('gives the new status, and says what happens next', () => {
    const change = (status) => statusEmail({ ticketNo: NO, category: 'Dust', status, changedAt: '2026-12-30T17:05:00Z' });
    const m = change('In progress');
    expect(m.subject).toBe(`Your complaint is now In progress: ${NO}`);
    for (const part of [m.text, m.html]) {
      expect(part).toContain('In progress');
      expect(part).toContain('31 December 2026');
      expect(part).toContain(`#/track?ticket=${NO}`);
      expect(part).toContain('We will email you again');
    }
    expect(change('Resolved').text).toContain('please send a new complaint');
    expect(change('Resolved').text).not.toContain('email you again');
  });
  it('escapes HTML', () => {
    expect(complaintEmail({ ticketNo: NO, category: '<b>x</b>', createdAt: 0 }).html).not.toContain('<b>x');
    expect(trackLink('a&b "c"')).toMatch(/ticket=a%26b%20%22c%22$/);
  });
  it('accepts one plain address only', () => {
    expect(isEmail('mei.ling+lrt@student.usm.my')).toBe(true);
    for (const bad of ['', 'mei', 'mei@usm', 'a@b.com,c@d.com', 'a@b.com;c@d.com', 'M <a@b.com>', 'a@b.com\nBcc: c@d.com', `${'a'.repeat(250)}@b.com`, null]) {
      expect(isEmail(bad), String(bad)).toBe(false);
    }
  });
});

describe('emailTicket', () => {
  it('sends only the ticket number and the address, and reports the answer', async () => {
    fake.result = { data: { sent: true }, error: null };
    expect(await api.emailTicket(NO, 'mei@example.com')).toBe(true);
    expect(fake.calls).toEqual([['invoke', 'complaint-email', { ticketNo: NO, email: 'mei@example.com' }]]);
    fake.result = { data: { sent: false, reason: 'refused' }, error: null };
    expect(await api.emailTicket(NO, 'mei@example.com')).toBe(false);
  });
  it('is false, and does not throw, when the function cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fake.result = { data: null, error: new Error('offline') };
    expect(await api.emailTicket(NO, 'mei@example.com')).toBe(false);
  });
});

describe('Report page', () => {
  const box = () => screen.getByLabelText(/^Email for updates/);
  const setup = (went = true) => {
    vi.spyOn(api, 'submitTicket').mockResolvedValue({ ticketNo: NO, photoFailed: false });
    vi.spyOn(api, 'emailTicket').mockResolvedValue(went);
    return renderPage(<ReportPage />, { path: '/report' });
  };
  const send = async (user) => {
    await user.type(screen.getByLabelText('Describe the issue'), 'Dust on the shop front');
    await user.click(screen.getByRole('button', { name: 'Mark the spot' }));
    const name = screen.queryByLabelText('Your name');
    if (name && !name.value) await user.type(name, 'Ali');
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
  };

  it('sends a visitor their confirmation, and says so', async () => {
    const { user } = setup();
    await user.type(box(), ' ali@example.com ');
    await send(user);
    expect(await screen.findByText(/We sent a confirmation to ali@example\.com/)).toBeInTheDocument();
    expect(api.emailTicket).toHaveBeenCalledWith(NO, 'ali@example.com');
  });
  it('needs an address, and sends no email when the visitor chose to leave it out', async () => {
    const { user } = setup();
    await send(user);
    expect(screen.getByText(/Please enter your email/)).toBeInTheDocument();
    expect(api.submitTicket).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox', { name: /without my name and email/ }));
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText(NO)).toBeInTheDocument();
    expect(api.emailTicket).not.toHaveBeenCalled();
    expect(screen.queryByText(/confirmation to|could not be sent/)).not.toBeInTheDocument();
  });
  it('does not send the complaint while the address is wrong', async () => {
    const { user } = setup();
    await user.type(box(), 'ali@example');
    await send(user);
    expect(screen.getByText(/Please check the email address/)).toBeInTheDocument();
    expect(api.submitTicket).not.toHaveBeenCalled();
  });
  it('still shows the ticket number when the email fails', async () => {
    const { user } = setup(false);
    await user.type(box(), 'ali@example.com');
    await send(user);
    expect(await screen.findByText('The confirmation email could not be sent.')).toBeInTheDocument();
    expect(screen.getByText(NO)).toBeInTheDocument();
  });
  it('fills in a resident’s own name and address, and sends neither when they tick the box', async () => {
    account.value = RESIDENT;
    const { user } = setup();
    expect(box()).toHaveValue('mei@example.com');
    expect(screen.getByLabelText('Your name')).toHaveValue('Mei Ling');
    await user.click(screen.getByRole('checkbox', { name: /without my name and email/ }));
    expect(screen.queryByLabelText(/^Email for updates/)).not.toBeInTheDocument();
    await send(user);
    expect(await screen.findByText(NO)).toBeInTheDocument();
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({ anonymous: true, name: '' }));
    expect(api.emailTicket).not.toHaveBeenCalled();
  });
});
