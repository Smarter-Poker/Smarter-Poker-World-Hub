/**
 * Someone is told when Poker Near Me stops collecting schedules, and a room
 * that closes or a website that is sold or hacked is caught by the daily read.
 *
 * 2026-12-31: the collectors run on one Mac and only that Mac watched them;
 * WinStar read "24/7" while its room was shut; one club's saved website had
 * become a foreign gambling site.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTOR_LIMIT_MINUTES, collectorStatus } from '../src/lib/poker-near-me/scraperCadence.mjs';
import { getVenueOpenStatus } from '../src/lib/poker-near-me/openNow.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => fs.readFileSync(join(ROOT, path), 'utf8');

test('a collector is stopped only when its last proof of work is past its own limit', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
  for (const [key, limit] of Object.entries(COLLECTOR_LIMIT_MINUTES)) {
    assert.equal(collectorStatus(key, ago(limit), now).status, 'healthy', key);
    assert.equal(collectorStatus(key, ago(limit + 1), now).status, 'stopped', key);
    assert.equal(collectorStatus(key, null, now).status, 'unknown', key);
  }
  // A daily pass sleeps until 24 hours after its start; that is not a fault.
  assert.ok(COLLECTOR_LIMIT_MINUTES.tournaments >= 24 * 60 && COLLECTOR_LIMIT_MINUTES.series >= 2 * 6 * 60);
});

test('the alert is sent once after two checks agree, and once more on recovery', () => {
  const home = mkdtempSync(join(tmpdir(), 'pnm-collectors-'));
  const code = `
import importlib.util, sys, types
mods = {n: types.ModuleType(n) for n in ('requests','apscheduler','apscheduler.schedulers','apscheduler.schedulers.blocking','apscheduler.triggers','apscheduler.triggers.cron')}
mods['apscheduler.schedulers.blocking'].BlockingScheduler = type('B', (), {})
mods['apscheduler.triggers.cron'].CronTrigger = type('C', (), {})
sys.modules.update(mods)
spec = importlib.util.spec_from_file_location('oc', 'scripts/openclaw-cron-dispatcher.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sent = []
m._send_sms = lambda body, **k: sent.append(body) or True
def answer(collectors):
    m.requests.get = lambda *a, **k: types.SimpleNamespace(status_code=200, json=lambda: {'collectors': collectors})
    m._pnm_collectors_job()
ok = {k: {'status': 'healthy', 'minutes_ago': 5} for k in ('tournaments', 'series', 'tours')}
bad = {**ok, 'tournaments': {'status': 'stopped', 'minutes_ago': 1980}}
answer(bad); assert sent == [], sent
answer(None); assert sent == [], 'an unreadable answer proves nothing'
answer(bad); assert len(sent) == 1 and 'tournaments: last worked 33 hours ago' in sent[0], sent
answer(bad); assert len(sent) == 1, sent
answer(ok); assert len(sent) == 2 and 'working again' in sent[1], sent
answer(ok); assert len(sent) == 2, sent
assert m.INTERNAL_JOBS['_internal/pnm-collectors'] is m._pnm_collectors_job
assert any(path == '_internal/pnm-collectors' for path, _ in m.ALL_CRONS)
`;
  execFileSync('python3', ['-c', code], {
    cwd: ROOT, stdio: 'pipe', env: { ...process.env, HOME: home, OPENCLAW_ALERT_STATE: join(home, 'state.json') },
  });
});

test('the public health answer names the collectors and nothing internal', () => {
  assert.match(read('pages/api/poker/scraper-health.js'), /scrapers: health,\n      collectors,/);
  assert.match(read('src/lib/poker-near-me/opsReadAuth.js'), /collectors: Object\.fromEntries/);
});

test('the daily read marks a closed room, and a closed room is never shown as open', () => {
  const daemon = read('scripts/tournament-schedule-daemon.py');
  const label = daemon.match(/CLOSED_ROOM_HOURS = "([^"]+)"/)[1];
  assert.match(daemon, /if pokeratlas_marks_room_closed\(html\):/);
  assert.match(daemon, /run_website_check\(\)/);
  const status = getVenueOpenStatus({ hours: label, timezone: 'America/Chicago' });
  assert.ok(!['open', 'open_24h', 'closing_soon'].includes(status.state));
});
