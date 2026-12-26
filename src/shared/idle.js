// When the signed-in person was last active. Kept in localStorage, so all open tabs share it.
// staff.jsx signs staff and residents out after IDLE_MS without a click, key press or scroll.
export const IDLE_MS = 15 * 60 * 1000;
const LAST_ACTIVE = 'mutiarainfo-last-active';

export const markActive = () => localStorage.setItem(LAST_ACTIVE, Date.now());
export const clearActive = () => localStorage.removeItem(LAST_ACTIVE);
export const isIdle = () => Date.now() - Number(localStorage.getItem(LAST_ACTIVE) || Date.now()) >= IDLE_MS;
