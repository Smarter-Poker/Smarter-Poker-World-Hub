/**
 * LAW: every signup records where the visit began (2026-12-23).
 *
 * What broke: a large share of real signups had no landing page on record. The
 * recorder kept a landing only for a list of public prefixes or a tagged link,
 * and threw "/" away on read, so a typed address, the home page, /freerolls,
 * /guides, /club-commander and every hub page recorded nothing. No page could
 * then be credited or blamed for signups.
 *
 * Privacy is unchanged: a private path keeps only its first segment.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordFirstTouch, firstTouchMetadata, FIRST_LANDING_KEY } from '../src/lib/acquisition/firstTouch.mjs';

function visitor() {
  const data = new Map();
  const localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  const win = { localStorage, sessionStorage: localStorage, location: { pathname: '/', search: '' }, document: { referrer: '', cookie: '' } };
  return { win, go(pathname) { win.location.pathname = pathname; recordFirstTouch(win); return firstTouchMetadata(win).acquisition_landing_path; } };
}

test('an untagged visit is recorded wherever it starts', () => {
  for (const [path, want] of [['/', '/'], ['/freerolls', '/freerolls'], ['/guides/hand-review', '/guides/hand-review'], ['/club-commander/templates', '/club-commander/templates'], ['/auth/signup', '/auth'], ['/hub/social-media', '/hub']]) {
    assert.equal(visitor().go(path), want, path);
  }
});

test('a public page seen later replaces the home page once, and later pages never rewrite it', () => {
  const v = visitor();
  v.go('/');
  assert.equal(v.go('/learn/pot-odds'), '/learn/pot-odds');
  assert.equal(v.go('/tools/icm-calculator'), '/learn/pot-odds');
  assert.equal(v.go('/auth/signup'), '/learn/pot-odds');
});

test('an invite code or username is never stored', () => {
  for (const path of ['/i/SECRET99', '/u/somebody', '/join/ABC123', '/hub/club-arena/invite/ZG9YGMZ']) {
    const v = visitor(); v.go(path);
    assert.doesNotMatch(v.win.localStorage.getItem(FIRST_LANDING_KEY), /SECRET99|somebody|ABC123|ZG9YGMZ/, path);
  }
});
