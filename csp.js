// The Content-Security-Policy of the built site. vite.config.js puts it in a <meta> tag at the top of index.html
// when you run npm run build, so the browser only loads scripts, styles, pictures and data from the places below.
// npm run dev has no policy, because Vite's live reload needs inline styles. Check changes with npm run build, then
// npm run preview, and look for "Refused to load" errors in the browser console (F12).
// Adding an outside service (a new map, font or API)? Add its address to the right line here.
import { SUPABASE_URL } from './src/shared/config.js';

// The Supabase project: https for the database, sign-in and photos, wss for its live updates.
const supabase = new URL(SUPABASE_URL);
export const SUPABASE_HTTPS = `https://${supabase.host}`;
export const SUPABASE_WSS = `wss://${supabase.host}`;

export const CSP = {
  'default-src': ["'self'"],
  'script-src': ["'self'"], // only the site's own files: no inline scripts and no eval
  'style-src': ["'self'", 'https://fonts.googleapis.com'], // Google Fonts sends its CSS from here
  'font-src': ['https://fonts.gstatic.com'], // and the font files from here
  // data: for the QR code and the small pictures built into the CSS (Leaflet, the select arrow);
  // blob: for photo previews on the advisory form; map tiles; Supabase for advisory and ticket photos.
  'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', SUPABASE_HTTPS],
  // Supabase, and the OpenStreetMap place search (Nominatim) on the map page.
  'connect-src': ["'self'", SUPABASE_HTTPS, SUPABASE_WSS, 'https://nominatim.openstreetmap.org'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
};

// The policy as one line, e.g. "default-src 'self'; script-src 'self'; ...".
export const cspString = (policy = CSP) =>
  Object.entries(policy).map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ');
