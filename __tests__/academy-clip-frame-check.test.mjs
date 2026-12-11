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
} from '../scripts/ci/check-academy-clips.mjs';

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
