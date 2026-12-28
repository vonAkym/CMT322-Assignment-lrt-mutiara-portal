// The Content-Security-Policy (csp.js) and the build step that puts it in index.html (vite.config.js).
// The browser test tests/e2e/csp.spec.js checks that the built site loads nothing the policy blocks.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CSP, cspString, SUPABASE_HTTPS, SUPABASE_WSS } from '../../csp.js';
import config, { cspMeta } from '../../vite.config.js';
import { SUPABASE_URL } from '../../src/shared/config.js';

const directive = (name) => cspString().split('; ').find((d) => d.startsWith(`${name} `));

describe('the policy', () => {
  it('takes the Supabase address from config.js, for https and wss', () => {
    const host = new URL(SUPABASE_URL).host;
    expect(SUPABASE_HTTPS).toBe(`https://${host}`);
    expect(SUPABASE_WSS).toBe(`wss://${host}`);
    expect(directive('connect-src')).toContain(` ${SUPABASE_HTTPS}`);
    expect(directive('connect-src')).toContain(` ${SUPABASE_WSS}`);
    expect(directive('img-src')).toContain(` ${SUPABASE_HTTPS}`);
  });

  it('allows each outside service the site uses, in the right place', () => {
    expect(directive('default-src')).toBe("default-src 'self'");
    expect(directive('style-src')).toBe("style-src 'self' https://fonts.googleapis.com");
    expect(directive('font-src')).toBe('font-src https://fonts.gstatic.com');
    expect(CSP['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', SUPABASE_HTTPS]);
    expect(CSP['connect-src']).toEqual(["'self'", SUPABASE_HTTPS, SUPABASE_WSS, 'https://nominatim.openstreetmap.org']);
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'self'");
    expect(directive('form-action')).toBe("form-action 'self'");
  });

  it('allows only the site’s own scripts: no inline scripts and no eval', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
    expect(cspString()).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it('matches the map tile and place search addresses in the map code', () => {
    const mapkit = readFileSync('src/modules/map/mapkit.js', 'utf8');
    const search = readFileSync('src/modules/map/api.js', 'utf8');
    expect(mapkit).toContain("'https://tile.openstreetmap.org/{z}/{x}/{y}.png'");
    expect(search).toContain("'https://nominatim.openstreetmap.org/search'");
  });
});

describe('the build step', () => {
  it('runs for npm run build only, so npm run dev has no policy', () => {
    expect(config.plugins).toContain(cspMeta);
    expect(cspMeta.apply).toBe('build');
  });

  it('puts the policy straight after <meta charset>, before any stylesheet or script', () => {
    const html = cspMeta.transformIndexHtml(readFileSync('index.html', 'utf8'));
    const tag = `<meta http-equiv="Content-Security-Policy" content="${cspString()}">`;
    expect(html).toContain(`<meta charset="utf-8">\n${tag}`);
    expect(html.indexOf(tag)).toBeLessThan(html.search(/<link|<script/));
  });

  it('stops the build when index.html has no <meta charset>, rather than leaving the policy out', () => {
    expect(() => cspMeta.transformIndexHtml('<head><title>x</title></head>')).toThrow(/meta charset/);
  });
});
