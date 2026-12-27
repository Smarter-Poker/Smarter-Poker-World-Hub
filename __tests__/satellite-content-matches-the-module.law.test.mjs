/**
 * LAW: every satellite seat percentage, calling threshold and bubble factor in
 * a lesson, guide, research page, quiz, newsletter, caption or crawler file is
 * the exact satellite module's output for a stated table.
 *
 * Why this exists: on 2026-12-17 the Satellite Calculator's hand-tuned curve
 * was replaced by exact Malmuth-Harville ICM (src/lib/poker/satelliteIcm.mjs),
 * but the content around it was not re-derived. The Poker IQ Test still said a
 * 98% seat meant a bubble factor that "Exceeds 6.5x" and a call that "Exceeds
 * 86%" (the true floor for that premise is 49 and 98%), a tournament-stage FAQ
 * typed "99%+" for a table it never stated, and the Academy and /learn lessons
 * computed their figures with a second ICM routine nothing compared with the
 * calculator. See docs/changelog/2026-12-17-every-calculator-audited.md.
 *
 * What it does:
 *   1. recomputes every worked example with a brute-force walk written here,
 *      apart from the module;
 *   2. reads the rendered lesson, quiz, FAQ, research page, newsletter spot
 *      and video captions and fails on any satellite number that is not one of
 *      those results;
 *   3. scans the content tree for a typed satellite percentage or bubble
 *      factor that no example produces;
 *   4. keeps the retired claims and the dead hand-tuned component from
 *      returning.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  AA_VS_RANDOM_HAND_PCT,
  ELEVEN_LEFT_TEN_SEATS,
  ELEVEN_LEFT_TEN_SEATS_STACKS,
  FIVE_LEFT_FOUR_SEATS,
  FIVE_LEFT_FOUR_SEATS_STACKS,
  KK_VS_RANDOM_HAND_PCT,
  SATELLITE_IQ_QUESTION,
  SATELLITE_KK_FOLD_FAQ_ANSWER,
  SATELLITE_RESEARCH,
  SIX_LEFT_FIVE_SEATS,
  SIX_LEFT_FIVE_SEATS_STACKS,
  WEEKLY_WIRE_KK_SPOT,
  WEEKLY_WIRE_SEAT_VALUE,
  WEEKLY_WIRE_STACKS_BB,
  publishedSatelliteFigures,
} from '../src/lib/research/satelliteFacts.mjs';
import { C_SAT_NEED_PCT, C_SAT_STACKS, UNIT_C_LESSONS } from '../src/content/academy/course2/unitC.mjs';
import { ALL_COURSE2_QUESTIONS } from '../src/content/academy/course2QuestionBank.server.mjs';
import { LESSONS } from '../src/content/learn/lessons.js';
import { TOURNAMENT_STAGES } from '../src/content/learn/tournamentStages.js';
import { RESEARCH_REPORTS, renderResearchReportMarkdown } from '../src/content/research/reports.js';
import { SPOT_OF_THE_WEEK_CATALOG } from '../src/lib/newsletter/weeklyWireCatalog.mjs';
import { bountyRequiredEquity } from '../src/lib/learn/pokerMath.js';
import { CORRECTIONS } from '../src/content/corrections.mjs';

const GUARD = '__tests__/satellite-content-matches-the-module.law.test.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// ── Independent reference ───────────────────────────────────────────────────
/** Walk every finishing order of the Harville model. Written apart from the module. */
function bruteForceSeat(stacks, seats, hero) {
  let total = 0;
  const walk = (remaining, prob, depth) => {
    if (depth === seats) return;
    const chips = remaining.reduce((sum, i) => sum + stacks[i], 0);
    for (const i of remaining) {
      const p = (prob * stacks[i]) / chips;
      if (i === hero) total += p;
      else walk(remaining.filter((x) => x !== i), p, depth + 1);
    }
  };
  walk(stacks.map((_, i) => i).filter((i) => stacks[i] > 0), 1, 0);
  return stacks[hero] > 0 ? total : 0;
}

/** fold / win / lose seat probability and the two ratios, from the reference. */
function referenceCall(stacks, seats, hero, villain) {
  const risk = Math.min(stacks[hero], stacks[villain]);
  const fold = bruteForceSeat(stacks, seats, hero);
  const won = [...stacks];
  won[hero] += risk;
  won[villain] -= risk;
  const lost = [...stacks];
  lost[hero] -= risk;
  lost[villain] += risk;
  const win = bruteForceSeat(won, seats, hero);
  const lose = bruteForceSeat(lost, seats, hero);
  return { fold, win, lose, required: (fold - lose) / (win - lose), bubbleFactor: (fold - lose) / (win - fold) };
}

const one = (fraction) => `${(fraction * 100).toFixed(1)}%`;
const numbersIn = (text) => [...String(text).matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => Number(m[1]));
const PUBLISHED = publishedSatelliteFigures();
const PUBLISHED_PCT = new Set([...PUBLISHED].filter((f) => f.endsWith('%')).map((f) => Number(f.slice(0, -1))));
const PUBLISHED_FACTORS = new Set([...PUBLISHED].filter((f) => !f.endsWith('%')).map(Number));

function assertExample(example, stacks, seats, hero, villain, label) {
  const ref = referenceCall([...stacks], seats, hero, villain);
  assert.equal(example.seatPct, one(ref.fold), `${label} seat probability`);
  assert.equal(example.ifWinPct, one(ref.win), `${label} seat probability after winning`);
  assert.equal(example.ifLosePct, one(ref.lose), `${label} seat probability after losing`);
  assert.equal(example.requiredEquityPct, one(ref.required), `${label} required equity`);
  assert.equal(example.bubbleFactor, ref.bubbleFactor.toFixed(2), `${label} bubble factor`);
  return ref;
}

test('every worked example equals an independent brute-force walk of the finishing orders', () => {
  assertExample(ELEVEN_LEFT_TEN_SEATS, ELEVEN_LEFT_TEN_SEATS_STACKS, 10, 0, 1, 'eleven left, ten seats');
  assertExample(FIVE_LEFT_FOUR_SEATS, FIVE_LEFT_FOUR_SEATS_STACKS, 4, 0, 2, 'five left, four seats');
  FIVE_LEFT_FOUR_SEATS.probabilities.forEach((p, i) => {
    assert.ok(Math.abs(p - bruteForceSeat([...FIVE_LEFT_FOUR_SEATS_STACKS], 4, i)) < 1e-9);
  });
  assertExample(SIX_LEFT_FIVE_SEATS.midCallsShorter, SIX_LEFT_FIVE_SEATS_STACKS, 5, 2, 3, 'six left, 100k calls 60k');
  SIX_LEFT_FIVE_SEATS.rows.forEach((row, i) => {
    assert.equal(row.seatPct, one(bruteForceSeat([...SIX_LEFT_FIVE_SEATS_STACKS], 5, i)), `six left row ${i}`);
    if (i === 0) {
      assert.equal(row.requiredEquityPct, null);
      return;
    }
    const ref = referenceCall([...SIX_LEFT_FIVE_SEATS_STACKS], 5, i, 0);
    assert.equal(row.requiredEquityPct, one(ref.required), `six left row ${i} required equity`);
    assert.equal(row.bubbleFactor, ref.bubbleFactor.toFixed(2), `six left row ${i} bubble factor`);
  });
  // The three figures from the outside exact-ICM run that exposed the old numbers.
  assert.equal(SIX_LEFT_FIVE_SEATS.rows[2].seatPct, '93.5%');
  assert.equal(SIX_LEFT_FIVE_SEATS.rows[5].seatPct, '56.9%');
  assert.equal(SIX_LEFT_FIVE_SEATS.midCallsShorter.requiredEquityPct, '75.9%');
});

test('the Weekly Wire spot states the reference value of folding, doubling and calling', () => {
  const ref = assertExample(WEEKLY_WIRE_KK_SPOT, WEEKLY_WIRE_STACKS_BB, 10, 0, 1, 'weekly wire');
  const equity = KK_VS_RANDOM_HAND_PCT / 100;
  const cost = Math.round((ref.fold - (equity * ref.win + (1 - equity) * ref.lose)) * WEEKLY_WIRE_SEAT_VALUE);
  assert.equal(WEEKLY_WIRE_KK_SPOT.callCostsDollars, cost);
  assert.equal(WEEKLY_WIRE_KK_SPOT.gainPoints, ((ref.win - ref.fold) * 100).toFixed(1));
  const spot = SPOT_OF_THE_WEEK_CATALOG.find((s) => s.slug === 'satellite-stone-bubble-kk-fold-math-202611');
  assert.ok(spot, 'the satellite Weekly Wire spot exists');
  assert.equal(spot.evSummary, WEEKLY_WIRE_KK_SPOT.evSummary);
  assert.ok(spot.evSummary.includes(`${one(ref.fold)} of the time`));
  assert.ok(spot.evSummary.includes(`$${cost} less than folding`));
  // The situation text names the stacks the example uses.
  for (const bb of ['1.5bb', '2bb', '40bb', '22bb']) assert.ok(spot.situation.includes(bb), `situation names ${bb}`);
  assert.match(read('src/lib/newsletter/weeklyWireCatalog.mjs'), /evSummary: WEEKLY_WIRE_KK_SPOT\.evSummary/);
});

test('a 98% seat against a covering stack never meant "Exceeds 6.5x" or "Exceeds 86%"', () => {
  // The retired Poker IQ Test wording. If folding wins a seat with probability
  // f and the caller is covered (losing busts, so lose = 0) then
  // required = f / win >= f and bubble factor = f / (win - f) >= f / (1 - f).
  const f = 0.98;
  assert.ok(f / 1 >= 0.98);
  assert.ok(Math.abs(f / (1 - f) - 49) < 1e-9);
  // The replacement is a stated table, and its figures are the module's.
  assert.ok(SATELLITE_IQ_QUESTION.question.includes(`Folding Wins A Seat ${ELEVEN_LEFT_TEN_SEATS.seatPct}`));
  assert.ok(SATELLITE_IQ_QUESTION.correctOption.includes(`Calling Needs ${ELEVEN_LEFT_TEN_SEATS.requiredEquityPct}`));
  assert.ok(SATELLITE_IQ_QUESTION.wrongCallOption.includes(`${KK_VS_RANDOM_HAND_PCT}%`));
  for (const text of Object.values(SATELLITE_IQ_QUESTION)) {
    for (const n of numbersIn(text)) assert.ok(PUBLISHED_PCT.has(n), `Poker IQ Test states ${n}% that no example produces`);
    assert.doesNotMatch(text, /\b(GTO|Nash|Solver)\b/);
  }
  const page = read('pages/tools/poker-iq-test.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/research\/satelliteFacts\.mjs'/);
  const block = page.slice(page.indexOf("id: 'icm_bubble'"), page.indexOf("toolHref: '/tools/satellite-calculator'"));
  assert.ok(block.length > 100, 'the satellite question block was found');
  assert.match(block, /question: SATELLITE_IQ_QUESTION\.question/);
  assert.match(block, /SATELLITE_IQ_QUESTION\.correctOption/);
  assert.match(block, /explanation: SATELLITE_IQ_QUESTION\.explanation/);
  assert.doesNotMatch(block, /\d\s?%|\dx\b/, 'no typed percentage or factor in the satellite question');
});

test('the Academy lesson and its graded questions read the exact module on the lesson stacks', () => {
  assert.deepEqual([...C_SAT_STACKS], [...ELEVEN_LEFT_TEN_SEATS_STACKS]);
  assert.equal(C_SAT_NEED_PCT, ELEVEN_LEFT_TEN_SEATS.requiredEquityPct);
  const lesson = UNIT_C_LESSONS['c2-satellites-and-bounties'];
  assert.ok(lesson, 'the satellite lesson exists');
  const text = JSON.stringify(lesson);
  assert.ok(text.includes(`about ${ELEVEN_LEFT_TEN_SEATS.requiredEquityPct} to call`));
  assert.ok(text.includes(`already about ${ELEVEN_LEFT_TEN_SEATS.seatPct}`));
  // The lesson also teaches bounty prices; those come from their own formula.
  const bounty = new Set([bountyRequiredEquity(10000, 11500, 0), bountyRequiredEquity(10000, 11500, 5000)].map((x) => Number((x * 100).toFixed(1))));
  const found = numbersIn(text);
  assert.ok(found.length >= 4, 'the lesson states its figures');
  for (const n of found) assert.ok(PUBLISHED_PCT.has(n) || bounty.has(n), `Academy satellite lesson states ${n}% that nothing computes`);

  const satelliteQuestions = ALL_COURSE2_QUESTIONS.filter((q) => q.category === 'satellites' && /\d/.test(q.explanation));
  assert.ok(satelliteQuestions.length >= 1, 'a graded satellite question with figures exists');
  for (const q of satelliteQuestions) {
    for (const n of numbersIn(q.explanation)) assert.ok(PUBLISHED_PCT.has(n), `${q.id} explanation states ${n}%`);
    const right = q.options.find((o) => o.id === q.correctOptionId);
    for (const n of numbersIn(right.text ?? right.label ?? '')) assert.ok(PUBLISHED_PCT.has(n), `${q.id} correct option states ${n}%`);
  }

  for (const file of ['src/content/academy/course2/unitC.mjs', 'src/content/academy/course2QuestionBank.server.mjs']) {
    const src = read(file);
    assert.match(src, /lib\/poker\/satelliteIcm\.mjs'/, `${file} imports the satellite module`);
    assert.match(src, /solveSatelliteSpot\(\{ stacks: \[\.\.\.C_SAT_STACKS\], seats: 10, heroIndex: 0, villainIndex: 1 \}\)/, file);
    assert.doesNotMatch(src, /new Array\(\d+\)\.fill\(1\)/, `${file}: a flat payout array means satellite math outside the module`);
  }
});

test('the Academy demonstration captions state the lesson figure', () => {
  const sources = [
    ['public/academy/course2/c2-satellite-bounty.vtt', read('public/academy/course2/c2-satellite-bounty.vtt')],
    ['public/academy/course2/c2-satellite-bounty.transcript.json', JSON.parse(read('public/academy/course2/c2-satellite-bounty.transcript.json')).en.join('\n')],
  ];
  const script = read('scripts/academy-video/course2DemoScripts.mjs');
  const start = script.indexOf("'c2-satellite-bounty': [");
  assert.ok(start > 0, 'the demonstration script block was found');
  sources.push(['scripts/academy-video/course2DemoScripts.mjs', script.slice(start, script.indexOf('\n  ],', start))]);
  const bounty = new Set([bountyRequiredEquity(10000, 11500, 0), bountyRequiredEquity(10000, 11500, 5000)].map((x) => Number((x * 100).toFixed(1))));
  for (const [file, text] of sources) {
    const found = numbersIn(text);
    assert.ok(found.length >= 3, `${file} states its figures`);
    assert.ok(found.includes(Number(ELEVEN_LEFT_TEN_SEATS.requiredEquityPct.slice(0, -1))), `${file} states the calling threshold`);
    for (const n of found) assert.ok(PUBLISHED_PCT.has(n) || bounty.has(n), `${file} states ${n}% that nothing computes`);
  }
});

test('the /learn satellite lesson, the tournament-stage FAQ and the research page read the facts module', () => {
  const lesson = LESSONS.find((l) => l.slug === 'satellite-strategy');
  assert.ok(lesson, 'the /learn satellite lesson exists');
  const lessonNumbers = numbersIn(JSON.stringify(lesson));
  assert.ok(lessonNumbers.length >= 8, 'the lesson states its figures');
  for (const n of lessonNumbers) assert.ok(PUBLISHED_PCT.has(n) || n === 50, `/learn satellite lesson states ${n}% that no example produces`);
  const learnSrc = read('src/content/learn/parts/tournaments.js');
  assert.match(learnSrc, /lib\/research\/satelliteFacts\.mjs'/);
  assert.doesNotMatch(learnSrc, /icm(?:Equities|CallThreshold)\(stacks, payouts(?:, 0, 2)?\);\s*\n\s*(?:const flip[^\n]*\n\s*)?return \{\s*\n\s*slug: 'satellite-strategy'/, 'the satellite lesson no longer uses the second ICM routine');

  const stage = TOURNAMENT_STAGES.find((s) => s.faqs.some((f) => /Fold Pocket Kings/.test(f.q)));
  assert.ok(stage, 'the fold-kings FAQ exists');
  const faq = stage.faqs.find((f) => /Fold Pocket Kings/.test(f.q));
  assert.equal(faq.a, SATELLITE_KK_FOLD_FAQ_ANSWER);
  for (const n of numbersIn(faq.a)) assert.ok(PUBLISHED_PCT.has(n), `tournament-stage FAQ states ${n}%`);
  assert.match(read('src/content/learn/tournamentStages.js'), /a: SATELLITE_KK_FOLD_FAQ_ANSWER,/);

  const report = RESEARCH_REPORTS.find((r) => r.slug === 'satellite-tournament-milestone-and-bubble-survival-math-study');
  assert.ok(report, 'the satellite research page exists');
  assert.equal(report.basis, 'computed');
  assert.equal(report.table.rows.length, SIX_LEFT_FIVE_SEATS_STACKS.length);
  assert.deepEqual(report.table.rows, SATELLITE_RESEARCH.table.rows.map((r) => [...r]));
  const body = JSON.stringify([report.summary, report.methodology, report.keyFindings, report.table, report.faq]);
  const reportNumbers = numbersIn(body);
  assert.ok(reportNumbers.length >= 20, 'the research page states its table');
  for (const n of reportNumbers) assert.ok(PUBLISHED_PCT.has(n), `satellite research page states ${n}% that no example produces`);
  for (const m of body.matchAll(/Bubble Factor (\d+(?:\.\d+)?)/g)) assert.ok(PUBLISHED_FACTORS.has(Number(m[1])), `research page bubble factor ${m[1]}`);
  for (const row of report.table.rows.slice(1)) assert.ok(PUBLISHED_FACTORS.has(Number(row[4])), `research table bubble factor ${row[4]}`);
  const md = renderResearchReportMarkdown(report);
  for (const figure of ['93.5%', '56.9%', '75.9%']) assert.ok(md.includes(figure), `research Markdown carries ${figure}`);
  const reportSrc = read('src/content/research/reports.js');
  const block = reportSrc.slice(reportSrc.indexOf("slug: 'satellite-tournament-milestone-and-bubble-survival-math-study'"));
  assert.doesNotMatch(block.slice(0, block.indexOf('\n  },')), /\d\s?%/, 'no typed percentage in the satellite research entry');
  assert.equal(AA_VS_RANDOM_HAND_PCT, 85.2);
});

// ── Content scan ────────────────────────────────────────────────────────────
const SCAN_DIRS = [
  'src/content',
  'src/lib/geevesKB',
  'src/lib/newsletter',
  'src/lib/seo',
  'src/lib/mcp',
  'src/lib/training',
  'src/components/training',
  'src/components/seo',
  'src/data',
  'pages/tools',
  'pages/learn',
  'pages/research',
  'pages/api/ai',
  'pages/api/seo',
  'pages/api/stream',
  'public/.well-known',
  'public/academy/course2',
  'scripts/academy-video',
];
const SCAN_FILES = ['public/llms.txt', 'public/llms-full.txt', 'pages/api/hub-tool-markdown.js', 'pages/feed.xml.js', 'pages/search.js', 'public/embed-sdk.js'];
const SCAN_EXT = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx', '.json', '.md', '.txt', '.vtt']);
// History and the module itself quote the retired figures on purpose.
const SCAN_SKIP = [
  'src/content/corrections/',
  'src/lib/research/satelliteFacts.mjs',
  // Exercise review ledger: fingerprints, no prose.
  'src/lib/training/catalogExerciseReviews.mjs',
  'src/lib/training/catalogExerciseReviews.json',
];
/**
 * Sentences that mention a satellite next to a number about something else.
 * Each entry is [file, exact phrase, reason]; the phrase must still be there.
 */
const NOT_SATELLITE_MATH = [
  ['src/content/guides/internationalMarkets.js', 'Multiway VPIP Exceeds 45%', 'A table-selection note about players seeing the flop, not seat math.'],
  ['src/content/learn/parts/tournaments.js', 'On chips alone that is a 50% decision', 'The chip-EV price of an even-money all-in, stated as the contrast.'],
  ['pages/api/hub-tool-markdown.js', '`ReqEquity_ICM - 50%`', 'The definition of risk premium on the bubble factor tool, a formula and not a result.'],
];

function walk(rel, out) {
  for (const entry of readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.git')) continue;
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) walk(child, out);
    else if (SCAN_EXT.has(path.extname(entry.name))) out.push(child);
  }
  return out;
}

/** Split into sentence-sized pieces without cutting inside "1.5bb" or "56.9%". */
function sentences(text) {
  return text.split(/\r?\n|\\n|(?<=[.!?])\s+(?=[A-Z"'`*\[(])|(?<=[.!?]['"`]),/);
}

function typedSatelliteNumbers(file, text) {
  const hits = [];
  for (const sentence of sentences(text)) {
    if (!/satellite|sat[eé]lite/i.test(sentence)) continue;
    // Computed text arrives through ${...}; only literal digits are "typed".
    const literal = sentence.replace(/\$\{[^}]*\}/g, ' ');
    const allowed = NOT_SATELLITE_MATH.filter(([f, phrase]) => f === file && sentence.includes(phrase));
    let rest = literal;
    for (const [, phrase] of allowed) rest = rest.split(phrase).join(' ');
    for (const m of rest.matchAll(/(\d+(?:\.\d+)?)\s?%/g)) {
      if (!PUBLISHED_PCT.has(Number(m[1]))) hits.push(`${m[1]}% in "${sentence.trim().slice(0, 160)}"`);
    }
    for (const m of rest.matchAll(/Bubble Factor[^.]{0,40}?(\d+(?:\.\d+)?)\s?x\b/gi)) {
      if (!PUBLISHED_FACTORS.has(Number(m[1]))) hits.push(`bubble factor ${m[1]}x in "${sentence.trim().slice(0, 160)}"`);
    }
  }
  return hits;
}

test('no content file states a satellite percentage or bubble factor that the module did not produce', () => {
  const files = [...SCAN_DIRS.flatMap((d) => walk(d, [])), ...SCAN_FILES].filter((f) => !SCAN_SKIP.some((s) => f.startsWith(s)));
  for (const f of SCAN_FILES) assert.ok(existsSync(path.join(root, f)), `${f} moved: update the scan`);
  assert.ok(files.length >= 400, `the scan read only ${files.length} files`);
  let mentions = 0;
  const failures = [];
  for (const file of files) {
    const text = read(file);
    if (!/satellite|sat[eé]lite/i.test(text)) continue;
    mentions += 1;
    for (const hit of typedSatelliteNumbers(file, text)) failures.push(`${file}: ${hit}`);
  }
  assert.ok(mentions >= 40, `only ${mentions} files mention satellites: the scan is not reading the content`);
  assert.deepEqual(failures, [], `typed satellite numbers must come from src/lib/research/satelliteFacts.mjs:\n${failures.join('\n')}`);
  for (const [file, phrase] of NOT_SATELLITE_MATH) assert.ok(read(file).includes(phrase), `allowance for ${file} is stale: "${phrase}"`);
});

test('the scan catches the retired claims when they are put back', () => {
  const retired = [
    'Fold Pocket Kings (KK) Immediately Because Your Satellite Bubble Factor Exceeds 6.5x',
    'When A Satellite Seat Is 98%+ Locked, Additional Chips Have Near-Zero Dollar Value And Required Calling Equity Exceeds 86%, Making KK A Mandatory Fold.',
    'In A Milestone Satellite Where The Top 10 Players All Win Identical $10,000 Seats And 11 Players Remain: If You Are In 3rd Place And Two 2BB Stacks Are All-In, Calling A Covering Stack Shove With KK Is A Mathematical Blunder (You Need 99%+ Equity!).',
    'On A Six-Player Satellite Table Paying Five Seats, A 30,000-Chip Stack Is 15% To 28% To Win A Seat.',
  ];
  for (const claim of retired) assert.ok(typedSatelliteNumbers('pages/tools/example.js', `a: '${claim}',`).length >= 1, claim);
  // And passes a sentence built from the module.
  assert.deepEqual(typedSatelliteNumbers('pages/tools/example.js', SATELLITE_KK_FOLD_FAQ_ANSWER), []);
});

test('the retired wording and the dead hand-tuned calculator stay gone', () => {
  const files = [...SCAN_DIRS.flatMap((d) => walk(d, [])), ...SCAN_FILES].filter((f) => !SCAN_SKIP.some((s) => f.startsWith(s)));
  const retired = [/Bubble Factor Exceeds 6\.5x/i, /Calling Equity Exceeds 86%/i, /You Need 99%\+ Equity/i, /Locks Up A Seat 98% Of The Time/i, /Simplified bubble factor estimation/i];
  for (const file of files) {
    const text = read(file);
    for (const re of retired) assert.doesNotMatch(text, re, `${file} carries retired satellite wording`);
  }
  // src/components/training/BubbleFactorCalc.jsx had no caller and typed
  // satellite bubble factors of 3.0, 1.2 and 2.5.
  assert.equal(existsSync(path.join(root, 'src/components/training/BubbleFactorCalc.jsx')), false);
});

test('each correction is on the public log and names this guard', () => {
  const mine = CORRECTIONS.filter((c) => c.guard === GUARD);
  assert.equal(mine.length, 3);
  const affected = new Set(mine.flatMap((c) => c.affected));
  for (const p of ['/tools/poker-iq-test', '/learn/tournament-stages', '/research/satellite-tournament-milestone-and-bubble-survival-math-study', '/hub/training/academy', '/learn']) {
    assert.ok(affected.has(p), `no correction names ${p}`);
  }
  for (const c of mine) assert.equal(c.date, '2026-12-18');
});
