// 2026-12-10 (W3-C) follow-ups from the W2-D route audit and the anon-key sweep:
//
//   - pages/api/poker/engine/session-stats.js stored self-reported stats as
//     sent, through raw @supabase/supabase-js, with no write limiter. It now
//     uses the patched server client, the write limiter, and bounds every
//     figure before the upsert (still the caller's own row only).
//   - pages/api/video-rights/portal.js returned the RPC's error.message to the
//     caller; it now returns a fixed sentence per refusal class.
//   - geeves/ask, public/live-games (index, [id], nearby), auth/ensure-profile
//     and session-stats fell back to the anon key when the service key was
//     missing; they now fail closed with 503.
//   - .npm-cache-temp/ (604 files) is no longer tracked and is ignored.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = (p) => fs.readFileSync(p, 'utf8');

test('session stats are bounded before they are stored', async () => {
  const { sanitizeSessionStats, validSessionIds } = await import('../src/lib/poker/sessionStatsBounds.mjs');
  const out = sanitizeSessionStats({
    handsPlayed: 1e15, handsWon: 5e15, startingStack: Infinity, currentStack: -50,
    biggestWin: 'NaN', biggestLoss: -2e12, totalPots: -3, vpipCount: 4.7,
    plHistory: Array.from({ length: 5000 }, (_, i) => (i === 4999 ? 1e20 : i)),
    positionWins: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`P${i}`, i])),
    positionTotal: { '<script>': 1, BTN: 3 },
    sessionStart: '2999-01-01T00:00:00Z',
  });
  assert.equal(out.hands_played, 1_000_000);
  assert.equal(out.hands_won, 1_000_000, 'never more wins than hands');
  assert.equal(out.starting_stack, 0, 'Infinity is not a stack');
  assert.equal(out.ending_stack, 0);
  assert.equal(out.biggest_win, 0);
  assert.equal(out.biggest_loss, -1_000_000_000);
  assert.equal(out.total_pots, 0);
  assert.equal(out.vpip_count, 4);
  assert.equal(out.pl_history.length, 2000);
  assert.equal(out.pl_history.at(-1), 1_000_000_000);
  assert.equal(Object.keys(out.position_wins).length, 12);
  assert.deepEqual(out.position_total, { BTN: 3 });
  assert.ok(new Date(out.session_start).getTime() <= Date.now(), 'a session cannot start in the future');
  assert.ok(validSessionIds('3f1c2a9e-0000-4000-8000-000000000000', null));
  assert.ok(!validSessionIds('x'.repeat(65), null));
  assert.ok(!validSessionIds('a b', null));
  assert.ok(!validSessionIds('ok', { $ne: 1 }));
});

test('session-stats uses the patched client, a write limiter and the bounds', () => {
  const src = read('pages/api/poker/engine/session-stats.js');
  assert.doesNotMatch(src, /from '@supabase\/supabase-js'/);
  assert.match(src, /applyRateLimit\(req, res, LIMITS\.write\)/);
  assert.match(src, /\.\.\.sanitizeSessionStats\(stats\)/);
  assert.doesNotMatch(src, /stats\.handsPlayed \|\| 0/);
});

test('the video rights portal never returns the database message', async () => {
  const src = read('pages/api/video-rights/portal.js');
  assert.doesNotMatch(src, /error: result\.error\.message/);
  const { rpcRefusalMessage } = await import('../src/lib/videoRightsRefusal.mjs');
  const leaked = 'duplicate key value violates unique constraint "video_source_claims_pkey"';
  for (const code of ['23505', '42501', 'P0001', undefined]) {
    const msg = rpcRefusalMessage({ code, message: leaked });
    assert.ok(msg && !msg.includes('constraint') && !msg.includes('video_'), msg);
  }
});

test('these service-role routes never fall back to the anon key', () => {
  for (const file of [
    'pages/api/geeves/ask.js',
    'pages/api/public/live-games/index.js',
    'pages/api/public/live-games/[id].js',
    'pages/api/public/live-games/nearby.js',
    'pages/api/auth/ensure-profile.js',
    'pages/api/poker/engine/session-stats.js',
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /SUPABASE_SERVICE_ROLE_KEY\s*\|\|\s*process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY/, file);
    assert.match(src, /if \(!key\) throw new Error\('SUPABASE_SERVICE_ROLE_KEY is not configured'\)/, file);
    assert.match(src, /!process\.env\.SUPABASE_SERVICE_ROLE_KEY\)/, `${file} refuses before any work`);
  }
});

test('the npm cache scratch directory is not tracked', () => {
  const tracked = execFileSync('git', ['ls-files', '.npm-cache-temp'], { encoding: 'utf8' }).trim();
  assert.equal(tracked, '');
  assert.match(read('.gitignore'), /^\.npm-cache-temp\/$/m);
});
