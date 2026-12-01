// The Poker Near Me directory health page means the published snapshot stayed
// behind the live directory, not that a listing release was in flight.
//
// Reliability incident 997045a4 (2026-12-01): listing migrations at 11:50 and
// 13:04 UTC each opened a release window that ended when the PR carrying the
// refreshed snapshot deployed (#3476, #3478). The 12:35 sample saw 64 newly
// listed ids and the 13:35 sample a disjoint 17; the dispatcher counted the two
// unrelated windows as one condition that failed twice and paged CRITICAL. The
// 2026-11-30 page (the same 10 ids drifted hour after hour because the
// committed snapshot predated its migrations, #3464) must still page.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

const HARNESS = `
import importlib.util, json, sys, types
from datetime import datetime, timezone

def stub(name, **attrs):
    module = types.ModuleType(name)
    for key, value in attrs.items():
        setattr(module, key, value)
    sys.modules[name] = module
    return module

stub('apscheduler'); stub('apscheduler.schedulers'); stub('apscheduler.triggers')
stub('apscheduler.schedulers.blocking', BlockingScheduler=type('BlockingScheduler', (), {}))
stub('apscheduler.triggers.cron', CronTrigger=type('CronTrigger', (), {}))
snapshot_holder = {}
class Response:
    status_code = 200
    def __init__(self, payload):
        self._payload = payload
    def json(self):
        return self._payload
stub('requests', get=lambda url, **kwargs: Response(snapshot_holder['payload']))

spec = importlib.util.spec_from_file_location('oc', 'scripts/openclaw-cron-dispatcher.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

def venue(i):
    return {'id': f'v{i}', 'name': f'Room {i}'}

def publish(ids):
    rows = [venue(i) for i in ids]
    snapshot_holder['payload'] = {'venues': rows, 'metadata': {
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'public_count': len(rows),
        'projected_sha256': m._pnm_json_hash(rows),
        'material_sha256': m._pnm_json_hash(m._pnm_canonical_material(rows), sort_keys=True),
    }}

pages = []
m._send_sms = lambda body, **identity: pages.append(body) or True
state = m._pnm_directory_health_state

def sample(live_ids):
    rows = [venue(i) for i in live_ids]
    m._fetch_complete_pnm_directory = lambda: (rows, len(rows), 'test')
    m._pnm_directory_health_job()
    return dict(consec_fail=state['consec_fail'], alert_sent=state['alert_sent'])

results = {}
SCENARIO
print(json.dumps({'results': results, 'pages': pages}))
`;

async function run(scenario) {
  const home = await mkdtemp(join(tmpdir(), 'pnm-drift-'));
  try {
    const out = execFileSync('python3', ['-c', HARNESS.replace('SCENARIO', scenario)], {
      cwd: root,
      env: { ...process.env, HOME: home, SP_LOG_DIR: join(home, 'logs'), OPENCLAW_ALERT_STATE: join(home, 'alert-state.json') },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString();
    return JSON.parse(out.trim().split('\n').pop());
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

const range = (from, to) => `list(range(${from}, ${to}))`;

test('two back-to-back listing releases with disjoint drift do not page (2026-12-01 replay)', async () => {
  const { results, pages } = await run(`
publish(${range(0, 455)})
results['11:35 aligned'] = sample(${range(0, 455)})
results['12:35 64 newly listed'] = sample(${range(0, 519)})
publish(${range(0, 519)})
results['13:35 a disjoint 17 newly listed'] = sample(${range(0, 536)})
publish(${range(0, 536)})
results['14:35 aligned'] = sample(${range(0, 536)})
`);
  assert.deepEqual(results['12:35 64 newly listed'], { consec_fail: 1, alert_sent: false });
  assert.deepEqual(results['13:35 a disjoint 17 newly listed'], { consec_fail: 1, alert_sent: false });
  assert.deepEqual(results['14:35 aligned'], { consec_fail: 0, alert_sent: false });
  assert.deepEqual(pages, []);
});

test('a snapshot that stays behind the same venues pages on the second sample (2026-11-30 replay)', async () => {
  const { results, pages } = await run(`
publish(${range(0, 465)})
results['first'] = sample(${range(10, 465)})
results['second'] = sample(${range(10, 465)})
publish(${range(10, 465)})
results['refreshed'] = sample(${range(10, 465)})
`);
  assert.deepEqual(results.first, { consec_fail: 1, alert_sent: false });
  assert.deepEqual(results.second, { consec_fail: 2, alert_sent: true });
  assert.equal(pages.length >= 1, true);
  assert.ok(pages[0].includes('live/snapshot ID drift 10 (2.15%) exceeds budget'), pages[0]);
  assert.deepEqual(results.refreshed, { consec_fail: 0, alert_sent: false });
});

test('churn that never lets the snapshot catch up still pages', async () => {
  const { results } = await run(`
publish(${range(0, 455)})
results['first'] = sample(${range(0, 470)})
results['second'] = sample(${range(0, 490)})
`);
  assert.deepEqual(results.second, { consec_fail: 2, alert_sent: true });
});

test('a non-drift failure keeps counting even when the drift beside it is new', async () => {
  const { results } = await run(`
publish(${range(0, 455)})
results['first'] = sample(${range(0, 455)} + [])
snapshot_holder['payload']['metadata']['public_count'] = 1
results['bad manifest'] = sample(${range(0, 455)})
results['bad manifest and new drift'] = sample(${range(0, 480)})
`);
  assert.deepEqual(results['bad manifest'], { consec_fail: 1, alert_sent: false });
  assert.deepEqual(results['bad manifest and new drift'], { consec_fail: 2, alert_sent: true });
});
