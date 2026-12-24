// Sign-in for staff (Module 4, UC01) and residents: who is signed in, and whether they are staff or a resident.
// Supabase keeps the session in this browser, so a refresh or a new tab stays signed in until Sign out.
// Any page can call useStaff() to read { ready, user, profile, staff, resident } or to call signIn(), signUp() and signOut().
import { createContext, useContext, useEffect, useState } from 'react';
import { sb } from './supabase.js';
import { myProfile, signIn as apiSignIn, signOut as apiSignOut, signUp as apiSignUp } from '../modules/admin/api.js';

// The roles the database treats as staff (public.is_staff()). Residents and business owners are not staff.
export const STAFF_ROLES = ['admin', 'construction', 'government'];
export const ROLE_NAMES = { admin: 'Admin', construction: 'Construction Team', government: 'Government Officer' };
// The role every new account gets (profiles.role defaults to it). Only an admin can change it.
export const RESIDENT_ROLE = 'resident';

// Where each kind of account lands after signing in, when it did not ask for a page of its own.
export const HOME = { staff: '/admin', resident: '/' };

// 'staff', 'resident', or null for a visitor (or an account with a role this site has no pages for, e.g. business).
export const kindOf = (profile) => {
  if (!profile) return null;
  if (STAFF_ROLES.includes(profile.role)) return 'staff';
  if (profile.role === RESIDENT_ROLE) return 'resident';
  return null;
};

const StaffContext = createContext(null);

// Staff are signed out after 15 minutes without a click, key press or scroll.
const IDLE_MS = 15 * 60 * 1000;
const LAST_ACTIVE = 'mutiarainfo-last-active';

export function StaffProvider({ children }) {
  // ready is false until the saved session has been checked, so protected pages do not bounce to the login page on refresh.
  const [state, setState] = useState({ ready: false, user: null, profile: null });

  useEffect(() => {
    let live = true;
    const load = async (user) => {
      let profile = null;
      if (user) {
        try { profile = await myProfile(); } catch (e) { console.error(e); }
      }
      if (live) setState({ ready: true, user, profile });
    };
    // Runs once with the saved session, then on every sign-in and sign-out (in this tab or another).
    // Supabase warns against awaiting its own calls inside this callback, so the profile loads just after it.
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return; // same person, nothing to reload
      setTimeout(() => load(session?.user ?? null), 0);
    });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);

  const kind = kindOf(state.profile);
  const staff = kind === 'staff';
  const resident = kind === 'resident';

  // Signs in a staff member or a resident. Any other account is signed out again straight away.
  const signIn = async (email, password) => {
    localStorage.setItem(LAST_ACTIVE, Date.now());
    const { user } = await apiSignIn(email.trim(), password);
    const profile = await myProfile();
    if (!kindOf(profile)) {
      await apiSignOut();
      throw new Error('This account cannot sign in here. Ask an admin to check its role.');
    }
    // Known now, so the next page opens straight away instead of waiting for the sign-in event.
    setState({ ready: true, user, profile });
    return profile;
  };

  // Creates a resident account. Returns { signedIn: true } when Supabase signs the person in straight away,
  // or { confirm: true } when they must first open the link in the confirmation email.
  const signUp = async (fullName, email, password) => {
    const { user, session } = await apiSignUp(email.trim(), password, fullName.trim());
    // With email confirmation on, Supabase does not say an email is taken (so nobody can test which emails have
    // accounts): it answers with a user that has no identities instead.
    if (user && !session && Array.isArray(user.identities) && user.identities.length === 0) {
      throw new Error('User already registered');
    }
    if (!session) return { confirm: true };
    const profile = await myProfile();
    setState({ ready: true, user, profile });
    return { signedIn: true };
  };

  const signOut = async () => {
    localStorage.removeItem(LAST_ACTIVE);
    await apiSignOut();
  };

  // Checks every 30 seconds. The time is kept in localStorage, so all open tabs share it.
  useEffect(() => {
    if (!staff) return undefined;
    const isIdle = () => Date.now() - Number(localStorage.getItem(LAST_ACTIVE) || Date.now()) >= IDLE_MS;
    const check = () => { if (isIdle()) signOut().catch(console.error); };
    const active = () => { if (isIdle()) check(); else localStorage.setItem(LAST_ACTIVE, Date.now()); };
    active();
    const timer = setInterval(check, 30 * 1000);
    const events = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((name) => window.addEventListener(name, active));
    return () => {
      clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, active));
    };
  }, [staff]);

  return (
    <StaffContext.Provider value={{ ...state, kind, staff, resident, signIn, signUp, signOut }}>
      {children}
    </StaffContext.Provider>
  );
}

export const useStaff = () => useContext(StaffContext);
