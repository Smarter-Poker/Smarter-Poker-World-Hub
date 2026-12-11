/**
 * The clip frame check before release (scripts/ci/check-academy-clips.mjs).
 *
 * The Course 1 renderer's table scenes are pictures of real chip counts, so
 * their numbers must add up: every seat's chips behind, bet in front and chips
 * already in the pot equal its starting stack, and the pot is the sum of what
 * went in. On 2026-12-10 a small blind shipped drawn as 197 behind against a
 * 199 that the narration implied; this check would have refused it. It also
 * pins that every listed clip has its poster and its real length, and that the
 * Academy gate decodes every clip end to end when a clip or its script changes.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COURSE1_CLIP_SCRIPTS } from '../scripts/academy-video/course1ClipScripts.mjs';
import {
  allTableSceneProblems, tableSceneProblems, tableSceneCount, clipListProblems, academyMp4s, decodeProblems,
  allScreenProblems, screenCheckCount,
} from '../scripts/ci/check-academy-clips.mjs';
import {
  bestScore, categoryOf, compareScores, handsVisualProblems, matrixHandName, screenProblems, sumProblems,
} from '../scripts/academy-video/course1ClipChecks.mjs';

const table = (seats, extra = {}) => ({ frames: [{ step: 'Spot', cues: ['x'], visuals: [{ type: 'table', seats, ...extra }] }] });

test('every Course 1 table scene adds up: stacks, bets, pot and labels', () => {
  assert.ok(tableSceneCount() >= 7, 'the check found the table scenes to check');
  assert.deepEqual(allTableSceneProblems(), []);
});

test('the check refuses a stack that does not match its bet, a wrong pot and a wrong label', () => {
  // The 2026-12-10 bug: a small blind with 1 in front drawn as 197 behind.
  const sb197 = table([
    { tag: 'SB', chips: 197, bet: 1 },
    { tag: 'BB', chips: 198, bet: 2 },
  ], { pot: 'Pot: 3 Chips' });
  assert.match(tableSceneProblems('t', sb197).join('\n'), /seat SB: 197 behind \+ 1 in front \+ 0 in the pot = 198, but the seat started with 200/);

  const consistent = table([{ tag: 'SB', chips: 199, bet: 1 }, { tag: 'BB', chips: 198, bet: 2 }], { pot: 'Pot: 3 Chips' });
  assert.deepEqual(tableSceneProblems('t', consistent), []);

  const wrongPot = table([{ tag: 'SB', chips: 199, bet: 1 }, { tag: 'BB', chips: 198, bet: 2 }], { pot: 'Pot: 4 Chips' });
  assert.match(tableSceneProblems('t', wrongPot).join(), /the pot says 4 but .* add up to 3/);

  const folded = table([{ tag: 'SB', chips: 199, inPot: 1, folded: true }, { tag: 'BTN', chips: 194, bet: 6 }], { pot: 'Pot: 7 Chips', note: 'Facing A Bet Of 6' });
  assert.deepEqual(tableSceneProblems('t', folded), [], 'a folded blind counts in the pot');

  const dead = table([{ tag: 'BB', chips: 192, inPot: 8 }], { pot: 'Pot: 9 Chips', dead: 1 });
  assert.deepEqual(tableSceneProblems('t', dead), []);

  const label = table([{ tag: 'BTN', chips: 194, bet: 6, action: 'Raise To 8' }]);
  assert.match(tableSceneProblems('t', label).join(), /says "Raise To 8" but 6 chips are in front/);

  const facing = table([{ tag: 'BB', hero: true, chips: 198, bet: 2 }, { tag: 'BTN', chips: 196, bet: 4 }], { note: 'Facing A Bet Of 6' });
  assert.match(tableSceneProblems('t', facing).join(), /no opponent has 6 chips in front/);

  const ownStart = table([{ tag: 'BTN', chips: 90, bet: 10, start: 100 }]);
  assert.deepEqual(tableSceneProblems('t', ownStart), [], 'a seat may start with its own stack');

  const fraction = table([{ tag: 'BTN', chips: 199.5, bet: 0.5 }]);
  assert.match(tableSceneProblems('t', fraction).join(), /whole number/);
});

test('every sum, showdown, chart mark and card the scripts put on screen is right', () => {
  const counted = screenCheckCount();
  assert.ok(counted.sums >= 30 && counted.hands >= 50, `the check found sums and hands to judge (${counted.sums}, ${counted.hands})`);
  assert.ok(tableSceneCount() >= 24, 'and the table scenes of the clips moved in-house');
  assert.deepEqual(allScreenProblems(), []);
});

test('the check refuses a wrong sum written on screen', () => {
  assert.deepEqual(sumProblems('t', '20 / 60 = 33.3%'), []);
  assert.deepEqual(sumProblems('t', 'Main Pot: 10 + 10 + 10 = 30'), []);
  assert.deepEqual(sumProblems('t', '3 Reds: 3 x 5 = 15'), []);
  assert.deepEqual(sumProblems('t', '15,000 / 1,500 = 10 Big Blinds'), []);
  assert.deepEqual(sumProblems('t', '9 x 2 = 18%'), []);
  assert.deepEqual(sumProblems('t', '7.5 + 2.5 = 10 Big Blinds'), []);
  assert.deepEqual(sumProblems('t', 'Back To You: 50 - 30 = 20'), []);
  assert.deepEqual(sumProblems('t', '3 x 5 + 2 x 1 = 17'), [], 'multiplication before addition');
  assert.deepEqual(sumProblems('t', 'Blinds In A 1/2 Game'), [], 'stakes are not a sum');
  assert.match(sumProblems('t', '20 / 60 = 26%').join(), /"20 \/ 60 = 26%" is wrong, 20 \/ 60 is 33\.333%/);
  assert.match(sumProblems('t', '25 + 15 + 4 = 45').join(), /is wrong, 25 \+ 15 \+ 4 is 44/);
  assert.match(sumProblems('t', '12 x 2 = 26%').join(), /is wrong/);
  assert.match(sumProblems('t', 'Side Pot: 20 + 20 = 30').join(), /is wrong/);
  // A wrong sum anywhere a visual prints text is found: a tile, a list row, a formula line, a table note.
  const script = (visual) => ({ frames: [{ step: 'Spot', cues: ['x'], visuals: [visual] }] });
  assert.match(screenProblems('t', script({ type: 'tiles', items: [{ label: 'Outs', value: '9 + 3 = 13 Outs' }] })).join(), /t frame 1 \(Spot\): "9 \+ 3 = 13" is wrong/);
  assert.match(screenProblems('t', script({ type: 'formula', lines: ['30 / 90 = 30%'] })).join(), /is wrong/);
  assert.match(screenProblems('t', script({ type: 'list', items: ['25 - 5 = 15'] })).join(), /is wrong/);
  assert.match(screenProblems('t', script({ type: 'table', note: 'SPR: 40 / 20 = 3', seats: [] })).join(), /is wrong/);
});

test('the check judges every showdown from its cards: the hand named and the winner marked', () => {
  assert.equal(categoryOf(bestScore(['As', 'Kd', 'Ah', '7c', '2d', '4s', '9h'])), 'One Pair');
  assert.equal(categoryOf(bestScore(['Ad', '2c', '3h', '4s', '5d'])), 'Straight', 'the ace plays low in the wheel');
  assert.equal(categoryOf(bestScore(['Qd', 'Kc', 'Ah', '2s', '3d'])), 'High Card', 'a straight never wraps around');
  assert.equal(categoryOf(bestScore(['Th', 'Jh', 'Qh', 'Kh', 'Ah'])), 'Royal Flush');
  assert.ok(compareScores(bestScore(['Ah', 'Jh', '8h', '4h', '2h']), bestScore(['5d', '6c', '7d', '8s', '9c'])) > 0, 'a flush beats a straight');
  assert.ok(compareScores(bestScore(['Ad', 'Qs', 'Kh', 'Kc', '7d', '5s', '2c']), bestScore(['Ac', 'Js', 'Kh', 'Kc', '7d', '5s', '2c'])) > 0, 'the next card breaks the tie');
  assert.equal(compareScores(bestScore(['9s', '8s', 'Td', 'Jc', 'Qh', 'Ks', 'Ad']), bestScore(['6h', '4c', 'Td', 'Jc', 'Qh', 'Ks', 'Ad'])), 0, 'both play the board');
  const board = ['Ah', '7c', '2d', '4s', '9h'];
  const showdown = (rows) => ({ type: 'hands', board, rows: [{ label: 'The Board', cards: board, isBoard: true }, ...rows] });
  const right = showdown([
    { label: 'You', cards: ['As', 'Kd'], makes: 'One Pair', wins: true },
    { label: 'Small Blind', cards: ['5s', '5c'], makes: 'One Pair', wins: false },
  ]);
  assert.deepEqual(handsVisualProblems('t', right), []);
  const wrongWinner = showdown([
    { label: 'You', cards: ['As', 'Kd'], makes: 'One Pair', wins: false },
    { label: 'Small Blind', cards: ['5s', '5c'], makes: 'One Pair', wins: true },
  ]);
  assert.match(handsVisualProblems('t', wrongWinner).join('\n'), /"You": has the best hand but is not marked the winner[\s\S]*"Small Blind": is marked the winner but does not have the best hand/);
  const wrongName = showdown([{ label: 'You', cards: ['As', 'Kd'], makes: 'Two Pair' }]);
  assert.match(handsVisualProblems('t', wrongName).join(), /says Two Pair but the cards make One Pair/);
  const sameCard = showdown([{ label: 'You', cards: ['As', 'Kd'], makes: 'One Pair' }, { label: 'Other', cards: ['As', '5c'], makes: 'One Pair' }]);
  assert.match(handsVisualProblems('t', sameCard).join(), /the same card is dealt twice/);
  const otherBoard = { type: 'hands', board, rows: [{ label: 'The Board', cards: ['Ah', '7c', '2d', '4s', 'Th'], isBoard: true }] };
  assert.match(handsVisualProblems('t', otherBoard).join(), /the board row differs/);
  // A hand named on a card picture is judged too, and a card on a table twice is refused.
  const script = (visual) => ({ frames: [{ step: 'Spot', cues: ['x'], visuals: [visual] }] });
  assert.match(screenProblems('t', script({ type: 'cards', groups: [{ label: 'Five hearts', cards: ['Ah', 'Jh', '8h', '4h', '2d'], makes: 'Flush' }] })).join(), /says Flush but the cards make High Card/);
  assert.match(screenProblems('t', script({ type: 'table', board: ['Ah', '7c', '2d'], seats: [{ heroCards: ['Ah', 'Kd'] }] })).join(), /the same card is on the table twice/);
  assert.match(screenProblems('t', script({ type: 'matrix', mark: [{ hand: 'KJx' }] })).join(), /KJx is not a hand on the chart/);
  assert.equal(matrixHandName(0, 0), 'AA');
  assert.equal(matrixHandName(0, 1), 'AKs', 'suited hands sit above the diagonal');
  assert.equal(matrixHandName(1, 0), 'AKo', 'offsuit hands sit below it');
  assert.equal(matrixHandName(3, 1), 'KJo');
});

test('the frame check and the Academy showdown evaluator agree on every hand the clips draw', async () => {
  // Two independent evaluators: the check's own (course1ClipChecks.mjs) and the one the labs grade with.
  const { evaluateBestHand } = await import('../src/lib/academy/showdownEvaluator.js');
  const category = (name) => String(name).toLowerCase().replace(/[^a-z]/g, '');
  let judged = 0;
  const compare = (cards, where) => {
    const theirs = evaluateBestHand(cards);
    const ours = bestScore(cards);
    assert.equal(category(categoryOf(ours)).replace('onepair', 'pair'), category(theirs.categoryName).replace('onepair', 'pair'), `${where}: ${cards.join(' ')}`);
    judged += 1;
    return { ours, theirs };
  };
  for (const [slug, script] of Object.entries(COURSE1_CLIP_SCRIPTS)) {
    for (const frame of script.frames) for (const v of frame.visuals) {
      if (v.type === 'hands') {
        const rows = v.rows.filter((r) => !r.isBoard && r.cards.length + (v.board || []).length >= 5).map((r) => compare([...r.cards, ...(v.board || [])], `${slug} ${frame.step} ${r.label}`));
        // The two evaluators also rank every pair of hands in a showdown the same way.
        for (const a of rows) for (const b of rows) {
          assert.equal(Math.sign(compareScores(a.ours, b.ours)), Math.sign(a.theirs.score - b.theirs.score), `${slug} ${frame.step}`);
        }
      }
      if (v.type === 'cards') {
        for (const g of v.groups) if (g.cards.length >= 5) compare(g.cards, `${slug} ${frame.step} ${g.label}`);
        if (v.makes) compare(v.groups.flatMap((g) => g.cards), `${slug} ${frame.step}`);
      }
    }
  }
  assert.ok(judged >= 60, `judged ${judged} hands`);
});

test('every listed clip has its MP4, captions and WebP poster, and states its real length', () => {
  assert.deepEqual(clipListProblems(), []);
});

test('the pot label is never drawn under a seat: with a board and a top seat it goes below the board', async () => {
  const { potLabelPlacement } = await import('../scripts/academy-video/renderCourse1Clips.mjs');
  let boardScenes = 0;
  for (const [slug, script] of Object.entries(COURSE1_CLIP_SCRIPTS)) {
    for (const frame of script.frames) for (const v of frame.visuals) if (v.type === 'table' && v.board) {
      boardScenes += 1;
      // Seat layouts with 4 or 6 seats put a seat at the top (270 degrees), right where the label sat.
      if ([4, 6].includes(v.seats.length)) assert.equal(potLabelPlacement(v), 'below-board', `${slug} ${frame.step}`);
    }
  }
  assert.ok(boardScenes >= 2);
  assert.equal(potLabelPlacement({ seats: [{}, {}] }), 'center');
});

test('the scripts it reads are the scripts the renderer draws', () => {
  // The renderer prints s.chips on every seat; a seat without chips would print "undefined Chips".
  for (const [slug, script] of Object.entries(COURSE1_CLIP_SCRIPTS)) {
    for (const frame of script.frames) for (const v of frame.visuals) if (v.type === 'table') {
      for (const s of v.seats) assert.ok(Number.isInteger(s.chips), `${slug} ${frame.step} ${s.tag || s.name} has chips`);
    }
  }
});

test('the decode check runs every Academy MP4 through a full decode and reports a broken one', () => {
  const files = academyMp4s();
  assert.ok(files.length >= 80, `found ${files.length} Academy MP4 files`);
  assert.ok(files.some((f) => f.startsWith('public/academy/foundations/')) && files.some((f) => f.startsWith('public/academy/course2/')));
  // A stand-in decoder: a missing audio stream and a decoder error are both reported.
  const run = (cmd) => {
    if (cmd === 'ffprobe') return JSON.stringify({ streams: [{ codec_type: 'video' }], format: { duration: '1.0' } });
    const err = new Error('exit 1');
    err.stderr = 'Invalid NAL unit size';
    throw err;
  };
  const problems = decodeProblems(files[0], process.cwd(), run);
  assert.ok(problems.some((p) => /no audio stream/.test(p)));
  assert.ok(problems.some((p) => /does not decode \(Invalid NAL unit size\)/.test(p)));
});

test('the Academy gate runs the frame check, and decodes every clip when a clip or clip script changes', () => {
  const gate = readFileSync('.github/workflows/academy-regression-gate.yml', 'utf8');
  assert.match(gate, /__tests__\/academy-clip-frame-check\.test\.mjs/);
  assert.match(gate, /node scripts\/ci\/check-academy-clips\.mjs --decode/);
  assert.match(gate, /public\/academy\/clips\/\|public\/academy\/foundations\/\|public\/academy\/course2\//);
  assert.match(gate, /scripts\/academy-video\//);
  assert.match(gate, /- 'public\/academy\/foundations\/\*\*'/);
  assert.match(gate, /- 'scripts\/ci\/check-academy-clips\.mjs'/);
});

test('when ffmpeg is installed, one real clip decodes cleanly', { skip: !hasFfmpeg() }, () => {
  assert.deepEqual(decodeProblems('public/academy/clips/deal-to-pot.mp4'), []);
});

function hasFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
