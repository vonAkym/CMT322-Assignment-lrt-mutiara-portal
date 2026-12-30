// My complaints (signed-in residents): the database calls, the list page, one complaint's page,
// and what the Report page tells a signed-in resident. The database is faked.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { fake } from './helpers/fakeSupabase.js';
import { renderPage } from './helpers/render.jsx';

vi.mock('../../src/shared/supabase.js', async (orig) => {
  const { fake: f } = await import('./helpers/fakeSupabase.js');
  const { SAMPLE_ZONES: z } = await import('./helpers/render.jsx');
  return { ...(await orig()), sb: f.sb, listZones: async () => z };
});
vi.mock('../../src/modules/advisories/AdvisoryMap.jsx', async (orig) => ({
  ...(await orig()), LocationPicker: ({ onChange }) => <button type="button" onClick={() => onChange({ lat: 5.42, lng: 100.335 })}>Mark the spot</button>,
}));
const RESIDENT = { resident: true, user: { email: 'mei@example.com' }, profile: { full_name: 'Mei Ling' } };
const staffMock = vi.hoisted(() => ({ value: null }));
vi.mock('../../src/shared/staff.jsx', () => ({ useStaff: () => staffMock.value }));

const api = await import('../../src/modules/complaints/api.js');
const { default: MyComplaintsPage } = await import('../../src/modules/complaints/MyComplaintsPage.jsx');
const { default: MyComplaintPage } = await import('../../src/modules/complaints/MyComplaintPage.jsx');
const { default: ReportPage } = await import('../../src/modules/complaints/ReportPage.jsx');

const TICKET = (o = {}) => ({
  id: 7, ticket_no: 'LRT-2026-0007', category: 'Dust', description: 'Dust all over the shop front every morning',
  location: 'Jalan Sample', status: 'In progress', assigned_to: 'Construction Team', created_at: '2026-12-20T02:00:00Z',
  escalated_at: null, photo_path: null, reporter_name: 'Mei Ling', is_anonymous: false, zones: { name: 'George Town' }, ...o,
});

beforeEach(() => { fake.reset(); fake.user = { id: 'res-1' }; vi.restoreAllMocks(); staffMock.value = RESIDENT; });

describe('sending a complaint', () => {
  const file = new File(['x'], 'a.png', { type: 'image/png' });
  const complaint = { category: 'Dust', description: 'Dust on the shop front', location: 'Komtar' };

  // The database only accepts a photo for a complaint that was just sent (20261228010000_complaint_limits.sql).
  it('sends the complaint first, then its photo under the name the complaint gave', async () => {
    fake.result = { data: 'LRT-2026-0042-K7F2QX', error: null };
    expect(await api.submitTicket({ ...complaint, file })).toEqual({ ticketNo: 'LRT-2026-0042-K7F2QX', photoFailed: false });
    expect(fake.calls.map(([n]) => n)).toEqual(['rpc', 'upload']);
    const path = fake.calls[0][2].p_photo_path;
    expect(path).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.png$/);
    expect(fake.calls[1]).toEqual(['upload', 'ticket-photos', path]);
  });

  it('sends the pin only when there is one, so a complaint without one works on a database without pins', async () => {
    fake.result = { data: 'LRT-2026-0042-K7F2QX', error: null };
    await api.submitTicket({ ...complaint, pin: { lat: 5.42, lng: 100.335 } });
    expect(fake.calls[0][2]).toMatchObject({ p_lat: 5.42, p_lng: 100.335 });
    await api.submitTicket({ ...complaint, pin: null });
    expect(fake.calls[1][2]).not.toHaveProperty('p_lat');
  });

  it('uploads no photo when the complaint is refused', async () => {
    fake.result = { data: null, error: { code: 'P0001', hint: 'complaint_rate_limit', details: 'visitor' } };
    await expect(api.submitTicket({ ...complaint, file })).rejects.toMatchObject({ details: 'visitor' });
    expect(fake.calls.some(([n]) => n === 'upload')).toBe(false);
  });

  it('still gives the ticket number when only the photo fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fake.result = { data: 'LRT-2026-0042-K7F2QX', error: null };
    vi.spyOn(fake.sb.storage, 'from').mockReturnValue({ upload: async () => ({ error: new Error('offline') }) });
    expect(await api.submitTicket({ ...complaint, file })).toEqual({ ticketNo: 'LRT-2026-0042-K7F2QX', photoFailed: true });
  });
});

describe('database calls', () => {
  it('lists only the signed-in resident\'s tickets, newest first, without the staff-only fields', async () => {
    fake.result = { data: [TICKET()], error: null };
    expect(await api.listMyTickets()).toEqual([TICKET()]);
    expect(fake.calls).toContainEqual(['from', 'tickets']);
    expect(fake.calls).toContainEqual(['eq', 'reporter_id', 'res-1']);
    expect(fake.calls).toContainEqual(['order', 'created_at', { ascending: false }]);
    const cols = fake.calls.find(([n]) => n === 'select')[1];
    for (const secret of ['escalation_reason', 'priority', 'due_on', '*']) expect(cols).not.toContain(secret);
  });

  it('returns nothing, without asking the database, when nobody is signed in', async () => {
    fake.user = null;
    expect(await api.listMyTickets()).toEqual([]);
    expect(await api.getMyTicket('LRT-2026-0007')).toBeNull();
    expect(fake.calls).toEqual([]);
  });

  it('reports a failed sign-in check as an error, not as "no complaints"', async () => {
    const offline = Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' });
    vi.spyOn(fake.sb.auth, 'getUser').mockResolvedValue({ data: { user: null }, error: offline });
    await expect(api.listMyTickets()).rejects.toThrow('Failed to fetch');
    await expect(api.getMyTicket('LRT-2026-0007')).rejects.toThrow('Failed to fetch');
    expect(fake.calls).toEqual([]);
  });

  it('treats a missing session as nobody signed in', async () => {
    const missing = Object.assign(new Error('Auth session missing!'), { name: 'AuthSessionMissingError' });
    vi.spyOn(fake.sb.auth, 'getUser').mockResolvedValue({ data: { user: null }, error: missing });
    expect(await api.listMyTickets()).toEqual([]);
    expect(await api.getMyTicket('LRT-2026-0007')).toBeNull();
  });

  it('gets one ticket of the resident with its history from track_ticket', async () => {
    const history = [{ status: 'Submitted', at: '2026-12-20T02:00:00Z', kind: 'status' }];
    fake.result = { data: TICKET({ escalated_at: '2026-12-21T00:00:00Z' }), error: null };
    vi.spyOn(fake.sb, 'rpc').mockImplementation((fn, args) => {
      fake.calls.push(['rpc', fn, args]);
      return Promise.resolve({ data: { history }, error: null });
    });
    const t = await api.getMyTicket('LRT-2026-0007');
    expect(fake.calls).toContainEqual(['eq', 'reporter_id', 'res-1']);
    expect(fake.calls).toContainEqual(['eq', 'ticket_no', 'LRT-2026-0007']);
    expect(fake.calls).toContainEqual(['rpc', 'track_ticket', { p_ticket_no: 'LRT-2026-0007' }]);
    expect(t).toMatchObject({ ticket_no: 'LRT-2026-0007', escalated: true, history });
  });

  it('returns null for a ticket that is not the resident\'s', async () => {
    fake.result = { data: null, error: null };
    expect(await api.getMyTicket('LRT-2026-0001')).toBeNull();
    expect(fake.calls.some(([n]) => n === 'rpc')).toBe(false);
  });
});

describe('My complaints list', () => {

  it('lists each complaint with its status, and opens its page when clicked', async () => {
    vi.spyOn(api, 'listMyTickets').mockResolvedValue([
      TICKET(), TICKET({ id: 3, ticket_no: 'LRT-2026-0003', category: 'Noise', status: 'Resolved', location: null }),
    ]);
    const { user } = renderPage(<MyComplaintsPage />, { path: '/my-complaints', others: ['/my-complaints/:no'] });
    expect(screen.getByRole('heading', { level: 1, name: 'My complaints' })).toBeInTheDocument();
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('LRT-2026-0007')).toBeInTheDocument();
    expect(within(items[0]).getByText('In progress')).toHaveClass('pill', 'on');
    expect(within(items[0]).getByText('Dust · Jalan Sample')).toBeInTheDocument();
    expect(within(items[1]).getByText('Resolved')).toHaveClass('pill', 'dn');
    expect(screen.getByText('2 complaints · 1 still open')).toBeInTheDocument();
    await user.click(within(items[1]).getByRole('link'));
    expect(screen.getByTestId('where')).toHaveTextContent('/my-complaints/LRT-2026-0003');
  });

  it('points to the Report page when there are no complaints yet', async () => {
    vi.spyOn(api, 'listMyTickets').mockResolvedValue([]);
    const { user } = renderPage(<MyComplaintsPage />, { path: '/my-complaints', others: ['/report'] });
    expect(await screen.findByRole('heading', { name: 'No complaints yet' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Report a complaint' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/report');
  });

  it('says so when the list cannot be loaded', async () => {
    vi.spyOn(api, 'listMyTickets').mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage(<MyComplaintsPage />, { path: '/my-complaints' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your complaints.');
  });
});

describe('one complaint', () => {
  const open = (no = 'LRT-2026-0007') =>
    renderPage(<MyComplaintPage />, { path: '/my-complaints/:no', at: `/my-complaints/${no}`, others: ['/my-complaints'] });

  it('shows what was reported, the status, and the history with the team\'s replies', async () => {
    const spy = vi.spyOn(api, 'getMyTicket').mockResolvedValue({
      ...TICKET({ photo_path: 'x.jpg' }), escalated: true,
      history: [
        { status: 'Submitted', at: '2026-12-20T02:00:00Z', kind: 'status' },
        { status: 'In progress', at: '2026-12-21T02:00:00Z', kind: 'status' },
        { status: 'In progress', at: '2026-12-22T02:00:00Z', kind: 'reply', note: 'Water spraying starts Monday.' },
      ],
    });
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'LRT-2026-0007' })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('LRT-2026-0007');
    expect(screen.getByText('Dust all over the shop front every morning')).toBeInTheDocument();
    expect(screen.getByText('George Town')).toBeInTheDocument();
    expect(screen.getByText('Attached (only the team can view it)')).toBeInTheDocument();
    expect(screen.getByText('Construction Team')).toBeInTheDocument();
    expect(screen.getByText('This complaint has been passed to the government officers.')).toBeInTheDocument();
    expect(screen.getByText('Water spraying starts Monday.')).toBeInTheDocument();
    expect(screen.getByText('Reply from the team')).toBeInTheDocument();
    expect(document.querySelectorAll('.step.d')).toHaveLength(3); // Submitted, Under review, In progress
  });

  it('shows "not found" for a number that is not one of the resident\'s complaints', async () => {
    vi.spyOn(api, 'getMyTicket').mockResolvedValue(null);
    const { user } = open('LRT-2026-0001');
    expect(await screen.findByRole('heading', { level: 1, name: 'Complaint not found' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /All my complaints/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/my-complaints');
  });
});

describe('Report page for a signed-in resident', () => {

  it('says the complaint will appear in My complaints, and links to it after sending', async () => {
    vi.spyOn(api, 'submitTicket').mockResolvedValue({ ticketNo: 'LRT-2026-0042-K7F2QX', photoFailed: false });
    const { user } = renderPage(<ReportPage />, { path: '/report', others: ['/my-complaints/:no'] });
    expect(screen.getByText('You are signed in, so this complaint will also appear in My complaints.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await user.click(screen.getByRole('button', { name: 'Mark the spot' }));
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    await user.click(await screen.findByRole('link', { name: 'My complaints' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/my-complaints/LRT-2026-0042-K7F2QX');
  });

  it('warns that a complaint without a name is not linked to the account', async () => {
    vi.spyOn(api, 'submitTicket').mockResolvedValue({ ticketNo: 'LRT-2026-0043-P9TZ4C', photoFailed: false });
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.click(screen.getByRole('checkbox', { name: /without my name/ }));
    expect(screen.getByText(/not linked to your account and will not appear in My complaints/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await user.click(screen.getByRole('button', { name: 'Mark the spot' }));
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('LRT-2026-0043-P9TZ4C')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My complaints' })).not.toBeInTheDocument();
  });

  it('says nothing about My complaints to visitors', async () => {
    staffMock.value = { resident: false };
    renderPage(<ReportPage />, { path: '/report' });
    await waitFor(() => expect(screen.getByLabelText('Describe the issue')).toBeInTheDocument());
    expect(screen.queryByText(/My complaints/)).not.toBeInTheDocument();
  });
});

// New tickets end in 6 random characters (20261228000000_ticket_security.sql); older tickets keep their numbers.
describe('ticket numbers: the new format and the old one', () => {
  const NUMBERS = [['new', 'LRT-2026-0008-K7F2QX'], ['old', 'LRT-2026-0007']];

  it.each(NUMBERS)('asks the database for the resident\'s ticket with a %s number', async (_, no) => {
    fake.result = { data: TICKET({ ticket_no: no }), error: null };
    vi.spyOn(fake.sb, 'rpc').mockImplementation((fn, args) => {
      fake.calls.push(['rpc', fn, args]);
      return Promise.resolve({ data: { history: [] }, error: null });
    });
    expect(await api.getMyTicket(no)).toMatchObject({ ticket_no: no });
    expect(fake.calls).toContainEqual(['eq', 'ticket_no', no]);
    expect(fake.calls).toContainEqual(['rpc', 'track_ticket', { p_ticket_no: no }]);
  });

  it('lists both kinds of number and links each to its page', async () => {
    vi.spyOn(api, 'listMyTickets').mockResolvedValue([TICKET({ id: 8, ticket_no: 'LRT-2026-0008-K7F2QX' }), TICKET()]);
    const { user } = renderPage(<MyComplaintsPage />, { path: '/my-complaints', others: ['/my-complaints/:no'] });
    const items = await screen.findAllByRole('listitem');
    expect(within(items[0]).getByText('LRT-2026-0008-K7F2QX')).toBeInTheDocument();
    expect(within(items[1]).getByText('LRT-2026-0007')).toBeInTheDocument();
    await user.click(within(items[0]).getByRole('link'));
    expect(screen.getByTestId('where')).toHaveTextContent('/my-complaints/LRT-2026-0008-K7F2QX');
  });

  it.each(NUMBERS)('opens the page of a complaint with a %s number, with its QR code', async (_, no) => {
    const spy = vi.spyOn(api, 'getMyTicket').mockResolvedValue({ ...TICKET({ ticket_no: no }), escalated: false, history: [{ status: 'Submitted', at: '2026-12-20T02:00:00Z', kind: 'status' }] });
    renderPage(<MyComplaintPage />, { path: '/my-complaints/:no', at: `/my-complaints/${no}`, others: ['/my-complaints'] });
    expect(await screen.findByRole('heading', { level: 1, name: no })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith(no);
    expect(await screen.findByRole('img', { name: new RegExp(`QR code for ticket ${no}\\.`) })).toBeInTheDocument();
  });
});
