// Visit check-in (Module 4): reading ticket codes, the Check-in page, and the visit figures.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderPage } from './helpers/render.jsx';

vi.mock('../../src/modules/admin/api.js', () => ({
  getTicket: vi.fn(), checkInTicket: vi.fn(), listVisits: vi.fn(), myProfile: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), signUp: vi.fn(),
}));
vi.mock('../../src/modules/admin/qrScan.js', async (orig) => ({ ...(await orig()), startCamera: vi.fn(), readQrFile: vi.fn() }));
const api = await import('../../src/modules/admin/api.js');
const scan = await import('../../src/modules/admin/qrScan.js');
const { firstResponse, historyItem, summaryReport, visitStats, visitToday } = await import('../../src/modules/admin/tickets.js');
const { default: CheckInPage } = await import('../../src/modules/admin/CheckInPage.jsx');
const { default: TicketProgress } = await import('../../src/modules/complaints/TicketProgress.jsx');

const NO = 'LRT-2026-0003-K7F2QX';
const LINK = `https://site.test/repo/#/track?ticket=${NO}`;
const now = () => new Date().toISOString();
const ticket = (history = []) => ({ id: 3, ticket_no: NO, category: 'Noise', description: 'Piling', location: 'Komtar', reporter_name: 'Mei Ling', status: 'Submitted', assigned_to: null, created_at: '2026-11-01T02:00:00Z', history });

describe('the ticket number in a code', () => {
  it('comes from the address in the QR code, or from the number itself', () => {
    expect(scan.ticketNoFrom(LINK)).toBe(NO);
    expect(scan.ticketNoFrom(` ${NO.toLowerCase()} `)).toBe(NO);
    expect(scan.ticketNoFrom('LRT-2026-0001')).toBe('LRT-2026-0001');
  });
  it('is null for anything else', () => {
    for (const s of ['', null, 'https://example.com', 'https://example.com/?ticket=hello', "LRT-2026-0001' or 1=1", 'WIFI:S:home;;']) {
      expect(scan.ticketNoFrom(s)).toBeNull();
    }
  });
});

describe('the Check-in page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listVisits.mockResolvedValue([]);
    api.getTicket.mockResolvedValue(ticket());
  });
  const open = () => renderPage(<CheckInPage />, { path: '/admin/check-in' });
  const type = async (user, text = NO) => {
    await user.type(screen.getByLabelText('Ticket number'), text);
    await user.click(screen.getByRole('button', { name: 'Find ticket' }));
  };

  it('scans a code, turns the camera off, and records the visit', async () => {
    const stop = vi.fn();
    let read;
    scan.startCamera.mockImplementation(async (_video, onText) => { read = onText; return stop; });
    const visit = { id: 9, ticket_id: 3, kind: 'visit', status: 'Submitted', created_at: now() };
    api.checkInTicket.mockResolvedValue(visit);
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Scan with the camera' }));
    await screen.findByText('Hold the QR code in front of the camera.');
    read(LINK); read(LINK); // two frames with the same code: looked up once
    expect(await screen.findByText('Mei Ling')).toBeInTheDocument();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(api.getTicket).toHaveBeenCalledTimes(1);
    expect(api.checkInTicket).not.toHaveBeenCalled(); // only after pressing the button
    api.listVisits.mockResolvedValue([{ id: 9, kind: 'visit', created_at: visit.created_at, tickets: { ticket_no: NO } }]);
    await user.click(screen.getByRole('button', { name: 'Check in this visit' }));
    expect(api.checkInTicket).toHaveBeenCalledWith(3);
    expect(await screen.findByText('Visit recorded')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Checked in today: 1' })).toBeInTheDocument();
  });

  it('turns off a camera that starts after Cancel', async () => {
    const stop = vi.fn();
    let started;
    scan.startCamera.mockImplementation(() => new Promise((res) => { started = () => res(stop); }));
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Scan with the camera' }));
    await user.click(screen.getByRole('button', { name: /Cancel/ }));
    started();
    await vi.waitFor(() => expect(stop).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Scan with the camera' })).toBeInTheDocument();
  });

  it('does not offer a second visit on the same day', async () => {
    api.getTicket.mockResolvedValue(ticket([{ id: 1, kind: 'visit', status: 'Submitted', created_at: now() }]));
    const { user } = open();
    await type(user);
    expect(await screen.findByText('Already checked in today')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check in this visit' })).not.toBeInTheDocument();
  });

  it('says so when a colleague checked the ticket in a moment earlier', async () => {
    api.checkInTicket.mockRejectedValue({ code: 'P0001', hint: 'already_checked_in' });
    const { user } = open();
    await type(user);
    const button = await screen.findByRole('button', { name: 'Check in this visit' });
    api.getTicket.mockResolvedValue(ticket([{ id: 1, kind: 'visit', status: 'Submitted', created_at: now() }]));
    await user.click(button);
    expect(await screen.findByText('Already checked in today')).toBeInTheDocument();
  });

  it('explains a wrong code, an unknown ticket, a refusal and a blocked camera', async () => {
    const { user } = open();
    await type(user, 'hello');
    expect(screen.getByRole('alert')).toHaveTextContent('not a MutiaraInfo ticket code');
    expect(api.getTicket).not.toHaveBeenCalled();

    api.getTicket.mockResolvedValue(null);
    await user.clear(screen.getByLabelText('Ticket number'));
    await type(user);
    expect(await screen.findByText(`No ticket ${NO}, or it is not given to you.`)).toBeInTheDocument();

    api.getTicket.mockResolvedValue(ticket());
    api.checkInTicket.mockRejectedValue({ code: '42501', message: 'This ticket is not assigned to you' });
    await user.click(screen.getByRole('button', { name: 'Find ticket' }));
    await user.click(await screen.findByRole('button', { name: 'Check in this visit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not record the visit: This ticket is not assigned to you.');

    scan.startCamera.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await user.click(screen.getByRole('button', { name: 'Scan with the camera' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The camera is blocked');
  });
});

describe('visits elsewhere', () => {
  const T = { id: 1, status: 'Submitted', category: 'Noise', priority: 'Low', created_at: '2026-12-01T00:00:00Z' };
  const visit = (o) => ({ ticket_id: 1, kind: 'visit', status: 'Submitted', created_at: '2026-12-01T02:00:00Z', ...o });

  it('counts days in Malaysia time', () => {
    const v = visit({ created_at: '2026-12-01T17:00:00Z' }); // 1 am on 2 December in Malaysia
    expect(visitToday([v], new Date('2026-12-02T04:00:00Z'))).toBe(v);
    expect(visitToday([v], new Date('2026-12-01T12:00:00Z'))).toBeUndefined();
    expect(visitToday([{ ...v, kind: 'reply' }], new Date('2026-12-02T04:00:00Z'))).toBeUndefined();
  });
  it('count visits, and tickets with a visit, only for the tickets on screen', () => {
    const events = [visit(), visit({ created_at: '2026-12-03T02:00:00Z' }), visit({ ticket_id: 2 }), visit({ kind: 'reply' })];
    expect(visitStats([T], events)).toEqual({ visits: 2, tickets: 1 });
  });
  it('are a first response, and are in the report and both histories', () => {
    expect(firstResponse(T, [visit()])).toBe(2 * 36e5);
    expect(summaryReport({ tickets: [T], events: [visit()], zoneName: () => 'X' })).toContain('Visits checked in,1');
    expect(historyItem(visit()).title).toBe('Visit checked in');
    renderPage(<TicketProgress t={{ status: 'Submitted', history: [{ status: 'Submitted', kind: 'visit', at: now(), note: null }] }} />);
    expect(screen.getByText('Visit checked in by the team')).toBeInTheDocument();
  });
});
