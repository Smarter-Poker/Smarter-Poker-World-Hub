/**
 * LAW: A TRAINING GAME HAS NO BET-SIZING BAR (Dan, 2026-11-29).
 *
 * Dan, verbatim, with a screenshot of the Training arena: "the 2x, 2.5x, 3,
 * pot all in and slider should not be here either, remove it from all
 * training games."
 *
 * The table used to render, above the answer buttons, a row of sizing presets
 * (2X / 2.5X / 3X / POT / ALL-IN before the flop, 33% / 50% / 67% / 75% / POT
 * / ALL-IN after it), a range slider, and a confirm button that mapped the
 * slider's amount onto the nearest raise option and submitted that option.
 * A training question is answered with its own fixed options and nothing
 * else, so the row, the slider, the mapping and the "Chosen / Reference"
 * sizing note in the result popup are all gone.
 *
 * This law reads every training game answer surface and fails if a sizing
 * preset row, a range slider, or the slider-to-option mapping comes back.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

// GameUIRouter decides what a training game renders: the universal table for
// every poker game, or the psychology UI. The games directory holds every
// game surface, so a new one is covered the day it is added.
const GAMES_DIR = 'src/components/training/games';
const SURFACES = [
  'src/components/training/GameUIRouter.jsx',
  ...fs
    .readdirSync(path.join(process.cwd(), GAMES_DIR))
    .filter((name) => /\.(jsx?|tsx?)$/.test(name))
    .map((name) => `${GAMES_DIR}/${name}`),
];

const FORBIDDEN = [
  [/type\s*=\s*\{?\s*["'`]range["'`]/, 'a range slider'],
  [/data-club-arena-raise-(?:panel|slider|confirm)/, 'the raise sizing panel'],
  [/data-club-arena-preset/, 'a sizing preset chip'],
  [/data-custom-sizing-disclosure/, 'the custom sizing note in the result popup'],
  [/label:\s*["'`](?:2X|2\.5X|3X|33%|50%|67%|75%|MAX POT)["'`]/, 'a sizing preset label'],
  [/\b(?:set)?[sS]liderSizingBb\b/, 'slider sizing state'],
  [/\b(?:set)?[cC]hosenRaiseInfo\b/, 'chosen raise sizing state'],
  [/\bcustomSizingNode\b/, 'the custom sizing node'],
  [/\bevaluateCustomRaiseSizing\b/, 'the slider-to-option grading call'],
  [/\bmatchedAggressiveOpt\b/, 'the slider-to-option mapping'],
];

test('the universal table is one of the training game surfaces this law reads', () => {
  assert.ok(SURFACES.includes(`${GAMES_DIR}/UniversalDynamicTable.jsx`));
  assert.match(read('src/components/training/GameUIRouter.jsx'), /UniversalDynamicTable/);
});

assert.ok(SURFACES.length > 3, `Expected the training game surfaces, found ${SURFACES.length}`);

for (const rel of SURFACES) {
  test(`${rel} renders no bet-sizing preset row or slider`, () => {
    const source = read(rel);
    for (const [pattern, what] of FORBIDDEN) {
      const hit = source.match(pattern);
      assert.equal(
        hit,
        null,
        `${rel} must not contain ${what} (found "${hit && hit[0]}"). Training answers are the fixed option buttons only.`
      );
    }
  });
}

test('the answer buttons still submit the option id of the question', () => {
  const table = read(`${GAMES_DIR}/UniversalDynamicTable.jsx`);
  assert.match(table, /className="sp-club-gto-actions"/);
  assert.match(table, /handleAnswerWithGrouping\(/);
});
