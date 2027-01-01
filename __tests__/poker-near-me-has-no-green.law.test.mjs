// LAW (Dan, 2026-12-31): "we don't use green anywhere either!" Poker Near Me and
// Home Games held 462 green values, because the colour check banned yellow and
// purple and called green "the house green". Every colour written there is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const places = ['pages/hub/venues', 'pages/hub/poker-near-me', 'pages/hub/home-games', 'pages/hub/home-games.js', 'pages/home-game', 'pages/hub/tours', 'pages/hub/series',
  'pages/hub/poker-series.js', 'pages/hub/events-calendar.js', 'src/components/poker-near-me', 'src/components/home-games', 'src/components/poker/VenueReviews.js', 'src/lib/poker-near-me',
  'styles/poker-near-me.css', ...readdirSync(join(root, 'src/styles/worlds')).filter((name) => name.startsWith('poker-near-me')).map((name) => `src/styles/worlds/${name}`)];
const files = (path) => (statSync(join(root, path)).isDirectory() ? readdirSync(join(root, path)).flatMap((name) => files(`${path}/${name}`)) : /\.(jsx?|mjs|css)$/.test(path) ? [path] : []);
const colour = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b(?![\w-])|rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)|\b(?:text|bg|border|from|to|via|ring|fill|stroke)-(?:green|emerald|lime)-\d/gi;

function greens(source) {
  return [...source.matchAll(colour)].filter((m) => {
    if (!m[1] && m[2] === undefined) return true;
    const hex = m[1]?.length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    const [r, g, b] = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [m[2], m[3], m[4]].map(Number);
    const top = Math.max(r, g, b), spread = top - Math.min(r, g, b);
    if (top !== g || spread < 26) return false;
    const hue = 60 * ((b - r) / spread + 2);
    return hue >= 80 && hue <= 175;
  }).map((m) => m[0]);
}

test('no green is written on a Poker Near Me or Home Games surface', () => {
  const list = places.filter((path) => existsSync(join(root, path))).flatMap(files);
  assert.ok(list.length > 100, 'the scan found its files');
  // These pages also draw pieces kept elsewhere; the first scan missed five.
  const drawn = list.flatMap((path) => [...readFileSync(join(root, path), 'utf8').matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)]
    .map((m) => relative(root, resolve(root, dirname(path), m[1]))).filter((path) => path.startsWith('src/components/')))
    .flatMap((path) => ['', '.jsx', '.js', '.mjs'].map((end) => path + end)).filter((path) => /\.(jsx?|mjs|css)$/.test(path) && existsSync(join(root, path)));
  assert.ok(drawn.includes('src/components/growth/ReverseDemandClaimBanner.jsx'), 'borrowed pieces are followed');
  assert.deepEqual([...new Set([...list, ...drawn])].flatMap((path) => greens(readFileSync(join(root, path), 'utf8')).map((value) => `${path}: ${value}`)), []);
});

test('the scan sees green in every form and leaves blue, red and white alone', () => {
  assert.equal(greens("'#22c55e' #4ade80 rgba(34, 197, 94, 0.2) rgb(53 217 90 / 80%) text-emerald-400 #0f0").length, 6);
  assert.deepEqual(greens('#7dd3fc #0284c7 #ef4444 #ffffff #06b6d4 rgba(56, 189, 248, 0.2)'), []);
});

test('dark words never sit on the filled blue', () => {
  const dark = /(?<![-\w])color:\s*['"]?#(?:0[0-9a-f]){1,3}/i;
  const list = [...files('src/components/poker-near-me'), ...files('src/components/growth')].filter((path) => path.endsWith('.jsx'));
  assert.deepEqual(list.flatMap((path) => [...readFileSync(join(root, path), 'utf8').matchAll(/style=\{\{([^{}]*)\}\}/g)]
    .filter((m) => /background(?:Color)?:\s*['"]#0369a1/.test(m[1]) && dark.test(m[1])).map((m) => `${path}: ${m[1].trim().slice(0, 80)}`)), []);
});
