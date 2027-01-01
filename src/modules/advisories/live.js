// Module 1: live advisory updates (Supabase Realtime).
// One channel, shared by every part of the page that shows advisories, listens for any change to the "updates" table.
// The change itself is not used: each page loads its own list again with its usual query, so search, filters and the
// database rules work exactly as before. Supabase only sends a visitor the changes to advisories they may read
// (the updates_read policy), so drafts never reach the public.
// Needs supabase/migrations/20261231000000_advisories_realtime.sql. Without it the site works as before, just not live.
import { useEffect, useState } from 'react';
import { sb } from '../../shared/supabase.js';
import { ADVISORIES_CHANGED } from './api.js';

const TOPIC = 'advisories-live';
const BATCH_MS = 300; // changes this close together cause one reload, not several
// An unused channel closes after this wait. React mounts every component twice in development, and pages swap
// when the visitor moves around; Supabase reuses a channel with the same name, so closing and reopening it at
// once would leave the new page with a channel that is shutting down.
const CLOSE_MS = 2000;

const listeners = new Set();
let channel = null;
let joined = false; // true once the first subscribe worked, so a later one means "back after a dropped connection"
let batchTimer = null;
let closeTimer = null;

function notify() {
  clearTimeout(batchTimer);
  batchTimer = setTimeout(() => listeners.forEach((fn) => fn()), BATCH_MS);
}
const onVisible = () => { if (document.visibilityState === 'visible') notify(); };

function open() {
  joined = false;
  channel = sb.channel(TOPIC)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'updates' }, notify)
    .subscribe((status, err) => {
      if (status === 'SUBSCRIBED') {
        if (joined) notify(); // reconnected: load again to catch any change missed while offline
        joined = true;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        // A warning, not an error: the page still works, and Supabase keeps trying to reconnect by itself.
        console.warn(`Live advisory updates paused (${status}).`, err || '');
      }
    });
  // Saves made in this tab (saveAdvisory) and coming back to the tab also count as a change.
  window.addEventListener(ADVISORIES_CHANGED, notify);
  document.addEventListener('visibilitychange', onVisible);
}

function close() {
  sb.removeChannel(channel);
  channel = null;
  clearTimeout(batchTimer);
  window.removeEventListener(ADVISORIES_CHANGED, notify);
  document.removeEventListener('visibilitychange', onVisible);
}

// Calls fn after advisories change. Returns the function that stops it. The channel opens with the first caller
// and closes a moment after the last one stops.
export function onAdvisoriesChange(fn) {
  listeners.add(fn);
  clearTimeout(closeTimer);
  if (!channel) open();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) closeTimer = setTimeout(close, CLOSE_MS);
  };
}

// A number that goes up each time advisories change. Put it in a load effect's dependency list to load again:
//   const version = useAdvisoriesVersion();
//   useEffect(() => { ...load... }, [filters, version]);
export function useAdvisoriesVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => onAdvisoriesChange(() => setVersion((v) => v + 1)), []);
  return version;
}
