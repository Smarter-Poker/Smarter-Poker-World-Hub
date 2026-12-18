/**
 * LAW (calculator audit, correction BT): the flop board texture learn guides
 * (/learn/board-textures and /learn/board-textures/[slug]) never claim more
 * than the site computes and never disagree with the board texture analyzer.
 *
 * Why it broke: src/content/learn/boardTextures.js was written as an
 * encyclopedia of typed-in "GTO" c-bet frequencies, sizes, check-raise rates
 * and range-equity splits, maintained separately from
 * src/lib/poker/tools/board-texture-analyzer.mjs. Nothing in this repository
 * produces solver output, so the numbers were invented, and because they
 * were typed separately they drifted from the analyzer (A-5-4 two-tone: guide
 * 38% to 52%, analyzer about 90%).
 *
 * This test re-runs analyzeFlop for every entry and compares the displayed
 * figures against its own reading of the analyzer's numbers, scans every
 * user-facing string in the dataset for GTO / solver claims, and checks that
 * the pages and Markdown read the computed fields and show the label.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  analyzeFlop,
  guidelineLine,
  BOARD_TEXTURE_GUIDELINE_LABEL,
} from '../src/lib/poker/tools/board-texture-analyzer.mjs';
import { rankCards, parseCardList } from '../src/lib/poker/tools/exactShowdown.mjs';
import {
  BOARD_TEXTURES,
  hitProbabilityPct,
  renderBoardTexturesIndexMarkdown,
  renderBoardTextureDetailMarkdown,
} from '../src/content/learn/boardTextures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const BANNED = /\bGTO\b|solver/i;
/** The analyzer's own label names what the figure is NOT; strip it before scanning. */
const stripLabel = (s) => s.split(BOARD_TEXTURE_GUIDELINE_LABEL).join('');

function userStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => userStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => userStrings(v, out));
  return out;
}

test('there are at least 12 board texture guides, each with a readable analyzer board', () => {
  assert.ok(BOARD_TEXTURES.length >= 12, `expected at least 12 entries, found ${BOARD_TEXTURES.length}`);
  for (const b of BOARD_TEXTURES) {
    const a = analyzeFlop(b.analyzerQuery);
    assert.equal(a.valid, true, `${b.slug}: analyzerQuery ${b.analyzerQuery} must parse`);
    const example = parseCardList(b.exampleBoard).cards.slice().sort((x, y) => x - y);
    assert.deepEqual(example, a.cards.slice().sort((x, y) => x - y), `${b.slug}: exampleBoard and analyzerQuery are the same three cards`);
  }
});

test('every displayed c-bet frequency and size equals what the analyzer produces for that board', () => {
  for (const b of BOARD_TEXTURES) {
    const a = analyzeFlop(b.analyzerQuery);
    assert.equal(b.cbetGuidelineLabel, BOARD_TEXTURE_GUIDELINE_LABEL, `${b.slug}: label`);
    assert.equal(b.cbetGuideline, guidelineLine(a), `${b.slug}: guideline line`);
    assert.equal(b.cbetCheckPct, a.checkPct, `${b.slug}: check`);
    assert.equal(b.cbetSmallBetPct, a.smallBetPct, `${b.slug}: small`);
    assert.equal(b.cbetBigBetPct, a.bigBetPct, `${b.slug}: big`);
    assert.equal(b.cbetTotalBetPct, a.smallBetPct + a.bigBetPct, `${b.slug}: total`);
    // Independent reading of the displayed text: it carries the analyzer's numbers and no others.
    assert.equal(b.cbetFrequency, `About ${a.smallBetPct + a.bigBetPct}% Bet, ${a.checkPct}% Check`, `${b.slug}: frequency text`);
    const sizeWord = a.smallBetPct > a.bigBetPct ? 'Mostly Small' : a.bigBetPct > a.smallBetPct ? 'Mostly Big' : 'Even Split';
    assert.ok(b.cbetSize.startsWith(sizeWord), `${b.slug}: size "${b.cbetSize}" must start with ${sizeWord}`);
    const sizeNumbers = (b.cbetSize.match(/\d+(?=%)/g) || []).map(Number).sort((x, y) => x - y);
    assert.deepEqual(sizeNumbers, [a.smallBetPct, a.bigBetPct].sort((x, y) => x - y), `${b.slug}: size numbers`);
  }
});

test('the typed-in solver fields are gone', () => {
  for (const b of BOARD_TEXTURES) {
    for (const key of ['gtoCbetFreq', 'optimalCbetSize', 'checkRaiseFreq']) {
      assert.equal(key in b, false, `${b.slug} still carries ${key}`);
    }
  }
  const src = read('src/content/learn/boardTextures.js');
  assert.doesNotMatch(src, /gtoCbetFreq|optimalCbetSize|checkRaiseFreq/);
});

test('no user-facing string in the dataset claims GTO or solver output, and none carries an invented equity split', () => {
  for (const b of BOARD_TEXTURES) {
    for (const s of userStrings(b)) {
      assert.doesNotMatch(stripLabel(s), BANNED, `${b.slug}: "${s.slice(0, 120)}"`);
      assert.doesNotMatch(s, /\d+% To \d+% (Overpair )?Equity|Retains Over \d+% Equity/i, `${b.slug}: invented equity split in "${s.slice(0, 120)}"`);
    }
  }
  for (const md of [renderBoardTexturesIndexMarkdown(), ...BOARD_TEXTURES.map((b) => renderBoardTextureDetailMarkdown(b))]) {
    assert.doesNotMatch(stripLabel(md), BANNED);
    assert.ok(md.includes(BOARD_TEXTURE_GUIDELINE_LABEL), 'markdown carries the guideline label');
  }
});

test('the guide pages read the computed fields and show the guideline label', () => {
  const index = read('pages/learn/board-textures/index.js');
  const detail = read('pages/learn/board-textures/[slug].js');
  for (const src of [index, detail]) {
    assert.doesNotMatch(src, /gtoCbetFreq|optimalCbetSize|checkRaiseFreq/);
    assert.match(src, /cbetFrequency/);
    assert.match(src, /BOARD_TEXTURE_GUIDES_METHOD_LINE/);
    assert.doesNotMatch(src, /\bGTO\b/);
    assert.doesNotMatch(src, /variant="solver-matrix"/);
  }
  assert.match(index, /BOARD_TEXTURE_GUIDELINE_LABEL/);
  assert.match(detail, /cbetGuidelineLabel/);
  for (const consumer of ['pages/api/hub-tool-markdown.js', 'pages/search.js']) {
    assert.doesNotMatch(read(consumer), /\.gtoCbetFreq|\.optimalCbetSize|\.checkRaiseFreq/, consumer);
  }
});

test('the board facts quoted in the prose are exact', () => {
  // Two-card hit rate, counted directly.
  let miss = 0;
  let total = 0;
  for (let i = 0; i < 47; i++) for (let j = i + 1; j < 47; j++) { total++; if (i >= 6 && j >= 6) miss++; }
  assert.equal(hitProbabilityPct(6, 47, 2), Math.round((1 - miss / total) * 1000) / 10);
  assert.equal(hitProbabilityPct(6, 47, 2), 24.1);

  const k72 = BOARD_TEXTURES.find((b) => b.slug === 'king-high-disconnected-dry');
  assert.equal(analyzeFlop('Ks7h2d').madeStraightPct, 0);
  assert.match(k72.summary, /No Two Hole Cards Make A Straight \(0% Of The 1,176/);

  const mono = BOARD_TEXTURES.find((b) => b.slug === 'monotone-single-suit-flop');
  assert.ok(mono.faqs[0].a.includes(`${analyzeFlop('Ks9s4s').madeFlushPct}%`));
  assert.equal(analyzeFlop('Ks9s4s').madeFlushPct, Math.round((45 / 1176) * 1000) / 10);

  // Trips-on-board showdown claims, judged by the exact evaluator.
  const score = (s) => rankCards(parseCardList(s).cards);
  assert.ok(score('8s 8h 8d Js 4c 2h 2d') > score('8s 8h 8d Js 4c Ah Kd'), '22 beats AK on 8-8-8-J-4');
  assert.ok(score('8s 8h 8d Ks 4c Kh Jd') > score('8s 8h 8d Ks 4c 5h 5d'), 'KJ beats 55 on 8-8-8-K-4');
  // 7-4-4-7: one seven (sevens full) beats one four (fours full); 88 is two pair.
  assert.ok(score('7s 4h 4d 7c 7d Ah') > score('7s 4h 4d 7c 4c Ah'));
  assert.ok(score('7s 4h 4d 7c 4c Ah') > score('7s 4h 4d 7c 8c 8h'));
  assert.equal(52 / 22100 < 0.00236 && 52 / 22100 > 0.00235, true);
});

test('the BT correction is recorded and points at this guard', async () => {
  const records = (await import('../src/content/corrections/BT.mjs')).default;
  assert.ok(records.length >= 1);
  for (const c of records) {
    assert.equal(c.guard, '__tests__/board-texture-guides-match-the-analyzer.law.test.mjs');
    assert.ok(c.affected.includes('/learn/board-textures'));
    assert.ok(c.affected.includes('/tools/board-texture-analyzer'));
    for (const field of ['id', 'date', 'title', 'whatWasWrong', 'whatItSaysNow']) assert.ok(c[field], field);
  }
});
