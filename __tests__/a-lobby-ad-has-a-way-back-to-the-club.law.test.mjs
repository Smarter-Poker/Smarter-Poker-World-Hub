/** LAW: a player sent here by a club lobby ad can go straight back (2027-01-01). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const link = read('src/components/ui/BackToClubLink.jsx');

test('every hub page carries it, outside the page so changing page keeps it', () => {
  const app = read('pages/_app.js');
  assert.match(app, /path\.startsWith\('\/hub'\) && <BackToClubLink \/>/);
  assert.ok(app.indexOf('<BackToClubLink />') > app.indexOf('</PageErrorBoundary>'));
});

test('it only ever opens a club, and the address never keeps whose', () => {
  assert.match(link, /CLUB = \/\^\[A-Za-z0-9-\]\{1,64\}\$\//);
  assert.match(link, /href=\{`\/hub\/club-arena\/clubs\/\$\{club\}`\}/);
  // A page is not rebuilt by its own address (CLAUDE.md 10.44).
  assert.match(link, /router\.replace\(.*shallow: true/);
});

test('it sits above the footer and the seat reminder, never on them', () => {
  const css = read('src/components/ui/BackToClubLink.module.css');
  assert.match(css, /--sp-footer-height/);
  assert.match(css, /--sp-active-seat-clearance/);
});
