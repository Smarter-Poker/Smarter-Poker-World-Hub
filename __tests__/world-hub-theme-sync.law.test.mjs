/**
 * LAW (2026-12-13): World Hub shares the cross-subdomain sp_theme cookie,
 * zero-FOUC CSP-hashed bootstrap script, and HamburgerMenu Appearance switcher
 * with Club Commander while keeping Dark Mode as the untouched default.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { THEME_BOOTSTRAP_SCRIPT } = require('../src/lib/security/inlineScripts.js');

function runBootstrap({ cookie = '', lsTheme = null, search = '', osPrefersLight = false }) {
  const store = new Map();
  if (lsTheme !== null) store.set('smarter-poker-theme', lsTheme);
  const root = { dataset: {}, style: {} };
  const meta = { content: '#0a0a15', setAttribute(k, v) { if (k === 'content') this.content = v; } };
  let cookieVal = cookie;
  let replacedUrl = null;
  vm.runInNewContext(THEME_BOOTSTRAP_SCRIPT, {
    URLSearchParams,
    location: { pathname: '/hub', search, hash: '', hostname: 'smarter.poker', protocol: 'https:' },
    history: { replaceState: (_s, _t, u) => { replacedUrl = u; } },
    document: {
      get cookie() { return cookieVal; },
      set cookie(v) { if (v.includes('Max-Age=0')) cookieVal = ''; },
      documentElement: root,
      querySelector: () => meta,
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    window: { matchMedia: () => ({ matches: osPrefersLight }) },
  });
  return {
    sdTheme: root.dataset.sdTheme,
    sdThemeMode: root.dataset.sdThemeMode,
    meta: meta.content,
    lsAfter: store.has('smarter-poker-theme') ? store.get('smarter-poker-theme') : null,
    replacedUrl,
  };
}

test('THEME_BOOTSTRAP_SCRIPT defaults to dark, honors sp_theme cookie over stale localStorage, and handles ?theme=reset', () => {
  assert.equal(runBootstrap({}).sdTheme, 'dark');
  assert.equal(runBootstrap({ osPrefersLight: true }).sdTheme, 'dark');

  const cookieWins = runBootstrap({ cookie: 'sp_theme=light', lsTheme: 'dark' });
  assert.equal(cookieWins.sdTheme, 'light');
  assert.equal(cookieWins.lsAfter, 'light');
  assert.equal(cookieWins.meta, '#E6EDF5');

  const roundTripDark = runBootstrap({ cookie: 'sp_theme=dark', lsTheme: 'light' });
  assert.equal(roundTripDark.sdTheme, 'dark');
  assert.equal(roundTripDark.lsAfter, 'dark');
  assert.equal(roundTripDark.meta, '#0a0a15');

  const autoLight = runBootstrap({ cookie: 'sp_theme=auto', osPrefersLight: true });
  assert.equal(autoLight.sdTheme, 'light');

  const reset = runBootstrap({ cookie: 'sp_theme=light', lsTheme: 'light', search: '?theme=reset&ref=nav' });
  assert.equal(reset.sdTheme, 'dark');
  assert.equal(reset.lsAfter, null);
  assert.equal(reset.replacedUrl, '/hub?ref=nav');
});

test('World Hub ThemeProvider, HamburgerMenu, and CSS wire shared sp_theme parity safely', () => {
  const provider = read('src/providers/ThemeProvider.jsx');
  assert.match(provider, /Domain=\.smarter\.poker/);
  assert.match(provider, /sp-commander-theme/);
  assert.match(provider, /addEventListener\('focus'/);
  assert.match(provider, /root\.dataset\.sdTheme/);

  const menu = read('src/components/ui/HamburgerMenu.jsx');
  assert.match(menu, /data-hub-theme-toggle/);
  assert.ok(menu.indexOf('data-hub-theme-toggle') > menu.indexOf('data-menu-top="notifications"'));
  // Touch target floor: every Appearance mode button stays >= 44x44px (PA_DESIGN_SPEC v1)
  assert.match(menu, /data-hub-theme-option=\{opt\.id\}[\s\S]{0,400}minHeight:\s*44/);
  assert.match(menu, /data-hub-theme-option=\{opt\.id\}[\s\S]{0,400}minWidth:\s*44/);

  const sdCss = read('styles/smarterdesign.css');
  assert.match(sdCss, /html\[data-sd-theme="light"\]/);

  const tokCss = read('src/styles/global-tokens.css');
  assert.match(tokCss, /html\[data-sd-theme="light"\]/);
});
