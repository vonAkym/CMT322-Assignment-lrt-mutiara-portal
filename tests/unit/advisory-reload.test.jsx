// Module 1: an open advisory page loads again when advisories change (live.js). What it shows when that fails.
import { act, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advisory, renderPage } from './helpers/render.jsx';

let change; // makes the page think an advisory changed
vi.mock('../../src/modules/advisories/live.js', () => ({
  useAdvisoriesVersion: () => {
    const [version, setVersion] = useState(0);
    useEffect(() => { change = () => setVersion((v) => v + 1); }, []);
    return version;
  },
}));
vi.mock('../../src/modules/advisories/api.js', async (orig) => ({ ...(await orig()), getAdvisory: vi.fn() }));
vi.mock('../../src/modules/advisories/AdvisoryMap.jsx', async (orig) => ({ ...(await orig()), PlaceMap: () => null }));

const api = await import('../../src/modules/advisories/api.js');
const { default: AdvisoryPage } = await import('../../src/modules/advisories/AdvisoryPage.jsx');
const open = () => renderPage(<AdvisoryPage />, { path: '/advisories/:id', at: '/advisories/7' });
const TITLE = { name: 'Lane closure on Jalan Sample' };

beforeEach(() => { api.getAdvisory.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('Advisory page: loading again after a change', () => {
  it('keeps the advisory on screen when loading it again fails', async () => {
    api.getAdvisory.mockResolvedValueOnce(advisory({ id: 7 })).mockRejectedValueOnce(new Error('Failed to fetch'));
    open();
    await screen.findByRole('heading', TITLE);
    await act(async () => change());
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(screen.getByRole('heading', TITLE)).toBeInTheDocument();
    expect(screen.queryByText('This advisory is not available')).not.toBeInTheDocument();
  });

  it('says it is not available when the visitor may no longer see it', async () => {
    api.getAdvisory.mockResolvedValueOnce(advisory({ id: 7 })).mockResolvedValueOnce(null);
    open();
    await screen.findByRole('heading', TITLE);
    await act(async () => change());
    expect(await screen.findByText('This advisory is not available')).toBeInTheDocument();
  });

  it('says it is not available when the first load fails', async () => {
    api.getAdvisory.mockRejectedValueOnce(new Error('Failed to fetch'));
    open();
    expect(await screen.findByText('This advisory is not available')).toBeInTheDocument();
  });
});
