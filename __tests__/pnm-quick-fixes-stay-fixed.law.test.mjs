/**
 * Dan's list of 2026-12-31: no stacked boxes, no yellow, no green, controls a thumb can
 * hit, and public numbers the database can back up. Each rule names what went wrong.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { liveWeeklyTournaments, weeklyOverClaims } from '../scripts/check-venue-count-snapshot.mjs';
import { WEEKLY_CLAIM_READ, WEEKLY_TOURNAMENT_FLOOR } from '../src/lib/research/tournamentDirectoryFacts.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');

function walk(dir) {
  return fs.readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? walk(`${dir}${entry.name}/`) : [`${dir}${entry.name}`]));
}

function isYellowOrGreen(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), v = max / 255, s = max ? (max - min) / max : 0;
  if (v <= 0.25 || s <= 0.12) return false;
  const d = max - min;
  const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return (h >= 70 && h < 172) || (s > 0.28 && h > 28 && h < 70);
}

test('no yellow and no green anywhere in Poker Near Me', () => {
  assert.equal(isYellowOrGreen(34, 197, 94), true);
  assert.equal(isYellowOrGreen(250, 204, 21), true);
  assert.equal(isYellowOrGreen(47, 127, 224), false);
  const files = [
    ...walk('src/styles/worlds/').filter((file) => /poker-near-me[^/]*\.css$/.test(file)),
    ...walk('src/components/poker-near-me/').filter((file) => /\.(jsx?|css)$/.test(file)),
    ...walk('pages/hub/poker-near-me/'), 'pages/hub/poker-tours.js', 'pages/hub/poker-series.js',
    'pages/hub/events-calendar.js', 'pages/hub/daily-tournaments.js', 'pages/hub/home-games.js',
    'pages/hub/tournaments/this-weekend.js', 'pages/hub/venues/[id].js',
  ];
  assert.ok(files.length > 80);
  const found = [];
  for (const file of files) {
    for (const m of read(file).matchAll(/#([0-9a-fA-F]{6})(?![\w-])|#([0-9a-fA-F]{3})(?![\w-])|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      const hex = m[1] || (m[2] && [...m[2]].map((c) => c + c).join(''));
      const rgb = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [m[3], m[4], m[5]].map(Number);
      if (isYellowOrGreen(...rgb)) found.push(`${file}: ${m[0]}`);
    }
  }
  assert.deepEqual(found, [], 'run: python3 scripts/art/house-colour.py <file>');
});

test('the shared pictures hold no yellow or green', async () => {
  // The casino had gold windows and green plants.
  const { default: sharp } = await import('sharp');
  const sheet = fileURLToPath(new URL(`public${css.match(/\/images\/pnm-redesign\/controls-v\d+\.webp/)[0]}`, root));
  const { data } = await sharp(sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let solid = 0, wrong = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    solid += 1;
    if (Math.max(data[i], data[i + 1], data[i + 2]) > 90 && (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])) > 50
      && isYellowOrGreen(data[i], data[i + 1], data[i + 2])) wrong += 1;
  }
  assert.ok(wrong / solid < 0.002, `${((100 * wrong) / solid).toFixed(2)}% of the artwork is yellow or green`);
});

test('the search area is one row, not two stacked boxes', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(page, /pnm-area-row">\s*<div role="status">[\s\S]{0,700}?pnm-area-row__change" onClick=\{open\} aria-label="Change Area">Change/);
  assert.match(page, /\{manual && !discoveryCenter && <button type="button" className="pnm-local-summary"/);
  assert.match(css, /\.pnm-area-row \{flex-wrap:nowrap;/);
});

test('menus are drawn by us, because an iPhone ignores min-height on its own', () => {
  const rule = css.match(/select:is\([^{]*\{[^}]*\}/)?.[0] || '';
  assert.match(rule, /-webkit-appearance:none!important/);
  assert.match(rule, /min-height:44px!important/);
});

test('the weekly tournament claim stays under what the database holds', async () => {
  assert.ok(WEEKLY_TOURNAMENT_FLOOR <= WEEKLY_CLAIM_READ.events * 0.9);
  assert.equal(weeklyOverClaims(WEEKLY_TOURNAMENT_FLOOR - 1), true);
  assert.equal(weeklyOverClaims(WEEKLY_TOURNAMENT_FLOOR), false);
  assert.equal(weeklyOverClaims(null), false);
  const chain = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ count: 2019, error: null }) : () => chain) });
  assert.equal(await liveWeeklyTournaments({ client: { from: () => chain } }), 2019);
  const weekend = read('pages/hub/tournaments/this-weekend.js');
  assert.doesNotMatch(weekend, /'1,800\+'|'\$1\.5M\+ GTD'/, 'a missing number is not replaced by an invented one');
});

test('a converted colour is as light to the eye as the one it replaced', () => {
  // Keeping the HSV value turned readable green labels into blue ones too dim to read.
  const script = `import importlib.util,itertools
s=importlib.util.spec_from_file_location('h','scripts/art/house-colour.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
bad=[(r,g,b) for r,g,b in itertools.product(range(0,256,17),repeat=3) if (q:=m.house(r,g,b)) and m.light(*[c/255 for c in q])<m.light(r/255,g/255,b/255)-.006]
print(len(bad))`;
  assert.equal(execFileSync('python3', ['-c', script], { cwd: fileURLToPath(root), encoding: 'utf8' }).trim(), '0');
});

test('every guard named in the why-it-broke record is still there', async () => {
  const fs = await import('node:fs');
  const root = new URL('../', import.meta.url);
  const record = fs.readFileSync(new URL('docs/poker-near-me/WHY-IT-BROKE-2027-01-01.md', root), 'utf8');
  const guards = [...new Set([...record.matchAll(/`((?:__tests__|e2e|scripts)\/[^`]+)`/g)].map((found) => found[1]))];
  assert.ok(guards.length >= 10);
  for (const guard of guards) assert.ok(fs.existsSync(new URL(guard, root)), `${guard} guards a fixed problem: move the guard, do not delete it`);
});
