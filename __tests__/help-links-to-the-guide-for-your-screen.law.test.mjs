/**
 * LAW: Help links to the guide for the screen it was opened from.
 *
 * Why (2026-12-17): every World Hub screen's menu leads to /hub/help, and
 * 218 World Hub screens have a guide written for them, but Help could not
 * know where the player came from, so it offered only general FAQs. The menu
 * now records the origin when a Help row is chosen; Help reads it once and
 * links to that screen's guide, plus the whole guide collection.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HELP_ORIGIN_KEY,
  guideForScreen,
  isHelpHref,
  rememberHelpOrigin,
  takeHelpOrigin,
} from '../src/lib/guides/helpContext.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SCREENS = JSON.parse(read('src/content/field-guides/screen-guides.json'));

function withStorage(fn, { throws = false } = {}) {
  const store = new Map();
  const prev = globalThis.window;
  globalThis.window = {
    location: { pathname: '/hub/training' },
    sessionStorage: {
      getItem: (k) => { if (throws) throw new Error('blocked'); return store.has(k) ? store.get(k) : null; },
      setItem: (k, v) => { if (throws) throw new Error('blocked'); store.set(k, String(v)); },
      removeItem: (k) => { if (throws) throw new Error('blocked'); store.delete(k); },
    },
  };
  try { return fn(store); } finally { globalThis.window = prev; }
}

test('only a Help href records an origin, and Help never records itself', () => {
  assert.equal(isHelpHref('/hub/help'), true);
  assert.equal(isHelpHref('/hub/help#contact'), true);
  assert.equal(isHelpHref('/hub/helpful'), false);
  withStorage((store) => {
    assert.equal(rememberHelpOrigin('/hub/settings', '/hub/training'), false);
    assert.equal(store.size, 0);
    assert.equal(rememberHelpOrigin('/hub/help#contact', '/hub/training?tab=x'), true);
    assert.equal(store.get(HELP_ORIGIN_KEY), '/hub/training');
    assert.equal(rememberHelpOrigin('/hub/help', '/hub/help'), false);
    assert.equal(takeHelpOrigin(), '/hub/training');
    assert.equal(takeHelpOrigin(), null, 'the origin is read once');
  });
});

test('blocked storage never breaks the menu or Help', () => {
  withStorage(() => {
    assert.equal(rememberHelpOrigin('/hub/help', '/hub/training'), false);
    assert.equal(takeHelpOrigin(), null);
  }, { throws: true });
});

test('a screen finds its guide, a sub-screen falls back to its parent, others find none', () => {
  const [screen, guide] = Object.entries(SCREENS)[0];
  assert.deepEqual(guideForScreen(screen, SCREENS), guide);
  assert.deepEqual(guideForScreen(`${screen}/deeper/still`, SCREENS), guide);
  assert.equal(guideForScreen('/hub/no-such-screen-anywhere', SCREENS), null);
  assert.equal(guideForScreen('/hub', SCREENS), null);
});

test('every screen guide is a real guide route with a title', () => {
  const routes = new Set(JSON.parse(read('src/content/field-guides/routes.json')).map((r) => r.route));
  assert.ok(Object.keys(SCREENS).length >= 100, 'expected the World Hub screen map');
  for (const [screen, guide] of Object.entries(SCREENS)) {
    assert.ok(screen.startsWith('/hub/') && !screen.startsWith('/hub/club-arena'), screen);
    assert.ok(routes.has(guide.href), `${screen} -> ${guide.href} is not a guide`);
    assert.ok(guide.title && guide.title.length > 10, screen);
  }
});

test('the menu records the origin and Help shows the screen guide and the collection', () => {
  const menu = read('src/components/ui/HamburgerMenu.jsx');
  assert.match(menu, /rememberHelpOrigin\(item\.href\)/);
  const help = read('pages/hub/help.js');
  assert.match(help, /takeHelpOrigin\(\)/);
  assert.match(help, /import\('\.\.\/\.\.\/src\/content\/field-guides\/screen-guides\.json'\)/, 'the map loads only on demand');
  assert.match(help, /href="\/guides"/);
});
