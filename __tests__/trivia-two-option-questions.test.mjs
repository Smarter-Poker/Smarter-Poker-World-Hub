import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { resolveTriviaKeyAction } from '../src/lib/trivia/keyboardControlsModel.mjs';
import { auditTriviaQuestionStructure } from '../src/lib/trivia/questionQualityAudit.mjs';

const read = (file) => fs.readFileSync(file, 'utf8');

// HintButtons.jsx is JSX, so its two pure helpers are evaluated from source.
function loadHintHelpers() {
  const source = read('src/components/trivia/HintButtons.jsx');
  const reason = source.match(/export const FIFTY_FIFTY_UNAVAILABLE_REASON = '([^']+)';/);
  const removal = source.match(/export function fiftyFiftyRemovalCount\(optionCount\) \{[\s\S]*?\n\}/);
  const apply = source.match(/export function applyHint\(hintId, question, currentState\) \{[\s\S]*?\n\}\n/);
  assert.ok(reason && removal && apply, 'hint helpers found in HintButtons.jsx');
  const build = new Function(`
    const FIFTY_FIFTY_UNAVAILABLE_REASON = ${JSON.stringify(reason[1])};
    ${removal[0].replace('export ', '')}
    ${apply[0].replace('export ', '')}
    return { FIFTY_FIFTY_UNAVAILABLE_REASON, fiftyFiftyRemovalCount, applyHint };
  `);
  return build();
}

test('50/50 always leaves a wrong answer standing and is unavailable on two answers', () => {
  const { applyHint, fiftyFiftyRemovalCount, FIFTY_FIFTY_UNAVAILABLE_REASON } = loadHintHelpers();
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(fiftyFiftyRemovalCount), [0, 0, 1, 2, 2, 2]);
  assert.equal(fiftyFiftyRemovalCount(undefined), 0);

  for (const correct of [0, 1]) {
    const result = applyHint('fifty_fifty', { options: ['Jam all-in', 'Fold'], correct_index: correct }, { eliminatedOptions: [] });
    assert.equal(result.unavailable, true);
    assert.equal(result.reason, FIFTY_FIFTY_UNAVAILABLE_REASON);
    assert.equal(result.hiddenOptions, undefined, 'nothing is struck on a two-answer question');
  }

  for (let run = 0; run < 50; run += 1) {
    const four = applyHint('fifty_fifty', { options: ['a', 'b', 'c', 'd'], correct_index: 2 }, {});
    assert.equal(four.unavailable, undefined);
    assert.equal(four.hiddenOptions.length, 2);
    assert.ok(!four.hiddenOptions.includes(2));
    const three = applyHint('fifty_fifty', { options: ['a', 'b', 'c'], correct_index: 0 }, {});
    assert.equal(three.hiddenOptions.length, 1);
    assert.ok(!three.hiddenOptions.includes(0));
  }
});

test('the game never charges for or spends a hint that could not act', () => {
  const game = read('src/components/trivia/TriviaGame.jsx');
  const guard = game.indexOf('if (result.unavailable) return;');
  const charge = game.indexOf('setDiamonds(prev => prev - hint.cost);');
  const spend = game.indexOf('setHintsUsed(prev => ({ ...prev, [hint.id]: true }));');
  assert.ok(guard > 0 && charge > guard && spend > guard, 'the unavailable guard runs before the charge and the spend');
  assert.match(game, /optionCount=\{Array\.isArray\(currentQuestion\?\.options\) \? currentQuestion\.options\.length : null\}/);
  const hints = read('src/components/trivia/HintButtons.jsx');
  assert.match(hints, /if \(unavailableReason\(hint\)\) \{\s*showNotice\(unavailableReason\(hint\)\);\s*return;/);
  assert.match(hints, /'Not Available'/);
});

test('keyboard shortcuts reach only the answers a two-answer question has', () => {
  const press = (key) => resolveTriviaKeyAction({ key }, { optionCount: 2, canSelect: true });
  assert.deepEqual(press('1'), { type: 'select', index: 0 });
  assert.deepEqual(press('b'), { type: 'select', index: 1 });
  for (const key of ['3', '4', 'c', 'D']) assert.equal(press(key), null, key);
});

test('every answer surface letters and lists its options from the question itself', () => {
  const surfaces = {
    'src/components/trivia/TriviaGame.jsx': /currentQuestion\.options\.map\(/,
    'src/components/trivia/StrategyTrivia.jsx': /currentQuestion\.options\.map\(/,
    'src/components/trivia/TriviaAnswerOption.jsx': /String\.fromCharCode\(65 \+ index\)/,
    'src/components/trivia/pvp/PvpCompetitiveExperience.jsx': /String\.fromCharCode\(65 \+ index\)/,
    'pages/hub/trivia/tournaments.js': /optionCount: Array\.isArray\(activeQuestion\?\.options\) \? activeQuestion\.options\.length : 0/,
  };
  const files = Object.keys(surfaces);
  assert.ok(files.length > 0);
  for (const file of files) assert.match(read(file), surfaces[file], file);
  // The answer lists are single-column grids: no fixed second column or row
  // that a two-answer question would leave empty.
  for (const [file, selector] of [
    ['src/styles/worlds/trivia-console-play.css', '.trivia-game .options'],
    ['src/styles/worlds/trivia-console-strategy.css', '.strategy-trivia .options'],
  ]) {
    const css = read(file);
    const blocks = [...css.matchAll(new RegExp(`${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`, 'g'))];
    assert.ok(blocks.length > 0, `${selector} found in ${file}`);
    for (const block of blocks) assert.doesNotMatch(block[1], /grid-template-(columns|rows)/, `${file} ${selector}`);
  }
});

test('the pool audit accepts a two-answer question the database accepts', () => {
  const audit = auditTriviaQuestionStructure({
    id: '22222222-2222-4222-8222-222222222222',
    category: 'mtt_situations',
    difficulty: 'medium',
    question: 'Nine-handed tournament, 1 BB big-blind ante. You hold A5s under the gun with 8 BB. Jam or fold?',
    options: ['Jam all-in', 'Fold'],
    correct_index: 0,
    explanation: 'The computed nine-handed first-in chart jams this hand at 8 BB with a big-blind ante in play.',
  });
  assert.ok(!audit.issues.includes('invalid_options_count'));
  assert.ok(!audit.issues.includes('invalid_correct_index'));
});
