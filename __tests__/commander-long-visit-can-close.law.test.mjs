// A COMMANDER VISIT CLOSES HOWEVER LONG IT WAS OPEN, AND A REFUSED SAVE IS AN ALERT (2026-12-24).
//
// One forgotten check-out put a player's average visit over 99.99 hours, the
// most numeric(4,2) holds, and every later check-out of that player was refused.
// The refusals were logged by Commander and reached no alert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';
import { SAVE_WATCH_SOURCE, commanderSaveConditions, watchCommanderSaves } from '../src/lib/ops/commanderSaveWatch.mjs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const FIX = '20261224051048_commander_visit_over_a_hundred_hours_can_close.sql';
const migration = readFileSync(new URL(FIX, dir), 'utf8');
const fixedBody = migration.match(/AS \$function\$([\s\S]*?)\$function\$;/)[1];

// The live objects as read on 2026-12-24: same columns, same function text (the
// migration refuses any other), same triggers.
const LIVE = `
CREATE SCHEMA extensions;
CREATE TABLE public.commander_player_sessions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_id integer, player_id uuid,
  check_in_at timestamptz, check_out_at timestamptz, status text DEFAULT 'active',
  total_time_minutes integer, total_buyin integer);
CREATE TABLE public.commander_player_stats(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_id integer, player_id uuid,
  first_visit date, last_visit date, total_visits integer DEFAULT 0,
  total_hours numeric(10,2) DEFAULT 0, avg_session_hours numeric(4,2) DEFAULT 0,
  longest_session_hours numeric(4,2) DEFAULT 0, total_buyin integer DEFAULT 0,
  total_cashout integer DEFAULT 0, updated_at timestamptz DEFAULT now(), UNIQUE (venue_id, player_id));
CREATE FUNCTION public.calculate_session_duration() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.check_out_at IS NOT NULL AND OLD.check_out_at IS NULL THEN
    NEW.total_time_minutes := EXTRACT(EPOCH FROM (NEW.check_out_at - NEW.check_in_at)) / 60;
    NEW.status := 'completed';
  END IF;
  RETURN NEW;
END;
$f$;
CREATE FUNCTION public.update_player_stats_from_session() RETURNS trigger LANGUAGE plpgsql
SET search_path TO 'public', 'extensions' AS $function$${fixedBody.replace('DECIMAL(10,2)', 'DECIMAL(6,2)')}$function$;
CREATE TRIGGER session_duration_trigger BEFORE UPDATE ON public.commander_player_sessions
  FOR EACH ROW EXECUTE FUNCTION public.calculate_session_duration();
CREATE TRIGGER player_stats_session_trigger AFTER UPDATE ON public.commander_player_sessions
  FOR EACH ROW WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' AND NEW.player_id IS NOT NULL)
  EXECUTE FUNCTION public.update_player_stats_from_session();`;

test('a player whose visit was left open for days can still be checked out', (t) => {
  const bin = [process.env.PHASE6_POSTGRES_BIN, process.env.PG17_BINDIR, '/usr/lib/postgresql/17/bin',
    '/opt/homebrew/opt/postgresql@17/bin'].find((c) => c && existsSync(join(c, 'initdb')));
  if (!bin) {
    if (process.env.CI === 'true') assert.fail('PostgreSQL 17 binaries are required');
    t.skip('Requires local PostgreSQL binaries');
    return;
  }
  const scratch = makeScratchDir('commander-visit-');
  const data = join(scratch, 'data');
  const run = (tool, args, input) => execFileSync(join(bin, tool), args,
    { encoding: 'utf8', env: postgresEnv(), input, stdio: ['pipe', 'pipe', 'pipe'] });
  const sql = (text) => run('psql', ['-h', scratch, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t',
    '-v', 'ON_ERROR_STOP=1'], text).trim();
  let started = false;
  try {
    run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-l', join(scratch, 'log'), '-w', '-o',
      `-c listen_addresses='' -c unix_socket_directories='${scratch}'`, 'start'], { env: postgresEnv(), stdio: 'ignore' });
    started = true;
    sql(LIVE);

    const visit = (player, hours) => sql(`
      WITH v AS (INSERT INTO public.commander_player_sessions(venue_id, player_id, check_in_at)
        VALUES (3711, '00000000-0000-0000-0000-00000000000${player}', now() - interval '${hours} hours') RETURNING id)
      SELECT id FROM v;`);
    const checkOut = (id) => sql(`UPDATE public.commander_player_sessions SET check_out_at = now() WHERE id = '${id}';`);
    const stats = (player) => sql(`SELECT total_visits, total_hours, avg_session_hours, longest_session_hours
      FROM public.commander_player_stats WHERE player_id = '00000000-0000-0000-0000-00000000000${player}';`);

    // The live shape: 274 hours closes, then a visit of a few seconds cannot.
    checkOut(visit(1, 274));
    const short = visit(1, 0);
    assert.throws(() => checkOut(short), /numeric field overflow/, 'the old columns no longer reproduce the fault');

    sql(migration);
    checkOut(short);
    assert.equal(stats(1), '2|274.00|137.00|0.00');
    checkOut(visit(1, 12000));
    assert.equal(stats(1), '3|12274.00|4091.33|12000.00');
    checkOut(visit(2, 4));
    checkOut(visit(2, 2));
    assert.equal(stats(2), '2|6.00|3.00|2.00', 'ordinary visits count as before');

    assert.throws(() => sql(migration), /changed since it was read/, 'an unexpected live function is refused');
  } finally {
    if (started) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('no later migration narrows the hours a visit can hold', () => {
  for (const f of readdirSync(dir).filter((n) => /^\d{14}_.*\.sql$/.test(n) && n > FIX)) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(text, /(?:avg|longest)_session_hours\s+(?:SET\s+DATA\s+)?(?:TYPE\s+)?(?:numeric|decimal)\s*\(\s*[1-9]\s*,/i,
      `${f}: a long visit would be refused again`);
    if (/FUNCTION\s+(?:public\.)?update_player_stats_from_session\s*\(/i.test(text)) {
      assert.doesNotMatch(text, /session_hours\s+(?:DECIMAL|numeric)\s*\(\s*[1-9]\s*,/i, `${f}: a long visit would be refused again`);
    }
  }
});

const NOW = Date.parse('2026-12-24T04:55:00Z');
const refused = (message, code) => ({ venue_id: 3711, created_at: '2026-12-24T04:51:12Z',
  details: { label: 'playerSessionClose:commander_player_sessions.update', code, message } });

function database({ rows = [], open = [], error = null }) {
  const asked = [];
  return { asked, from: (table) => {
    const q = { then: (done) => done({ data: table === 'commander_system_log' ? rows : open,
      error: table === 'commander_system_log' ? error : null }) };
    for (const m of ['select', 'eq', 'gte', 'in', 'order', 'limit']) q[m] = (...args) => { asked.push([table, m, ...args]); return q; };
    return q;
  } };
}

test('a refused Commander save opens one alert, stays one alert, and closes when it stops', async () => {
  const sent = [];
  const record = async (events) => { sent.push(...events); };
  const rows = [refused('numeric field overflow', '22003'), refused('numeric field overflow', '22003')];
  const db = database({ rows });
  await watchCommanderSaves(db, { nowMs: NOW, record });
  assert.ok(db.asked.some((a) => a[1] === 'gte' && a[3] === '2026-12-24T02:55:00.000Z'));
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].source, sent[0].alertname, sent[0].status], [SAVE_WATCH_SOURCE, 'CommanderSaveRefused', 'firing']);
  assert.match(sent[0].payload.summary, /numeric field overflow \(2 in the last 2 hours\)/);
  assert.deepEqual(sent[0].payload.detail.venues, [3711]);

  const open = [{ id: 9, alertname: sent[0].alertname, payload: sent[0].payload }];
  await watchCommanderSaves(database({ rows, open }), { nowMs: NOW, record });
  assert.equal(sent.length, 1, 'a save still failing is not a second alert');
  await watchCommanderSaves(database({ open }), { nowMs: NOW, record });
  assert.deepEqual([sent[1].status, sent[1].payload.resolves_event_ids], ['resolved', [9]]);
});

test('two faults behind one button are two alerts, and an unreadable log is an error', async () => {
  assert.equal(commanderSaveConditions([refused('numeric field overflow', '22003'), refused('no function', '42883')]).length, 2);
  await assert.rejects(watchCommanderSaves(database({ error: { message: 'down' } }), { nowMs: NOW, record: async () => {} }), /commander saves: down/);
});

test('the critical pager runs the watch and fails when it cannot', () => {
  const pager = readFileSync(new URL('../pages/api/cron/critical-pager.js', import.meta.url), 'utf8');
  assert.match(pager, /commanderSaves = await watchCommanderSaves\(sb\)/);
  assert.match(pager, /!commanderSaves\.error/);
});
