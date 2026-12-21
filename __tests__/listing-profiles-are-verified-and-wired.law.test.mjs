/**
 * LAW: verified marketplace profiles reach the structured data, and only those.
 *
 * Why (2026-12-17): Club Commander went live on G2, Capterra and SaaSTrac, and
 * the company on G2, but none of those profiles appeared in any sameAs, so
 * search engines and AI assistants had no machine-readable link between the
 * listings and smarter.poker. src/lib/seo/listingProfiles.mjs is now the one
 * list; this law keeps it well formed and wired into every node that names
 * the company or Club Commander.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLUB_COMMANDER_LISTINGS,
  LISTINGS_CHECKED,
  ORGANIZATION_LISTINGS,
} from '../src/lib/seo/listingProfiles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('every listing is an https profile URL, recorded once, with a check date', () => {
  assert.match(LISTINGS_CHECKED, /^\d{4}-\d{2}-\d{2}$/);
  const all = [...ORGANIZATION_LISTINGS, ...CLUB_COMMANDER_LISTINGS];
  assert.ok(all.length >= 2);
  assert.equal(new Set(all).size, all.length, 'a profile is listed twice');
  for (const url of all) {
    const u = new URL(url);
    assert.equal(u.protocol, 'https:', url);
    assert.ok(!u.search && !u.hash, `${url}: no tracking or query strings in a profile URL`);
  }
});

test('the company and Club Commander nodes carry their verified profiles', () => {
  assert.match(read('src/components/seo/SEOHead.js'), /\.\.\.ORGANIZATION_LISTINGS/);
  for (const page of ['pages/club-commander/index.js', 'pages/hub/commander/index.js']) {
    const src = read(page);
    assert.match(src, /sameAs: \[\.\.\.CLUB_COMMANDER_LISTINGS\]/, `${page} SoftwareApplication must list the profiles`);
  }
});

test('profile URLs live in one place, so a removed listing leaves no stale copy', () => {
  const stray = [];
  for (const page of ['src/components/seo/SEOHead.js', 'pages/club-commander/index.js', 'pages/hub/commander/index.js']) {
    for (const url of [...ORGANIZATION_LISTINGS, ...CLUB_COMMANDER_LISTINGS]) {
      if (read(page).includes(url)) stray.push(`${page}: ${url}`);
    }
  }
  assert.deepEqual(stray, []);
});
