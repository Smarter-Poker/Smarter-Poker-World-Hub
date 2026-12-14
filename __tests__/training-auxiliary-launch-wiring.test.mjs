import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { reviewedGameId } from '../src/lib/training/trainingReviewCoverage.mjs';
import { TRAINING_LIBRARY, getGameById } from '../src/data/TRAINING_LIBRARY.js';

const ROOT = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
const canonicalGames = new Map(TRAINING_LIBRARY.map((game) => [game.id, game]));

test('Autopilot embeds only canonical games behind one authenticated signed-Arena identity', () => {
  const source = read('pages/hub/training/autopilot.js');
  const ids = [...source.matchAll(/gameId:\s*'([^']+)'/g)].map((match) => match[1]);

  assert.equal(ids.length, 8);
  assert.deepEqual(ids.filter((id) => !canonicalGames.has(id)), []);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(source, /normalizeTrainingSessionConfig/);
  assert.match(source, /initialConfig=\{AUTOPILOT_ARENA_CONFIG\}/);
  assert.match(source, /userId=\{arenaUserId\}/);
  assert.match(source, /setArenaUserId\(user\.id\)/);
  assert.match(source, /sessionId=\{`\$\{autopilotRunId\}-\$\{currentSpotIdx\}`\}/);
  assert.match(source, /gameId=\{activeSpot\.gameId\}/);
  assert.match(source, /gameId === spot\.gameId/);
  assert.doesNotMatch(source, /anon-|gameId\.includes\(|activeSpot\.gameId \|\||onExit=/);
});

test('Quick Warmup pools use canonical IDs and honest labels and one stable authenticated Arena config', () => {
  const source = read('pages/hub/training/quick-warmup.js');
  const poolStart = source.indexOf('function warmupPool');
  const poolEnd = source.indexOf('function selectWarmupGame', poolStart);
  const pools = new Function('reviewedGameId', 'getGameById',
    source.slice(poolStart, poolEnd) + 'return [WARMUP_GAMES, POSITION_GAMES, POSTFLOP_GAMES];');
  const live = pools(reviewedGameId, getGameById);
  assert.deepEqual(live.map(pool => pool.length), [6, 5, 5]);
  for (const pool of live) {
    assert.equal(new Set(pool.map(game => game.id)).size, pool.length);
    for (const game of pool) {
      assert.equal(game, canonicalGames.get(game.id));
      assert.ok(reviewedGameId(game.id));
    }
  }
  assert.deepEqual(pools(id => id === 'cash-002', getGameById).map(pool => pool.map(game => game.id)),
    [['cash-002'], [], ['cash-002']]);
  assert.match(source, /if \(!game\) \{[\s\S]*?return;[\s\S]*?setArenaSessionId/);
  assert.match(source, /normalizeTrainingSessionConfig/);
  assert.match(source, /initialConfig=\{WARMUP_ARENA_CONFIG\}/);
  assert.match(source, /userId=\{arenaUserId\}/);
  assert.match(source, /setArenaUserId\(user\.id\)/);
  assert.match(source, /sessionId=\{arenaSessionId\}/);
  assert.match(source, /gameId=\{selectedGame\.id\}/);
  assert.match(source, /Time Complete - Finish The Signed Arena For Verified Results/);
  assert.doesNotMatch(source, /if \(timeLeft === 0 && phase === 'playing'\)[\s\S]{0,120}setPhase\('results'\)/);
  assert.doesNotMatch(source, /anon-|cash-preflop|cash-bb-defense|cash-cbet|cash-turn-play|onExit=/);
});

test('embedded Arena completion is not immediately overwritten by its paired exit callback', () => {
  const arena = read('src/components/training/GodModeArena.jsx');
  const completionStart = arena.indexOf('onComplete?.({');
  const completionEnd = arena.indexOf('onExit?.();', completionStart);
  assert.ok(completionStart >= 0 && completionEnd > completionStart);

  for (const file of [
    'pages/hub/training/autopilot.js',
    'pages/hub/training/quick-warmup.js',
  ]) {
    assert.doesNotMatch(read(file), /onExit=/, `${file} would overwrite its completion transition`);
  }
});

test('LeaderboardPanel consumes the verified API camelCase contract without inventing Diamonds', () => {
  const source = read('src/components/training/LeaderboardPanel.jsx');

  for (const field of [
    'userId',
    'username',
    'accuracy',
    'sessionsCompleted',
    'questionsCorrect',
    'gtowScoreAvg',
    'bestStreak',
  ]) {
    assert.match(source, new RegExp(`entry\\.${field}\\b`), `${field} is not rendered`);
  }
  assert.match(source, /entries\.map\(\(entry, i\) =>/);
  assert.match(source, /rank=\{entry\.rank\}/);
  assert.match(source, /isCurrentUser=\{Boolean\(userId && entry\.userId === userId\)\}/);
  assert.doesNotMatch(source, /\.sort\(/);
  assert.doesNotMatch(source, /entry\.(?:user_id|display_name|sessions_completed|questions_answered|total_diamonds)/);
  assert.doesNotMatch(source, /diamond/i);
});
