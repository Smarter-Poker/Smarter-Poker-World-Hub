import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LESSON_SLOTS, lessonHrefForId } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonMetaById } from '../src/content/academy/curriculum.js';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';
import { questionCardTokens } from '../src/lib/training/questionPresentation.mjs';
import { academyMediaFilename } from '../src/content/academy/videoEdition.mjs';
import { safeAcademyMediaUrl } from '../src/lib/academy/lessonVideoPlayer.mjs';

const clips = JSON.parse(readFileSync(new URL('../src/content/academy/lessonVideos.json', import.meta.url)));
test('every game has a self-contained public example with a real Academy clip and transcript', () => {
  const seen = new Set();
  for (const { id } of games) {
    const sample = trainingSampleLesson(id);
    assert.ok(sample, id);
    assert.equal(sample.choices.length, 2);
    assert.equal(new Set(sample.choices).size, 2);
    assert.ok(sample.choices.includes(sample.answer), id);
    assert.ok(sample.facts.length >= 1);
    assert.equal(new Set(sample.facts).size, sample.facts.length, id);
    for (const text of [sample.principle, sample.question, sample.why, ...sample.facts, ...sample.choices]) {
      assert.ok(formatTrainingQuestionPrompt(text).length, id);
    }
    const clip = clips.find(item => item.slug === sample.clipSlug);
    assert.ok(clip && clip.seconds > 0 && clip.transcript.length > 0, id);
    const slot = LESSON_SLOTS.find(item => lessonHrefForId(item.id) === sample.lessonHref);
    assert.ok(slot && clip.topics.includes(slot.topic), id);
    assert.equal(sample.lessonTitle, getLessonMetaById(slot.id).title, id);
    for (const ext of ['vtt', 'mp4', 'webp']) {
      assert.ok(safeAcademyMediaUrl('/academy/clips/' + academyMediaFilename(clip.slug, ext)));
    }
    seen.add(sample.question);
  }
  assert.equal(seen.size, games.length, 'every game teaches its own example');
  assert.equal(trainingSampleLesson('cash-012').clipSlug, 'semi-bluffs-blockers-and-river-reads');
  assert.equal(trainingSampleLesson('adv-006').clipSlug, 'price-a-draw');
  for (const unknown of ['constructor', '__proto__', '', null, 'cash-999']) {
    assert.equal(trainingSampleLesson(unknown), null);
  }
});

test('the first sample teaches the final pot denominator, including the call', () => {
  const sample = trainingSampleLesson('cash-003');
  const [pot, bet, call] = sample.facts.map(fact => Number(fact.match(/\d+/)[0]));
  assert.equal(sample.answer, (call * 100 / (pot + bet + call)) + '%');
  assert.ok(sample.choices.includes((call * 100 / (pot + bet)).toFixed(1) + '%'));
  assert.match(sample.why, /200.*own call/i);
});

test('the sample board uses real card assets, and the Omaha raise includes the call', () => {
  const board = trainingSampleLesson('cash-022').facts.flatMap(fact => questionCardTokens(fact).flatMap(token => token.cards || []));
  assert.deepEqual(board, ['Ks', '8h', '8c']);
  const sample = trainingSampleLesson('cash-005');
  const [pot, bet, call] = sample.facts.map(fact => Number(fact.match(/\d+/)[0]));
  assert.equal(Number(sample.answer), pot + bet + 2 * call);
});

// Compute the answers from the amounts the player actually sees, independently
// of the authored answer. Named fractions, percents and signed gains are read
// in their displayed units. Any new game requires its own independent check.
const calculations = {
  'cash-001': (sb, bb, total) => sb + bb + total + (total - bb),
  'cash-003': (pot, bet, call) => call / (pot + bet + call),
  'cash-004': (bet, calls) => bet * calls / 100,
  'cash-005': (pot, bet, call) => call + (pot + bet + call),
  'cash-009': (hero, rival, blind) => Math.min(hero, rival) / blind,
  'cash-010': (start, spent, blind) => (start - spent) / blind,
  'cash-011': (pot, bet) => pot + 2 * bet,
  'cash-012': (pot, bet) => (pot + bet - 3 * bet) / 4,
  'cash-013': (pot, bet) => bet / pot,
  'cash-014': (bet, raised) => raised - bet,
  'cash-015': (pot, bet) => bet / pot,
  'cash-016': (...stacks) => stacks.length * Math.min(...stacks),
  'cash-017': (pot, pct, cap) => pot - Math.min(cap, pot * pct / 100),
  'cash-018': (bb, total) => total - bb,
  'cash-019': (sb, bb, straddle) => Math.max(sb, bb, straddle),
  'cash-020': (pot, feeA, feeB) => (pot - feeA) - (pot - feeB),
  'cash-021': (bet, check) => 20 * bet / (bet + check),
  'cash-023': (outs, unseen) => outs / unseen,
  'cash-024': pot => pot,
  'cash-025': (pot, bet, fee) => bet / (pot + 2 * bet - fee),
  'mtt-001': (pot, bet) => bet / (pot + 2 * bet),
  'mtt-002': (hero, a, b) => hero / (hero + a + b),
  'mtt-003': (fold, win, lose) => (fold - lose) / (win - lose),
  'mtt-004': (p1, a, p2, b, p3, c) => (a * p1 + b * p2 + c * p3) / 100,
  'mtt-005': (bounty, pct) => bounty * (100 - pct) / 100,
  'mtt-006': (players, seats) => players - seats,
  'mtt-007': (hero, rival, blind) => Math.min(hero, rival) / blind,
  'mtt-008': (stack, sb, bb) => stack / Math.max(sb, bb),
  'mtt-009': (sb, bb, open, raise) => sb + bb + open + raise - raise,
  'mtt-010': (sb, bb, open, call) => sb + bb + open + call,
  'mtt-011': (sb, bb, ante) => sb + bb + ante,
  'mtt-013': (first, next, last) => (next - first) + (last - next),
  'mtt-014': (hero, a, b) => (a * hero / (hero + b) + b * hero / (hero + a)) / (hero + a + b),
  'mtt-015': (first, second) => (first + second) / 2,
  'mtt-016': (short, rival) => 3 * Math.min(short, rival),
  'mtt-017': (bb, ante, raise) => raise - bb,
  'mtt-018': (sb, bb, raise) => raise / (sb + bb + raise),
  'mtt-019': (pot, shove) => shove / (pot + 2 * shove),
  'mtt-020': (solo, shared) => solo + shared / 2,
  'mtt-021': (pot, bet, shove) => pot + bet + shove + (shove - bet),
  'mtt-022': (mins, seconds) => Math.floor(mins * 60 / seconds),
  'mtt-023': (entries, cost, fee, guarantee) => Math.max(0, guarantee - entries * (cost - fee)),
  'mtt-024': pot => [1, 2, 3].reduce(current => current + 2 * (current / 2), pot),
  'mtt-025': (chip, payout) => payout - chip,
  'tournament-prep': (stack, now, later) => stack / later,
  'spins-001': (sb, bb, open) => sb + bb + (open - bb) + open,
  'spins-002': (entry, multiplier, pct) => entry * multiplier * pct / 100,
  'spins-003': (sb, bb) => bb - sb,
  'spins-004': (sb, bb, raise) => raise - bb,
  'spins-005': (stack, before, after) => stack / after,
  'spins-006': (limp, blind, button) => button - blind,
  'spins-007': (first, second) => (first + second) / 100,
  'spins-008': (pot, bet, folds) => ((pot + bet) * folds / 100) - bet,
  'spins-009': (stack, allIn) => stack - allIn,
  'spins-010': (hero, rival, first, second) => (hero * first + rival * second) / (hero + rival),
  'adv-001': (hands, chances, raises) => raises / chances,
  'adv-003': (before, locked) => locked - before,
  'adv-004': () => 4 * 2,
  'adv-005': (bet, check) => bet / (bet + check),
  'adv-006': (pot, bet, eq) => (eq * (pot + bet) - (100 - eq) * bet) / 100,
  'adv-007': (pot, bluff) => (pot - 2 * bluff) / 3,
  'adv-008': (a, eqA, b, eqB) => (a * eqA + b * eqB) / (a + b) / 100,
  'adv-009': (hands, nuts) => nuts / hands,
  'adv-010': (all, blocked) => 1 - blocked / all,
  'adv-011': (pot, a, b) => Math.min(a, b) / pot,
  'adv-012': (pot, bluff) => pot / (pot + bluff),
  'adv-013': () => (4 - 1) * (4 - 2) / 2,
  'adv-014': (pot, pct) => pot * pct / 100,
  'adv-015': (a, n, b, m) => (a + b) / (n + m),
  'adv-016': (pot, bet, before, after) => ((pot * after - bet * (100 - after)) - (pot * before - bet * (100 - before))) / 100,
  'adv-017': (all, nuts) => nuts - Math.min(all, nuts),
  'adv-018': (strong, bluffs) => bluffs / (strong + bluffs),
  'adv-019': (a, b) => Math.abs(a - b),
  'adv-020': (pot, bet, folds, calls) => (pot * folds - bet * calls) / (folds + calls),
  'quiz-gauntlet': (pot, pct, cap) => pot - Math.min(cap, pot * pct / 100),
  'hand-lab': outs => outs / (52 - 2 - 4),
  'bluff-catcher': (pot, bet) => bet / (pot + 2 * bet),
  'mixed-strategy-lab': (lo, hi, start, end) => 1 - (end - start + 1) / (hi - lo + 1),
  'study-group': (hands, bets, copies) => (bets - copies) / (hands - copies),
};

function numericChoice(text) {
  const fractions = { Half: 1 / 2, 'One Third': 1 / 3, 'Two Thirds': 2 / 3, 'One Quarter': 1 / 4, 'Break Even': 0 };
  if (Object.hasOwn(fractions, text)) return fractions[text];
  if (text.endsWith('%')) return Number(text.slice(0, -1)) / 100;
  const [number, divisor = 1] = text.replace('−', '-').split(' / ').map(Number);
  return number / divisor;
}

const concepts = {
  'cash-002': 'Button', 'cash-006': 'Check Back', 'cash-007': '3-Bet',
  'cash-008': '4-Bet', 'cash-022': 'Eight', 'mtt-012': 'Left',
  'final-table-sim': 'Second To First', 'adv-002': 'No',
  'psy-001': 'Step Away', 'psy-002': 'Review As Usual', 'psy-003': 'Odds On Turn',
  'psy-004': 'Bet Size', 'psy-005': 'Current Spot', 'psy-006': 'Ask The Dealer',
  'psy-007': 'No', 'psy-008': 'No', 'psy-009': 'End Session',
  'psy-010': 'Feeling Insulted', 'psy-011': 'Take A Break', 'psy-012': 'Repeated Pattern',
  'psy-013': 'No', 'psy-014': 'Stop', 'psy-015': 'Stop On Time', 'psy-016': 'No',
  'psy-017': 'Stacks And Bets', 'psy-018': 'Three Raises', 'psy-019': 'Current Price',
  'psy-020': 'Leave The Game',
};

test('all teaching examples have independently checked choices and calculations', () => {
  assert.deepEqual(Object.keys({ ...calculations, ...concepts }).sort(), games.map(g => g.id).sort());
  for (const [id, answer] of Object.entries(concepts)) {
    assert.equal(trainingSampleLesson(id).answer, answer, id);
  }
  for (const [id, compute] of Object.entries(calculations)) {
    const { facts, choices, answer } = trainingSampleLesson(id);
    const amounts = (facts.join(' ').match(/\d+(?:\.\d+)?/g) || []).map(Number);
    const expected = compute(...amounts);
    const matches = choices.filter(choice => Math.abs(numericChoice(choice) - expected) < 1e-9);
    assert.deepEqual(matches, [answer], id);
  }
});
