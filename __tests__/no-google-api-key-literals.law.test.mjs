/**
 * Source law. No network.
 * Run: node --test __tests__/no-google-api-key-literals.law.test.mjs
 *
 * WHY (secret sweep, 2026-12-10). The messenger's location share built its
 * static map URL with a Google API key typed into the JSX, and a committed
 * ESLint output (lint-errors.json) carried the same line. A key in a public
 * repository can be lifted and billed against the account. The share now reads
 * NEXT_PUBLIC_GOOGLE_MAPS_KEY (the variable GoogleMapPicker already uses) and
 * sends no map image when it is unset. This file keeps a key literal from
 * coming back anywhere in the tree. It never prints a value.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers/route-harness.mjs';
import {
  buildLocationShareMessage,
  buildLocationStaticMapUrl,
} from '../src/lib/messenger/locationShare.mjs';

const GOOGLE_KEY = /AIza[0-9A-Za-z_-]{35}/;
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\n')
  .filter(Boolean);

test('no tracked file carries a Google API key literal', () => {
  const offenders = [];
  for (const file of tracked) {
    if (/package-lock\.json$/.test(file) || /\.(png|jpe?g|gif|webp|ico|mp4|mp3|wav|woff2?|ttf|pdf|zip|gz)$/i.test(file)) continue;
    let text;
    try { text = readFileSync(path.join(ROOT, file), 'utf8'); } catch { continue; }
    if (text.length > 5_000_000) continue;
    text.split('\n').forEach((line, i) => { if (GOOGLE_KEY.test(line)) offenders.push(`${file}:${i + 1}`); });
  }
  assert.deepEqual(offenders, []);
});

test('committed ESLint output is not tracked', () => {
  assert.equal(tracked.includes('lint-errors.json'), false);
  assert.match(readFileSync(path.join(ROOT, '.gitignore'), 'utf8'), /^lint-errors\.json$/m);
});

test('the messenger builds its location map through the env-keyed helper', () => {
  const src = readFileSync(path.join(ROOT, 'src/components/club-arena/ClubArenaMessenger.jsx'), 'utf8');
  assert.match(src, /buildLocationShareMessage\(latitude, longitude\)/);
  assert.doesNotMatch(src, /maps\/api\/staticmap/);
  const helper = readFileSync(path.join(ROOT, 'src/lib/messenger/locationShare.mjs'), 'utf8');
  // Literal form so Next inlines it into the client bundle.
  assert.match(helper, /process\.env\.NEXT_PUBLIC_GOOGLE_MAPS_KEY/);
});

test('with no key the share fails closed: coordinates go out, no map image', () => {
  assert.equal(buildLocationStaticMapUrl(36.1, -115.2, ''), null);
  const share = buildLocationShareMessage(36.125, -115.17321, '');
  assert.equal(share.text, 'Location: 36.1250, -115.1732');
  assert.deepEqual(share.meta, { location: { lat: 36.125, lng: -115.17321 } });
});

test('with a key the map URL carries it, encoded, and the coordinates', () => {
  const url = new URL(buildLocationStaticMapUrl(36.1, -115.2, 'k&x'));
  assert.equal(url.origin + url.pathname, 'https://maps.googleapis.com/maps/api/staticmap');
  assert.equal(url.searchParams.get('key'), 'k&x');
  assert.equal(url.searchParams.get('center'), '36.1,-115.2');
  assert.equal(url.searchParams.get('markers'), 'color:red|36.1,-115.2');
  const share = buildLocationShareMessage(36.1, -115.2, 'k');
  assert.equal(typeof share.meta.image, 'string');
});

test('out-of-range or non-numeric coordinates get no map', () => {
  assert.equal(buildLocationStaticMapUrl(NaN, 1, 'k'), null);
  assert.equal(buildLocationStaticMapUrl(91, 1, 'k'), null);
  assert.equal(buildLocationStaticMapUrl(1, 181, 'k'), null);
});
