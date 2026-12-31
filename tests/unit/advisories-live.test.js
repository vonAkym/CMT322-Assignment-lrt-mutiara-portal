// src/modules/advisories/live.js: one shared realtime channel for live advisory updates (Task 1).
// Runs the real module against the fake Supabase client, so no connection is ever opened.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { fake } from './helpers/fakeSupabase.js';

vi.mock('../../src/shared/supabase.js', async (orig) =>
  ({ ...(await orig()), sb: (await import('./helpers/fakeSupabase.js')).fake.sb }));

const { ADVISORIES_CHANGED } = await import('../../src/modules/advisories/api.js');
let live; // a fresh copy of the module for each test, so no channel is left over from the one before

beforeEach(async () => {
  vi.useFakeTimers();
  fake.reset();
  vi.resetModules();
  live = await vi.importActual('../../src/modules/advisories/live.js');
});
afterEach(() => { vi.useRealTimers(); });

const change = (ch = fake.channels[0]) => ch.handlers[0].cb({ eventType: 'UPDATE', new: {}, old: {} });
const settle = () => vi.advanceTimersByTime(300); // the batching wait

describe('live advisory updates', () => {
  it('shares one channel on the updates table between every listener', () => {
    const a = vi.fn(), b = vi.fn();
    live.onAdvisoriesChange(a);
    live.onAdvisoriesChange(b);
    expect(fake.channels).toHaveLength(1);
    expect(fake.channels[0].handlers[0]).toMatchObject({
      type: 'postgres_changes', filter: { event: '*', schema: 'public', table: 'updates' },
    });
    change(); settle();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('turns a burst of changes into one reload', () => {
    const fn = vi.fn();
    live.onAdvisoriesChange(fn);
    change(); change(); change();
    expect(fn).not.toHaveBeenCalled();
    settle();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('closes the channel a moment after the last listener stops, and keeps it if another starts in time', () => {
    const stopA = live.onAdvisoriesChange(vi.fn());
    stopA();
    vi.advanceTimersByTime(1000);
    const stopB = live.onAdvisoriesChange(vi.fn()); // e.g. React mounting again, or the next page
    vi.advanceTimersByTime(5000);
    expect(fake.removed).toHaveLength(0);
    expect(fake.channels).toHaveLength(1);

    stopB();
    vi.advanceTimersByTime(2000);
    expect(fake.removed).toEqual([fake.channels[0]]);

    live.onAdvisoriesChange(vi.fn()); // a later listener opens a new channel
    expect(fake.channels).toHaveLength(2);
  });

  it('stops calling a listener once it has stopped', () => {
    const fn = vi.fn();
    const stop = live.onAdvisoriesChange(fn);
    live.onAdvisoriesChange(vi.fn());
    stop();
    change(); settle();
    expect(fn).not.toHaveBeenCalled();
  });

  it('loads again after a dropped connection comes back, but not on the first connection', () => {
    const fn = vi.fn();
    live.onAdvisoriesChange(fn);
    const ch = fake.channels[0];
    ch.status('SUBSCRIBED'); settle();
    expect(fn).not.toHaveBeenCalled();
    ch.status('CLOSED');
    ch.status('SUBSCRIBED'); settle();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('warns (never a console error) when the connection fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error');
    live.onAdvisoriesChange(vi.fn());
    fake.channels[0].status('CHANNEL_ERROR', new Error('blocked'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('CHANNEL_ERROR'), expect.any(Error));
    expect(error).not.toHaveBeenCalled();
  });

  it('also counts a save in this tab and coming back to the tab as a change', () => {
    const fn = vi.fn();
    live.onAdvisoriesChange(fn);
    window.dispatchEvent(new Event(ADVISORIES_CHANGED)); settle();
    expect(fn).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange')); settle(); // jsdom's tab is always "visible"
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('stops listening to this tab once the channel has closed', () => {
    const fn = vi.fn();
    live.onAdvisoriesChange(fn)();
    vi.advanceTimersByTime(2000);
    window.dispatchEvent(new Event(ADVISORIES_CHANGED)); settle();
    expect(fn).not.toHaveBeenCalled();
  });

  it('useAdvisoriesVersion goes up by one for each batch of changes', () => {
    const { result, unmount } = renderHook(() => live.useAdvisoriesVersion());
    expect(result.current).toBe(0);
    act(() => { change(); change(); settle(); });
    expect(result.current).toBe(1);
    act(() => { change(); settle(); });
    expect(result.current).toBe(2);
    unmount();
    vi.advanceTimersByTime(2000);
    expect(fake.removed).toHaveLength(1);
  });
});
