// Rating after a ticket is resolved: the rating form (complaints/TicketRating.jsx), the dashboard card
// (RatingsCard in admin/AdminPage.jsx) and the rating columns and formula protection in the CSV report (admin/tickets.js).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderPage } from './helpers/render.jsx';

vi.mock('../../src/modules/complaints/api.js', async (orig) => ({
  ...(await orig()), getTicketRating: vi.fn(), rateTicket: vi.fn(),
}));
const api = await import('../../src/modules/complaints/api.js');
const { default: TicketRating } = await import('../../src/modules/complaints/TicketRating.jsx');
const { RatingsCard } = await import('../../src/modules/admin/AdminPage.jsx');
const { safeCell, summaryReport, toCsv } = await import('../../src/modules/admin/tickets.js');

const NO = 'LRT-2026-0042-K7F2QX';
const dbError = (hint, message) => Object.assign(new Error(message), { hint });
beforeEach(() => { api.getTicketRating.mockReset(); api.rateTicket.mockReset(); });

describe('rating form', () => {
  it('waits until the ticket is resolved, without asking the database', () => {
    renderPage(<TicketRating ticketNo={NO} status="In progress" />);
    expect(screen.getByText(/Once this complaint is resolved, you can rate/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send rating' })).not.toBeInTheDocument();
    expect(api.getTicketRating).not.toHaveBeenCalled();
  });

  it('asks for stars, then sends the stars and the comment once', async () => {
    api.getTicketRating.mockResolvedValue({ rated: false, stars: null, allowed: true, sign_in: false });
    api.rateTicket.mockResolvedValue({ stars: 4 });
    const { user } = renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    const send = await screen.findByRole('button', { name: 'Send rating' });

    await user.click(send);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose from 1 to 5 stars.');
    expect(api.rateTicket).not.toHaveBeenCalled();

    await user.click(screen.getByRole('radio', { name: /4 stars/ }));
    await user.type(screen.getByLabelText('Comment (optional)'), 'Fixed quickly, thank you');
    expect(screen.getByText(/24 \/ 500/)).toBeInTheDocument();
    await user.click(send);

    expect(api.rateTicket).toHaveBeenCalledWith(NO, 4, 'Fixed quickly, thank you');
    expect(await screen.findByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send rating' })).not.toBeInTheDocument();
  });

  it('keeps the comment within 500 characters', async () => {
    api.getTicketRating.mockResolvedValue({ rated: false, stars: null, allowed: true, sign_in: false });
    renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    expect(await screen.findByLabelText('Comment (optional)')).toHaveAttribute('maxLength', '500');
  });

  it('shows a rating already given instead of the form', async () => {
    api.getTicketRating.mockResolvedValue({ rated: true, stars: 2, allowed: true, sign_in: false });
    renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    expect(await screen.findByRole('img', { name: '2 out of 5 stars' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send rating' })).not.toBeInTheDocument();
  });

  it('asks the owner of an older ticket number to sign in, and shows nothing to anyone else', async () => {
    api.getTicketRating.mockResolvedValue({ rated: false, stars: null, allowed: false, sign_in: true });
    const { unmount } = renderPage(<TicketRating ticketNo="LRT-2026-0001" status="Resolved" />);
    expect(await screen.findByText(/sign in and open it from My complaints/)).toBeInTheDocument();
    unmount();

    api.getTicketRating.mockResolvedValue({ rated: false, stars: null, allowed: false, sign_in: false });
    const { container } = renderPage(<TicketRating ticketNo="LRT-2026-0002" status="Resolved" />);
    await waitFor(() => expect(api.getTicketRating).toHaveBeenCalledWith('LRT-2026-0002'));
    expect(container.querySelector('.rate, .rate-later')).toBeNull(); // only the test's address marker is left
  });

  it("shows the database's reason when it refuses the rating", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getTicketRating.mockResolvedValue({ rated: false, stars: null, allowed: true, sign_in: false });
    api.rateTicket.mockRejectedValue(dbError('rating_not_resolved', 'A ticket can be rated once it is resolved.'));
    const { user } = renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    await user.click(await screen.findByRole('radio', { name: /5 stars/ }));
    await user.click(screen.getByRole('button', { name: 'Send rating' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A ticket can be rated once it is resolved.');
  });

  it('shows the rating made meanwhile (e.g. in another tab) instead of an error', async () => {
    api.getTicketRating.mockResolvedValueOnce({ rated: false, stars: null, allowed: true, sign_in: false })
      .mockResolvedValueOnce({ rated: true, stars: 3, allowed: true, sign_in: false });
    api.rateTicket.mockRejectedValue(dbError('rating_exists', 'This ticket has already been rated.'));
    const { user } = renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    await user.click(await screen.findByRole('radio', { name: /1 star/ }));
    await user.click(screen.getByRole('button', { name: 'Send rating' }));
    expect(await screen.findByRole('img', { name: '3 out of 5 stars' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stays hidden, with a warning and no error, before the ratings migration has been run', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error');
    api.getTicketRating.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function public.ticket_rating' });
    const { container } = renderPage(<TicketRating ticketNo={NO} status="Resolved" />);
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(container.querySelector('.rate, .rate-later')).toBeNull(); // only the test's address marker is left
    expect(error).not.toHaveBeenCalled();
  });
});

describe('dashboard ratings card', () => {
  it('shows the average, the number of ratings and a bar for each number of stars', () => {
    renderPage(<RatingsCard summary={{ count: 3, average: 4.3, stars: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 } }} />);
    expect(screen.getByRole('heading', { name: 'Resident ratings' })).toBeInTheDocument();
    expect(screen.getByText('4.3')).toBeInTheDocument();
    expect(screen.getByText(/out of 5, from 3 ratings/)).toBeInTheDocument();
    expect(screen.getByText('4 stars').parentElement).toHaveTextContent('2');
    expect(screen.getByText('1 star').parentElement).toHaveTextContent('0');
  });

  it('says when there are no ratings yet', () => {
    renderPage(<RatingsCard summary={{ count: 0, average: null, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }} />);
    expect(screen.getByText(/No ratings yet/)).toBeInTheDocument();
  });
});

describe('CSV report', () => {
  it('turns text that a spreadsheet would run as a formula into plain text', () => {
    expect(safeCell('=HYPERLINK("http://x","click")')).toBe('\'=HYPERLINK("http://x","click")');
    ['+1', '-1+2', '@SUM(A1)', '\t=1', '\r=1'].forEach((s) => expect(safeCell(s)).toBe(`'${s}`));
    expect(safeCell('Noise at night')).toBe('Noise at night');
    expect(safeCell(-1)).toBe(-1); // numbers stay numbers
    expect(toCsv([['=1+1', 'ok', 3]])).toBe("'=1+1,ok,3");
    expect(toCsv([['=A1,B1']])).toBe('"\'=A1,B1"');
  });

  it('adds each ticket\'s rating and comment, and the average over the tickets in the report', () => {
    const t = (o) => ({
      id: 1, ticket_no: 'LRT-2026-0001-K7F2QX', created_at: '2026-11-01T00:00:00Z', category: 'Noise', zone_id: null,
      location: null, priority: 'Medium', status: 'Resolved', assigned_to: null, escalated_at: null, description: 'Loud', ...o,
    });
    const csv = summaryReport({
      tickets: [t({}), t({ id: 2, ticket_no: 'LRT-2026-0002-H3MW9P' }), t({ id: 3, ticket_no: 'LRT-2026-0003-ABCDEF' })],
      events: [], zoneName: () => 'No area given', now: new Date('2026-12-31T10:00:00Z'),
      ratings: [{ ticket_id: 1, stars: 5, comment: 'Great' }, { ticket_id: 2, stars: 2, comment: '=cmd|calc' }, { ticket_id: 9, stars: 1, comment: null }],
    });
    const lines = csv.split('\r\n');
    expect(lines).toContain('Average rating (out of 5),3.5'); // ticket 9 is not in this report
    expect(lines).toContain('Ratings,2');
    expect(lines.find((l) => l.startsWith('LRT-2026-0001'))).toMatch(/,5,Great$/);
    expect(lines.find((l) => l.startsWith('LRT-2026-0002'))).toMatch(/,2,'=cmd\|calc$/);
    expect(lines.find((l) => l.startsWith('LRT-2026-0003'))).toMatch(/,Loud,,$/);
  });

  it('says – for the average when no ticket in the report is rated', () => {
    const csv = summaryReport({ tickets: [], events: [], zoneName: () => '', now: new Date('2026-12-31T10:00:00Z') });
    expect(csv.split('\r\n')).toContain('Average rating (out of 5),–');
  });
});
