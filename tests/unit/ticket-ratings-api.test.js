// Rating after a ticket is resolved: the database calls (complaints/api.js and admin/api.js), checked against a fake
// Supabase client, and how the site tells "the migration has not been run yet" apart from other errors.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fake } from './helpers/fakeSupabase.js';

vi.mock('../../src/shared/supabase.js', async (orig) =>
  ({ ...(await orig()), sb: (await import('./helpers/fakeSupabase.js')).fake.sb }));
const complaints = await import('../../src/modules/complaints/api.js');
const admin = await import('../../src/modules/admin/api.js');
const { notSetUp } = await import('../../src/shared/supabase.js');

beforeEach(() => { fake.reset(); });

describe('rating calls', () => {
  it('rateTicket sends the number, the stars and the trimmed comment to rate_ticket', async () => {
    fake.result = { data: { stars: 4 }, error: null };
    expect(await complaints.rateTicket('LRT-2026-0042-K7F2QX', 4, '  Quick fix  ')).toEqual({ stars: 4 });
    expect(fake.calls).toEqual([['rpc', 'rate_ticket', { p_ticket_no: 'LRT-2026-0042-K7F2QX', p_stars: 4, p_comment: 'Quick fix' }]]);
  });

  it('rateTicket sends no comment when it is empty or only spaces', async () => {
    await complaints.rateTicket('LRT-2026-0042-K7F2QX', 5, '   ');
    await complaints.rateTicket('LRT-2026-0042-K7F2QX', 5);
    expect(fake.calls.map((c) => c[2].p_comment)).toEqual([null, null]);
  });

  it('rateTicket passes on the refusal from the database', async () => {
    fake.result = { data: null, error: { hint: 'rating_exists', message: 'This ticket has already been rated.' } };
    await expect(complaints.rateTicket('LRT-2026-0042-K7F2QX', 3)).rejects.toMatchObject({ hint: 'rating_exists' });
  });

  it('getTicketRating asks ticket_rating', async () => {
    fake.result = { data: { rated: false, stars: null, allowed: true, sign_in: false }, error: null };
    expect(await complaints.getTicketRating('LRT-2026-0042-K7F2QX')).toMatchObject({ allowed: true });
    expect(fake.calls).toEqual([['rpc', 'ticket_rating', { p_ticket_no: 'LRT-2026-0042-K7F2QX' }]]);
  });

  it('the dashboard gets its figures from rating_summary, and the report reads ticket_ratings', async () => {
    await admin.ratingSummary();
    expect(fake.calls).toEqual([['rpc', 'rating_summary', undefined]]);
    fake.reset();
    await admin.listRatings();
    expect(fake.calls).toEqual([['from', 'ticket_ratings'], ['select', 'ticket_id, stars, comment']]);
  });
});

describe('notSetUp', () => {
  it('is true for a missing function or table, and false for any other error', () => {
    expect(notSetUp({ code: 'PGRST202', message: 'Could not find the function public.rate_ticket' })).toBe(true);
    expect(notSetUp({ code: 'PGRST205', message: "Could not find the table 'public.ticket_ratings'" })).toBe(true);
    expect(notSetUp({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(notSetUp(new Error('Failed to fetch'))).toBe(false);
    expect(notSetUp(null)).toBe(false);
  });
});
