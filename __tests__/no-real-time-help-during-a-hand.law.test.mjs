/**
 * LAW: Smarter.Poker gives no help during a hand (2026-12-23).
 *
 * What broke: /hub/poker-brain captured a running PokerBros table from the
 * screen, read the cards, and asked POST /api/poker-brain/decide for a play
 * while the hand was live. It was launched from /pokerbrain and from the horse
 * operator console, and the AI coach page's plain-text twin linked it, while
 * the same page told players real-time help is against the rules.
 *
 * Why it lasted: it was built as an operator tool, marked noindex, and nothing
 * tied "is this fair play" to the code. Hiding the button would have left the
 * route answering, so the capture code, the route and the launchers are gone.
 *
 * Screen SHARING in video calls (LiveKit) is not this and stays.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeHand, analyzeSession } from '../src/lib/poker-brain/session-audit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sources = ['pages', 'src'].flatMap((dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
  .map((f) => path.join(dir, String(f)))
  .filter((f) => /\.(js|jsx|mjs|cjs|ts|tsx)$/.test(f)));

test('no page or component captures the screen to read a table', () => {
  const hits = sources.filter((f) => /getDisplayMedia/.test(read(f)));
  assert.deepEqual(hits, []);
});

test('the live advice route, its capture code and its launchers are gone', () => {
  for (const rel of ['pages/api/poker-brain/decide.js', 'pages/api/poker-brain/calibration.js', 'pages/hub/poker-brain.js', 'src/components/poker-brain']) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, rel);
  }
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'src/lib/poker-brain')), ['session-audit.js'], 'only finished-hand review remains');
  const hits = sources.filter((f) => /poker-brain\/decide|PokerBrainLaunchButton|poker-brain\/HUD/.test(read(f)));
  assert.deepEqual(hits, []);
});

test('no route hands the horse decision engine to a player outside our own tables and training', () => {
  const allowed = [/^pages\/api\/poker\//, /^pages\/api\/club-arena\//, /^pages\/api\/training\//];
  const hits = sources.filter((f) => f.startsWith('pages/api/')
    && /poker-engine\/(brain|HorsePokerBrain)/.test(read(f)) && !allowed.some((re) => re.test(f)));
  assert.deepEqual(hits, []);
});

test('no page sells real-time advice', () => {
  const hits = sources.filter((f) => /real-?time (advice|assistance|gto recommendations?)\b/i.test(
    read(f).split('\n').filter((l) => !/prohibit|against the rules|banned?|never|not |illegal|RTA/i.test(l)).join('\n')));
  assert.deepEqual(hits, []);
});

test('the old address opens finished-hand review, which still works', () => {
  assert.match(read('next.config.js'), /source: '\/hub\/poker-brain', destination: '\/pokerbrain', permanent: true/);
  const page = read('pages/pokerbrain.js');
  assert.match(page, /Poker Brain Does Not Give Advice During A Hand/);
  assert.match(page, /href="\/hub\/training\/hand-history-upload"/);
  const hand = { handId: 'h', position: 'BTN', gameType: 'nlhe', bigBlind: 2, holeCards: [], finalBoard: [], streetDecisions: { flop: { action: 'FOLD', equity: 60, potOdds: 30, confidence: 70 } } };
  assert.ok(analyzeHand(hand).mistakes.length > 0, 'a finished hand is still graded');
  assert.equal(typeof analyzeSession([hand]).overallScore, 'number');
});
