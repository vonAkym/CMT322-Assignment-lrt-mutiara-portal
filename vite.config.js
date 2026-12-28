import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cspString } from './csp.js';

// Puts the Content-Security-Policy (csp.js) at the top of <head> in the built page, straight after
// <meta charset>, so it is in force before any stylesheet or script loads.
// Build only: npm run dev keeps working without it, as Vite's live reload adds inline styles.
export const cspMeta = {
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml(html) {
    const tag = `<meta http-equiv="Content-Security-Policy" content="${cspString()}">`;
    const out = html.replace(/<meta charset[^>]*>/i, (charset) => `${charset}\n${tag}`);
    if (out === html) throw new Error('index.html needs <meta charset="utf-8"> at the top of <head> for the CSP tag.');
    return out;
  },
};

// base './' makes the built site work from any folder, such as the GitHub Pages project URL.
export default defineConfig({
  plugins: [react(), cspMeta],
  base: './',
  // Unit and component tests (npm test). They run in a fake browser (jsdom) and never touch the real database.
  // The browser tests in tests/e2e run with Playwright instead (npm run test:e2e).
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{js,jsx}'],
    setupFiles: ['tests/unit/setup.js'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/landing-alternatives/Train*.jsx', 'src/main.jsx', 'src/shared/config.js'],
      reporter: ['text-summary', 'json-summary'],
    },
  },
});
