// LAW (2026-12-18): a game's day is the day the host set.
//
// scheduled_date is a bare date. new Date('2026-12-18') is midnight UTC, which
// is Thursday evening in America, so the manage page, the group page and the
// public page showed a Friday game as Thursday at 6:00 PM, and the group page
// treated it as over (no RSVP buttons) from Thursday evening on. Found by
// e2e/home-games-320.spec.ts. Pages read it through gameClock and gameIsPast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gameIsPast } from '../src/lib/home-games/playerSchedule.mjs';

const root = new URL('../', import.meta.url);

test('the day and time read back as the host wrote them, in every zone', () => {
  const module = new URL('src/lib/home-games/playerSchedule.mjs', root).href;
  const script = `const { gameClock } = await import('${module}');
    const d = gameClock({ scheduled_date: '2026-12-18', start_time: '19:30:00' });
    console.log(d.toLocaleString('en-US', { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));`;
  for (const TZ of ['America/Chicago', 'Pacific/Honolulu', 'UTC', 'Asia/Tokyo']) {
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.match(run.stdout, /^Friday, Dec 18(?:,| at) 7:30\sPM\s*$/, TZ + ': ' + run.stdout + run.stderr);
  }
});

test('a game is over after it starts or finishes, never while it is being played', () => {
  const game = { scheduled_date: '2026-12-18', start_time: '19:00:00', status: 'scheduled' };
  assert.equal(gameIsPast(game, new Date('2026-12-17T20:00:00').getTime()), false, 'the evening before');
  assert.equal(gameIsPast(game, new Date('2026-12-18T12:00:00').getTime()), false, 'noon on game day');
  assert.equal(gameIsPast(game, new Date('2026-12-19T12:00:00').getTime()), true);
  assert.equal(gameIsPast({ ...game, status: 'in_progress' }, new Date('2026-12-19T01:00:00').getTime()), false);
  assert.equal(gameIsPast({ ...game, status: 'completed' }, 0), true);
});

test('no Home Games page puts a bare scheduled_date through new Date()', () => {
  const walk = (dir) => readdirSync(new URL(dir, root)).flatMap((name) => {
    const path = dir + name;
    return statSync(new URL(path, root)).isDirectory() ? walk(path + '/') : /\.(?:jsx?|mjs)$/.test(name) ? [path] : [];
  });
  const files = ['pages/hub/commander/home-games/', 'pages/hub/home-games/', 'pages/home-game/', 'src/components/home-games/'].flatMap(walk);
  assert.ok(files.length > 40, `found ${files.length}`);
  // The hub's "days ahead" filter compares a rough cutoff and shows no date.
  const bad = files.filter((f) => f !== 'pages/hub/commander/home-games/index.js'
    && /new Date\(\s*[\w.?]*\.?scheduled_date\s*\)/.test(readFileSync(new URL(f.replaceAll('[', '%5B').replaceAll(']', '%5D'), root), 'utf8')));
  assert.deepEqual(bad, []);
});
