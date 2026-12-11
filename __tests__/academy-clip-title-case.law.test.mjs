/**
 * THE ACADEMY CLIP TITLE CASE LAW (owner, 2026-12-11)
 *
 * "why aren't the first letter of every word on every forward facing page
 * capitalized?" The Course 1 card clips drew their step titles, card labels
 * and captions in sentence case ("Hearts and diamonds", "Red heart, blue
 * diamond"). Every word a clip draws is now Title Case at its source, the clip
 * scripts, and scripts/ci/check-title-case.mjs (CHECK 20 and the Academy gate)
 * refuses one that is not.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  clipOnScreenStrings, clipTitleCase, clipTitleCaseProblems, reshootOnScreenStrings,
} from '../scripts/academy-video/clipOnScreenText.mjs';
import { COURSE1_CLIP_SCRIPTS } from '../scripts/academy-video/course1ClipScripts.mjs';
import { titleCaseText } from '../scripts/ci/titleCaseText.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

test('every word every Course 1 clip draws or captions is Title Case', () => {
  assert.deepEqual(clipTitleCaseProblems(), []);
});

test('the check reads titles, steps, captions, table, stack, button, tile, list, formula, card and hand labels', () => {
  const strings = Object.entries(COURSE1_CLIP_SCRIPTS).flatMap(([slug, s]) => clipOnScreenStrings(slug, s));
  assert.ok(strings.length > 1500, `${strings.length} on-screen strings are checked`);
  const where = new Set(strings.map(([w]) => w.replace(/^\S+ /, '').replace(/\d+/g, 'n')));
  for (const kind of ['title', 'frame n step', 'frame n caption n', 'frame n table n', 'frame n seat', 'frame n buttons n', 'frame n tiles n', 'frame n list n', 'frame n formula n', 'frame n cards n', 'frame n hands n']) {
    assert.ok(where.has(kind), `${kind} is checked`);
  }
  const suits = clipOnScreenStrings('suits', COURSE1_CLIP_SCRIPTS.suits).map(([, t]) => t);
  for (const text of ['Hearts And Diamonds', 'Red Heart, Blue Diamond', 'Here Hearts Are Red And Diamonds Are Blue.']) {
    assert.ok(suits.includes(text), `suits says "${text}"`);
  }
});

test('the check refuses sentence case and keeps acronyms, the sum sign and a hand suffix', () => {
  const script = { title: 'Hearts and diamonds', frames: [{ step: 'Red heart, blue diamond', cues: ['Here hearts are red.'], visuals: [] }] };
  assert.equal(clipTitleCaseProblems({ bad: script }).length, 3);
  assert.equal(clipTitleCase('raise from the btn to 3 bb'), 'Raise From The BTN To 3 BB');
  assert.equal(clipTitleCase('13 x 4 = 52 Cards'), '13 x 4 = 52 Cards');
  assert.equal(clipTitleCase('Suited Hands End With A Lowercase “s”'), 'Suited Hands End With A Lowercase “s”');
  assert.equal(titleCaseText('five-card hand'), 'Five-Card Hand');
  assert.deepEqual(reshootOnScreenStrings().filter(([, t]) => clipTitleCase(t) !== t), [], 'reshootScripts.json is Title Case');
});

test('check-title-case.mjs runs the clip check beside its page scan, with one shared Title Case rule', () => {
  const gate = readFileSync(join(ROOT, 'scripts/ci/check-title-case.mjs'), 'utf8');
  assert.match(gate, /import \{ titleCaseText \} from '\.\/titleCaseText\.mjs'/);
  assert.match(gate, /new URL\('\.\.\/academy-video\/clipOnScreenText\.mjs', import\.meta\.url\)/);
  assert.match(gate, /offenders\.push\(\.\.\.clipTitleCaseProblems\(\)\)/);
  // The Vercel upload keeps the shared word rule beside the gate.
  assert.match(readFileSync(join(ROOT, '.vercelignore'), 'utf8'), /^!\/scripts\/ci\/titleCaseText\.mjs$/m);
});
