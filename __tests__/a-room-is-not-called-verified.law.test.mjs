// The shared page header printed "Verified" on every page that did not say
// otherwise, and a claimed room was called "Verified" too. On 2026-12-31 both
// stood over a poker room that did not exist. A page says only what it knows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const label = />\s*Verified\s*<|pill(?:Ink)?=\{?[^\n]*['"]Verified['"]/;

test('the shared header and the room page never print a bare Verified', () => {
  const folder = 'src/components/poker-near-me/';
  const files = [...readdirSync(new URL(`../${folder}`, import.meta.url)).filter((name) => name.endsWith('.jsx')).map((name) => folder + name),
    'pages/hub/venues/[id].js', 'pages/hub/home-games/[slug].js', 'pages/hub/home-games/[slug]/dashboard.js', 'pages/home-game/[code].js'];
  assert.deepEqual(files.filter((path) => label.test(read(path))), []);
  assert.match(read('pages/hub/venues/[id].js'), /Claimed By The Room/);
});

test('the check sees both labels it was written for', () => {
  assert.match("pill={tone === 'offline' ? 'Offline' : 'Verified'}", label);
  assert.match('</svg>\n   Verified\n </span>', label);
});
