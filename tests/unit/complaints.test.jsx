// Module 3 pages: Report a complaint and Feedback (ticket tracking). The database calls are mocked.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderPage } from './helpers/render.jsx';

// The real limitReached is kept: it only reads the error, and the tests below check the page uses it.
vi.mock('../../src/modules/complaints/api.js', async (orig) => ({ ...(await orig()), submitTicket: vi.fn(), trackTicket: vi.fn() }));
vi.mock('../../src/shared/supabase.js', async (orig) => {
  const { SAMPLE_ZONES } = await import('./helpers/render.jsx');
  return { ...(await orig()), listZones: async () => SAMPLE_ZONES };
});
// The real map needs a browser (Leaflet), so here a button does what a click on it would do.
vi.mock('../../src/modules/advisories/AdvisoryMap.jsx', async (orig) => ({
  ...(await orig()),
  LocationPicker: ({ value, onChange }) => (
    <div>
      <p>Pin: {value ? `${value.lat},${value.lng}` : 'none'}</p>
      <button type="button" onClick={() => onChange({ lat: 5.42, lng: 100.335 })}>Mark George Town</button>
      <button type="button" onClick={() => onChange({ lat: 5.46, lng: 100.21 })}>Mark the hills</button>
      <button type="button" onClick={() => onChange(null)}>Remove pin</button>
    </div>
  ),
}));
const api = await import('../../src/modules/complaints/api.js');
const { default: ReportPage, reportUrl } = await import('../../src/modules/complaints/ReportPage.jsx');
const { areaOf } = await import('../../src/modules/complaints/area.js');
const { default: TrackPage } = await import('../../src/modules/complaints/TrackPage.jsx');

beforeEach(() => { vi.clearAllMocks(); });

// What submitTicket answers when the complaint is saved.
const sent = (ticketNo, photoFailed = false) => ({ ticketNo, photoFailed });

const photo = (name, type, size = 2000) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

// Fills in what every complaint needs besides its description: the spot, and no name or email.
const fillRest = async (user) => {
  await user.click(screen.getByRole('button', { name: 'Mark George Town' }));
  await user.click(screen.getByRole('checkbox', { name: 'Submit without my name and email' }));
};

describe('Report a complaint', () => {
  it('fills in the location from the address (links from the map and advisories)', () => {
    renderPage(<ReportPage />, { path: '/report', at: '/report?location=Komtar' });
    expect(screen.getByLabelText('Street or landmark')).toHaveValue('Komtar');
  });

  it('asks for a description of at least 5 characters', async () => {
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'bad');
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(screen.getByText('Please describe the issue (at least 5 characters).')).toBeInTheDocument();
    expect(api.submitTicket).not.toHaveBeenCalled();
  });

  it('refuses a photo that is not JPG or PNG', async () => {
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Loud piling at night');
    // Picked with "All files" in the file dialog, so the accept filter does not stop it.
    fireEvent.change(screen.getByLabelText(/^Photo/), { target: { files: [photo('a.gif', 'image/gif')] } });
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(screen.getByText('Photo must be a JPG or PNG up to 5 MB.')).toBeInTheDocument();
    expect(api.submitTicket).not.toHaveBeenCalled();
  });

  it('refuses a photo over 5 MB', async () => {
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Loud piling at night');
    await user.upload(screen.getByLabelText(/^Photo/), photo('big.jpg', 'image/jpeg', 6 * 1024 * 1024));
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(screen.getByText('Photo must be a JPG or PNG up to 5 MB.')).toBeInTheDocument();
  });

  it('sends the complaint, shows the ticket number and clears the form', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0042-K7F2QX'));
    const { user } = renderPage(<ReportPage />, { path: '/report', others: ['/track'] });
    await user.selectOptions(screen.getByLabelText('Category'), 'Dust');
    await user.type(screen.getByLabelText('Describe the issue'), '  Dust all over the shop front  ');
    await user.type(screen.getByLabelText('Street or landmark'), 'Jalan Sample');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('LRT-2026-0042-K7F2QX')).toBeInTheDocument();
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({
      category: 'Dust', description: 'Dust all over the shop front', location: 'Jalan Sample', anonymous: true, file: undefined,
    }));
    expect(screen.getByLabelText('Describe the issue')).toHaveValue('');
  });

  it('opens tracking for the new ticket', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0042-K7F2QX'));
    const { user } = renderPage(<ReportPage />, { path: '/report', others: ['/track'] });
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    await user.click(await screen.findByRole('button', { name: 'Track this ticket' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/track?ticket=LRT-2026-0042-K7F2QX');
  });

  it('shows a QR code that opens the status of the new ticket, and lets the resident download it', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0042-K7F2QX'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    const img = await screen.findByRole('img', { name: /QR code for ticket LRT-2026-0042-K7F2QX/ });
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    const dl = screen.getByRole('link', { name: 'Download QR code' });
    expect(dl).toHaveAttribute('download', 'LRT-2026-0042-K7F2QX.png');
    expect(dl).toHaveAttribute('href', img.getAttribute('src'));
  });

  it('points the QR code at the tracking page for that ticket', async () => {
    const { trackLink } = await import('../../src/modules/complaints/TicketQr.jsx');
    expect(trackLink('LRT-2026-0042-K7F2QX')).toBe(`${window.location.origin}${window.location.pathname}#/track?ticket=LRT-2026-0042-K7F2QX`);
  });

  it('says so when the complaint is saved but the photo is not', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0042-K7F2QX', true));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await user.upload(screen.getByLabelText(/^Photo/), photo('a.jpg', 'image/jpeg'));
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('Your photo could not be uploaded.')).toBeInTheDocument();
    expect(screen.getByText('LRT-2026-0042-K7F2QX')).toBeInTheDocument();
  });

  it('keeps the location and name within the lengths the database accepts', () => {
    renderPage(<ReportPage />, { path: '/report', at: `/report?location=${'x'.repeat(300)}` });
    expect(screen.getByLabelText('Street or landmark')).toHaveValue('x'.repeat(200));
    expect(screen.getByLabelText('Street or landmark')).toHaveAttribute('maxlength', '200');
    expect(screen.getByLabelText('Your name')).toHaveAttribute('maxlength', '100');
  });

  it('says so when sending fails', async () => {
    api.submitTicket.mockRejectedValue(new Error('offline'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('Could not send your complaint: offline')).toBeInTheDocument();
  });
});

describe('Report: where it is', () => {
  const ready = async (path = '/report') => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0060-H3MW9P'));
    const { user } = renderPage(<ReportPage />, { path: '/report', at: path });
    await user.type(screen.getByLabelText('Describe the issue'), 'Dust everywhere');
    await user.click(screen.getByRole('checkbox', { name: 'Submit without my name and email' }));
    await screen.findByRole('option', { name: 'Jelutong' });
    return user;
  };
  const submit = (user) => user.click(screen.getByRole('button', { name: 'Submit complaint' }));

  it('needs a pin, or both the street and the area', async () => {
    const user = await ready();
    await submit(user);
    expect(screen.getByText(/Please mark the spot on the map, or write the street/)).toBeInTheDocument();
    expect(screen.getByText(/Please choose the area/)).toBeInTheDocument();
    expect(screen.getByLabelText('Street or landmark')).toHaveFocus();
    await user.type(screen.getByLabelText('Street or landmark'), 'Opposite the school gate');
    expect(screen.queryByText(/write the street/)).not.toBeInTheDocument(); // answered
    await submit(user);
    expect(api.submitTicket).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText('Area'), 'Jelutong');
    await submit(user);
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({ location: 'Opposite the school gate', zoneId: '2', pin: null }));
  });

  it('a pin is enough: it fills in the area, and stands in for the words', async () => {
    const user = await ready();
    await user.click(screen.getByRole('button', { name: 'Mark George Town' }));
    expect(screen.getByLabelText('Area')).toHaveDisplayValue('George Town');
    expect(screen.getByText(/Filled in from your pin/)).toBeInTheDocument();
    await submit(user);
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({
      pin: { lat: 5.42, lng: 100.335 }, zoneId: '1', location: 'Map pin 5.42000, 100.33500',
    }));
    expect(await screen.findByText('Pin: none')).toBeInTheDocument(); // cleared for the next one
  });

  it('a pin outside every area leaves it at Not sure, which is accepted', async () => {
    const user = await ready();
    await user.click(screen.getByRole('button', { name: 'Mark the hills' }));
    expect(screen.getByLabelText('Area')).toHaveDisplayValue('Not sure');
    await submit(user);
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({ zoneId: '' }));
  });

  it('never replaces an area the visitor chose', async () => {
    const user = await ready();
    await user.selectOptions(screen.getByLabelText('Area'), 'Jelutong');
    await user.click(screen.getByRole('button', { name: 'Mark George Town' }));
    expect(screen.getByLabelText('Area')).toHaveDisplayValue('Jelutong');
  });

  it('takes the pin from a link, but not one outside Penang', async () => {
    expect(reportUrl('Komtar', { lat: 5.4141, lng: 100.3293 })).toBe('/report?location=Komtar&at=5.4141%2C100.3293');
    expect(reportUrl('Komtar', { lat: null, lng: null })).toBe('/report?location=Komtar');
    expect(reportUrl('')).toBe('/report');
    const { unmount } = renderPage(<ReportPage />, { path: '/report', at: reportUrl('', { lat: 5.4141, lng: 100.3293 }) });
    expect(screen.getByText('Pin: 5.4141,100.3293')).toBeInTheDocument();
    unmount();
    renderPage(<ReportPage />, { path: '/report', at: '/report?at=3.1,101.6' });
    expect(screen.getByText('Pin: none')).toBeInTheDocument();
  });

  it('knows the areas of the site', () => {
    const zones = ['George Town', 'Komtar', 'Bayan Lepas', 'Sungai Dua', 'Bertam'].map((name, i) => ({ id: i + 1, name }));
    const at = (lat, lng) => areaOf({ lat, lng }, zones);
    expect([at(5.4141, 100.3293), at(5.4210, 100.3440), at(5.2932, 100.2672), at(5.3560, 100.3020), at(5.5170, 100.4400), at(5.46, 100.21)])
      .toEqual(['2', '1', '3', '4', '5', '']);
    expect(areaOf(null, zones)).toBe('');
    expect(areaOf({ lat: 5.4141, lng: 100.3293 }, [])).toBe('');
  });
});

describe('Report: name and email', () => {
  it('needs both, unless the box is ticked, which takes them away', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0061-H3MW9P'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    expect(screen.queryByText(/optional/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Describe the issue'), 'Dust everywhere');
    await user.click(screen.getByRole('button', { name: 'Mark George Town' }));
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(screen.getByText(/Please enter your name/)).toBeInTheDocument();
    expect(screen.getByText(/Please enter your email/)).toBeInTheDocument();
    expect(api.submitTicket).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Your name'), 'Mei');
    await user.click(screen.getByRole('checkbox', { name: 'Submit without my name and email' }));
    expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Email for updates')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({ anonymous: true, name: '' })); // not the name typed before
  });
});

describe('Feedback: track a ticket', () => {
  const TICKET = {
    ticket_no: 'LRT-2026-0001', category: 'Noise', location: 'Komtar', status: 'In progress', assigned_to: 'Officer A',
    history: [{ status: 'Submitted', at: '2026-11-01T02:00:00Z' }, { status: 'In progress', at: '2026-11-02T02:00:00Z' }],
  };

  it('looks up the ticket in the address straight away', async () => {
    api.trackTicket.mockResolvedValue(TICKET);
    renderPage(<TrackPage />, { path: '/track', at: '/track?ticket=LRT-2026-0001' });
    expect(await screen.findByRole('heading', { name: 'LRT-2026-0001' })).toBeInTheDocument();
    expect(api.trackTicket).toHaveBeenCalledWith('LRT-2026-0001');
    expect(screen.getByText(/Assigned to: Officer A/)).toBeInTheDocument();
    expect(screen.getByText('In progress', { selector: 'span[style]' })).toBeInTheDocument(); // current step in bold
  });

  it('shows the steps done so far', async () => {
    api.trackTicket.mockResolvedValue(TICKET);
    const { container } = renderPage(<TrackPage />, { path: '/track', at: '/track?ticket=LRT-2026-0001' });
    await screen.findByRole('heading', { name: 'LRT-2026-0001' });
    expect(container.querySelectorAll('.step.d')).toHaveLength(3); // Submitted, Under review, In progress
  });

  it('says when no ticket has that number', async () => {
    api.trackTicket.mockResolvedValue(null);
    const { user } = renderPage(<TrackPage />, { path: '/track' });
    await user.type(screen.getByLabelText('Ticket number'), 'LRT-0000{Enter}');
    expect(await screen.findByText('No ticket found with that number.')).toBeInTheDocument();
  });

  it('puts the number in the address, so the page can be shared or refreshed', async () => {
    api.trackTicket.mockResolvedValue(TICKET);
    const { user } = renderPage(<TrackPage />, { path: '/track' });
    await user.type(screen.getByLabelText('Ticket number'), ' LRT-2026-0001 ');
    await user.click(screen.getByRole('button', { name: 'Check status' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/track?ticket=LRT-2026-0001'));
  });

  it('shows an error when the check fails', async () => {
    api.trackTicket.mockRejectedValue(new Error('offline'));
    renderPage(<TrackPage />, { path: '/track', at: '/track?ticket=LRT-2026-0001' });
    expect(await screen.findByText('Could not check the ticket. Please try again later.')).toBeInTheDocument();
  });

  it('an empty box says no ticket found without asking the database', async () => {
    const { user } = renderPage(<TrackPage />, { path: '/track' });
    await user.click(screen.getByRole('button', { name: 'Check status' }));
    expect(await screen.findByText('No ticket found with that number.')).toBeInTheDocument();
    expect(api.trackTicket).not.toHaveBeenCalled();
  });
});

describe('Feedback: replies and escalation from staff (Module 4, UC08 and UC09)', () => {
  it('shows the team reply and that the complaint went to the government, never the internal reason', async () => {
    api.trackTicket.mockResolvedValue({
      ticket_no: 'LRT-2026-0005', category: 'Road damage', location: 'Jalan A', status: 'Under review', assigned_to: 'Government Officers', escalated: true,
      history: [
        { status: 'Submitted', at: '2026-11-01T02:00:00Z', kind: 'status', note: null },
        { status: 'Submitted', at: '2026-11-02T02:00:00Z', kind: 'reply', note: 'Thanks, we have passed this on.' },
        { status: 'Submitted', at: '2026-11-02T03:00:00Z', kind: 'escalated', note: null },
      ],
    });
    renderPage(<TrackPage />, { path: '/track', at: '/track?ticket=LRT-2026-0005' });
    expect(await screen.findByText('Reply from the team')).toBeInTheDocument();
    expect(screen.getByText('Thanks, we have passed this on.')).toBeInTheDocument();
    expect(screen.getByText('Passed to the government officers')).toBeInTheDocument();
    expect(screen.getByText('This complaint has been passed to the government officers.')).toBeInTheDocument();
  });
  it('still shows tickets from before replies existed (no kind in the history)', async () => {
    api.trackTicket.mockResolvedValue({ ticket_no: 'LRT-2026-0006', category: 'Noise', location: null, status: 'Submitted', assigned_to: null, history: [{ status: 'Submitted', at: '2026-11-01T02:00:00Z' }] });
    renderPage(<TrackPage />, { path: '/track', at: '/track?ticket=LRT-2026-0006' });
    expect(await screen.findByRole('heading', { name: 'LRT-2026-0006' })).toBeInTheDocument();
    expect(screen.getAllByText('Submitted').length).toBeGreaterThan(1);
  });
});

describe('Report: area (for the Module 4 zone figures)', () => {
  it('sends the chosen area, and none when “Not sure”', async () => {
    api.submitTicket.mockResolvedValue(sent('LRT-2026-0050-H3MW9P'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Dust everywhere');
    await screen.findByRole('option', { name: 'Jelutong' });
    await user.selectOptions(screen.getByLabelText('Area'), 'Jelutong');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(api.submitTicket).toHaveBeenCalledWith(expect.objectContaining({ zoneId: '2' }));
    expect(await screen.findByText('LRT-2026-0050-H3MW9P')).toBeInTheDocument();
    expect(screen.getByLabelText('Area')).toHaveValue('');
  });
});

// The hourly complaint limit (20261228010000_complaint_limits.sql). Errors are shaped like Supabase's: PostgREST sends the
// database error's message, details, hint and code.
describe('Report: the hourly complaint limit', () => {
  const refused = (details) => ({ code: 'P0001', details, hint: 'complaint_rate_limit', message: 'refused by the database' });

  it('limitReached tells the limits apart and ignores other errors', () => {
    expect(api.limitReached(refused('account'))).toBe('account');
    expect(api.limitReached(refused('visitor'))).toBe('visitor');
    expect(api.limitReached(refused('no_reporter'))).toBe('no_reporter');
    expect(api.limitReached({ code: 'P0001', message: 'other', hint: null, details: null })).toBeNull();
    expect(api.limitReached(new Error('Failed to fetch'))).toBeNull();
    expect(api.limitReached(undefined)).toBeNull();
  });

  it('explains the shared limit to a visitor, keeps what they wrote and logs no error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.submitTicket.mockRejectedValue(refused('no_reporter'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Loud piling at night');
    await user.type(screen.getByLabelText('Street or landmark'), 'Komtar');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A lot of complaints have been sent without an account in the last hour.');
    expect(alert).toHaveTextContent('sign in and send it with your name');
    expect(alert).not.toHaveTextContent('refused by the database');
    expect(screen.getByLabelText('Describe the issue')).toHaveValue('Loud piling at night');
    expect(screen.getByLabelText('Street or landmark')).toHaveValue('Komtar');
    expect(screen.queryByText(/Your ticket number/)).not.toBeInTheDocument();
    expect(log).not.toHaveBeenCalled();
  });

  it('tells a signed-in resident they have sent 5 this hour', async () => {
    const { limitMessage } = await import('../../src/modules/complaints/ReportPage.jsx');
    expect(limitMessage('account', { resident: true, anonymous: false })).toMatch(/^You have sent 5 complaints in the last hour/);
    api.submitTicket.mockRejectedValue(refused('account'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Dust on the shop front');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You have sent 5 complaints in the last hour');
    expect(screen.getByLabelText('Describe the issue')).toHaveValue('Dust on the shop front');
  });

  it('tells a visitor when their own connection reached its limit', async () => {
    api.submitTicket.mockRejectedValue(refused('visitor'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Loud piling at night');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many complaints have been sent from your internet connection this hour.');
    expect(alert).toHaveTextContent('sign in and send it with your name');
  });

  it('suggests sending with their name to a resident who ticked “Submit without my name and email”', async () => {
    const { limitMessage } = await import('../../src/modules/complaints/ReportPage.jsx');
    expect(limitMessage('no_reporter', { resident: true, anonymous: true })).toContain('untick “Submit without my name and email”');
    expect(limitMessage('no_reporter', { resident: true, anonymous: false })).not.toContain('sign in');
  });

  it('removes the message when the complaint is then sent', async () => {
    api.submitTicket.mockRejectedValueOnce(refused('no_reporter')).mockResolvedValueOnce(sent('LRT-2026-0044-PQ7RTW'));
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Loud piling at night');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('LRT-2026-0044-PQ7RTW')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('still shows other errors as before', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.submitTicket.mockRejectedValue({ code: 'P0001', message: 'Something else', hint: null, details: null });
    const { user } = renderPage(<ReportPage />, { path: '/report' });
    await user.type(screen.getByLabelText('Describe the issue'), 'Blocked entrance');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(await screen.findByText('Could not send your complaint: Something else')).toBeInTheDocument();
    expect(screen.queryByText(/in the last hour/)).not.toBeInTheDocument();
  });
});

// New tickets end in 6 random characters (20261228000000_ticket_security.sql). Tickets from before keep their
// old numbers, so tracking and the QR code must work with both.
describe('ticket numbers: the new format and the old one', () => {
  const NUMBERS = [['new', 'LRT-2026-0003-K7F2QX'], ['old', 'LRT-2026-0001']];
  const found = (no) => ({ ticket_no: no, category: 'Noise', location: 'Komtar', status: 'Submitted', assigned_to: null, history: [{ status: 'Submitted', at: '2026-11-01T02:00:00Z' }] });

  it('shows a new-format number as the example in the box', () => {
    renderPage(<TrackPage />, { path: '/track' });
    expect(screen.getByLabelText('Ticket number')).toHaveAttribute('placeholder', 'LRT-2026-0003-K7F2QX');
  });

  it.each(NUMBERS)('looks up a %s number from the address (the QR code opens this)', async (_, no) => {
    const { trackUrl } = await import('../../src/modules/complaints/TrackPage.jsx');
    api.trackTicket.mockResolvedValue(found(no));
    renderPage(<TrackPage />, { path: '/track', at: trackUrl(no) });
    expect(await screen.findByRole('heading', { name: no })).toBeInTheDocument();
    expect(api.trackTicket).toHaveBeenCalledWith(no);
  });

  it.each(NUMBERS)('looks up a typed %s number and puts it in the address', async (_, no) => {
    api.trackTicket.mockResolvedValue(found(no));
    const { user } = renderPage(<TrackPage />, { path: '/track' });
    await user.type(screen.getByLabelText('Ticket number'), `${no}{Enter}`);
    expect(await screen.findByRole('heading', { name: no })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(`/track?ticket=${no}`);
  });

  it('sends a number typed in small letters as it is: the database ignores case', async () => {
    api.trackTicket.mockResolvedValue(found('LRT-2026-0003-K7F2QX'));
    const { user } = renderPage(<TrackPage />, { path: '/track' });
    await user.type(screen.getByLabelText('Ticket number'), 'lrt-2026-0003-k7f2qx{Enter}');
    expect(await screen.findByRole('heading', { name: 'LRT-2026-0003-K7F2QX' })).toBeInTheDocument();
    expect(api.trackTicket).toHaveBeenCalledWith('lrt-2026-0003-k7f2qx');
  });

  it.each(NUMBERS)('makes the QR code from the tracking link of a %s number', async (_, no) => {
    const { default: QRCode } = await import('qrcode');
    const { default: TicketQr, trackLink } = await import('../../src/modules/complaints/TicketQr.jsx');
    const spy = vi.spyOn(QRCode, 'toDataURL');
    renderPage(<TicketQr ticketNo={no} />);
    expect(await screen.findByRole('img', { name: `QR code for ticket ${no}. Scan it to see the status of your complaint.` })).toBeInTheDocument();
    expect(trackLink(no)).toBe(`${window.location.origin}${window.location.pathname}#/track?ticket=${no}`);
    expect(spy).toHaveBeenCalledWith(trackLink(no), expect.any(Object));
    expect(screen.getByRole('link', { name: 'Download QR code' })).toHaveAttribute('download', `${no}.png`);
    spy.mockRestore();
  });
});
