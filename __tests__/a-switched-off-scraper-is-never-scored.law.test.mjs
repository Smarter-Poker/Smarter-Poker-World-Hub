/**
 * A SCRAPER THAT IS SWITCHED OFF ON PURPOSE IS NEVER SCORED (2026-12-26).
 *
 * The Bravo estimator could never publish: it reads observed Bravo history and
 * the Bravo live scraper is off by owner policy. When it was finally stopped,
 * the public health route still expected its heartbeat and went "critical".
 * One list now says what is off; every monitor has to agree with it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DISABLED_SCRAPERS } from '../src/lib/poker-near-me/disabledScrapers.mjs';
import { POKERATLAS_HEALTH } from '../src/lib/poker-near-me/scraperCadence.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

test('the public health route scores no switched-off scraper, and still scores a live one', () => {
  const source = read('pages/api/poker/scraper-health.js');
  const scored = [...source.matchAll(/metricSource: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(scored.includes('pokeratlas'), 'an empty source list would report healthy while watching nothing');
  for (const id of scored) assert.equal(Object.hasOwn(DISABLED_SCRAPERS, id), false, `${id} is switched off`);
});

test('the admin route takes its off list from the shared module', () => {
  const source = read('pages/api/admin/scraper-health.js');
  assert.match(source, /import \{ DISABLED_SCRAPERS \} from '[^']*disabledScrapers\.mjs'/);
  assert.match(source, /hasOwnProperty\.call\(DISABLED_SCRAPERS, id\)/);
  for (const [id, reason] of Object.entries(DISABLED_SCRAPERS)) {
    assert.match(reason, /^Intentionally disabled\./, id);
  }
});

test('the watchdog refuses to run a switched-off scraper instead of restarting it', () => {
  const source = read('scripts/scraper-watchdog.py');
  const refused = /DISALLOWED_WRITER_PLISTS = \(([^)]*)\)/.exec(source)[1];
  for (const label of ['com.smarter-poker.bravo-daemon', 'com.smarter-poker.bravo-simulator']) {
    assert.ok(refused.includes(`'${label}'`), `${label} must be refused`);
    assert.equal(source.split(label).length - 1, 1, `${label} may appear only in the refused list`);
  }
});

test('a PokerAtlas scraper that is on time is never reported as late', () => {
  const daemon = read('scripts/pokeratlas-live-daemon.py');
  const intervalMinutes = Number(/^SCRAPE_INTERVAL = (\d+)/m.exec(daemon)[1]) / 60;
  const sliceMinutes = Number(/^SWEEP_SLICE_BUDGET_MINUTES = (\d+)/m.exec(daemon)[1]);
  // One run, the wait, and the next run; three minutes cover jitter and the save.
  const oldestOnTime = sliceMinutes + intervalMinutes + sliceMinutes + 3;
  assert.ok(POKERATLAS_HEALTH.healthyMinutes > oldestOnTime,
    `${POKERATLAS_HEALTH.healthyMinutes} must exceed ${oldestOnTime}`);
  assert.ok(POKERATLAS_HEALTH.deadMinutes >= 2 * POKERATLAS_HEALTH.healthyMinutes);
  for (const route of ['pages/api/poker/scraper-health.js', 'pages/api/admin/scraper-health.js']) {
    assert.match(read(route), /POKERATLAS_HEALTH/, `${route} must use the shared limits`);
  }
  assert.doesNotMatch(read('pages/api/poker/scraper-health.js'), /(?:healthy|dead)Minutes: \d/);
});

test('importing a host job never touches the real ~/.smarter-poker', () => {
  const home = mkdtempSync(join(tmpdir(), 'host-job-import-'));
  try {
    for (const script of ['scripts/openclaw-cron-dispatcher.py', 'scripts/video_library_to_reels.py']) {
      const env = { ...process.env, HOME: home, TMPDIR: tmpdir(), CRON_SECRET: 'test-only', PYTHONDONTWRITEBYTECODE: '1' };
      delete env.SP_LOG_DIR;
      const run = spawnSync('python3', ['-c', `
import importlib.util, sys, types
class _Any:
    def __init__(self, *a, **k): pass
    def __getattr__(self, name): return _Any()
    def __call__(self, *a, **k): return _Any()
try:
    import apscheduler, requests
except ImportError:
    for name in ('requests', 'apscheduler', 'apscheduler.schedulers', 'apscheduler.schedulers.blocking',
                 'apscheduler.schedulers.background', 'apscheduler.triggers', 'apscheduler.triggers.cron',
                 'apscheduler.events', 'apscheduler.executors', 'apscheduler.executors.pool'):
        m = types.ModuleType(name); m.__path__ = []; m.__getattr__ = lambda n: _Any
        sys.modules[name] = m
spec = importlib.util.spec_from_file_location('imported_job', sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.log.warning('simulated failure')
`, join(root, script)], { encoding: 'utf8', env, timeout: 60000 });
      assert.equal(run.status, 0, `${script}: ${run.stderr.slice(-1500)}`);
      assert.equal(readdirSync(home).includes('.smarter-poker'), false, `${script} wrote to the real home on import`);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
