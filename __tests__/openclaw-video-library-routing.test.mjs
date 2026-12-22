import assert from 'node:assert/strict';
import { sharedRunTestFiles } from './helpers/shared-run.mjs';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dispatcher = readFileSync(
  new URL('../scripts/openclaw-cron-dispatcher.py', import.meta.url),
  'utf8',
);
const deployScript = readFileSync(
  new URL('../scripts/deploy-openclaw.sh', import.meta.url),
  'utf8',
);
const deployWorkflow = readFileSync(
  new URL('../.github/workflows/deploy-openclaw.yml', import.meta.url),
  'utf8',
);
const scraperPath = fileURLToPath(
  new URL('../scripts/video_source_registry_ingest.py', import.meta.url),
);
const scraper = readFileSync(scraperPath, 'utf8');
const publisher = readFileSync(
  new URL('../scripts/video_library_to_reels.py', import.meta.url),
  'utf8',
);
const service = readFileSync(
  new URL('../scripts/openclaw.service', import.meta.url),
  'utf8',
);
const dependencyLock = readFileSync(
  new URL('../scripts/openclaw-requirements.lock', import.meta.url),
  'utf8',
);
const recoveryRoute = readFileSync(
  new URL('../pages/api/cron/yt-pipeline-recovery.js', import.meta.url),
  'utf8',
);

const assignmentBlock = name => {
  const match = dispatcher.match(new RegExp(`${name} = \\{([\\s\\S]*?)\\n\\}`));
  assert.ok(match, `${name} must remain a literal registry`);
  return match[1];
};

test('the Video Library Reel bridge always resolves to the deployed publisher script', () => {
  const scriptJobs = assignmentBlock('SCRIPT_JOBS');
  const scriptTargets = assignmentBlock('SCRIPT_JOB_SCRIPTS');
  const workerRoutes = assignmentBlock('WORKERS_PREFERRED');

  assert.match(
    scriptJobs,
    /'\/api\/cron\/video-library-reels':\s*\[\s*'--limit',\s*'750',\s*'--verify',\s*'--verify-platform-supply'\s*\]/,
  );
  assert.match(scriptTargets, /'\/api\/cron\/video-library-reels':\s*REELS_BRIDGE_PY/);
  assert.doesNotMatch(workerRoutes, /\/api\/cron\/video-library-reels/);
  // 2026-09-23 owner decision: the horse-authored workers bridge is never a
  // target for this job, under any path key.
  assert.doesNotMatch(workerRoutes, /'\/cron\/video-library-reels'/);
  assert.match(dispatcher, /^REELS_BRIDGE_PY = _resolve_script\('video_library_to_reels\.py'\)$/m);
  assert.match(dispatcher, /'\/api\/cron\/video-library-reels',\s*dict\(hour=7,\s*minute=0\)/);
  assert.match(publisher, /VERIFICATION_REFRESH_AGE = timedelta\(hours=12\)/);
  assert.match(publisher, /'verification_refresh_hours': int\(/);
  assert.doesNotMatch(publisher, /verification_refresh_days/);
  assert.match(dispatcher, /SCRIPT_WORKER_OVERLAP = sorted\(set\(SCRIPT_JOBS\)\.intersection\(WORKERS_PREFERRED\)\)/);
  assert.match(dispatcher, /if SCRIPT_WORKER_OVERLAP:\s*\n\s*raise RuntimeError/);
});

test('the publisher posts only as a verified non-horse official account behind its own kill switch', () => {
  const code = publisher.split('\n').map(line => line.split('#')[0]).join('\n');
  const section = (start, end) => {
    const from = code.indexOf(start);
    const to = code.indexOf(end, from + start.length);
    assert.ok(from > -1 && to > from, `${start} must precede ${end}`);
    return code.slice(from, to);
  };
  // 2026-09-23 owner decision: the fleet switch is not this publisher's gate.
  // (Docstrings explain why; no string literal may name the table or column.)
  assert.doesNotMatch(code, /['"]content_settings['"]|['"]engine_enabled['"]/);
  const author = section('def get_system_bot_id():', 'def read_publication_controls():');
  assert.match(author, /'video_reels_pipeline_config'/);
  assert.match(author, /'singleton_key': 'eq\.video_library'/);
  assert.match(author, /VIDEO_LIBRARY_BOT_PROFILE_ID/);
  assert.match(author, /'select': 'id,is_horse'/);
  assert.match(author, /\.get\('is_horse'\) is not False/);
  assert.match(author, /'content_authors'/);
  assert.doesNotMatch(author, /return None|order=|'order'/, 'no fallback author and no roster pick');
  // The official account 00000000-0000-0000-0000-000000000001 has no RFC 4122
  // version nibble; the identity check must still accept it.
  assert.match(code, /_UUID_RE = re\.compile\(\s*r'\^\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-/);
  const controls = section('def read_publication_controls():', 'def run_schema_preflight():');
  assert.match(controls, /'video_reels_pipeline_controls'/);
  assert.match(controls, /isinstance\(row\.get\('enabled'\), bool\)/);
  assert.match(publisher, /REQUIRED_PUBLICATION_CONTROLS = frozenset\(\s*\{'video_library_reel_creation', 'video_library_reel_publication'\}/);
  // Order inside a run: runtime self-check, publisher, controls, then any read of work.
  const run = section('def run_bridge(args):', 'def _write_evidence(');
  const order = ['ensure_ytdlp_runtime()', 'get_system_bot_id()', 'read_publication_controls()',
    "controls[key] is True for key in REQUIRED_PUBLICATION_CONTROLS", '_load_existing_publications()'];
  const at = order.map(needle => run.indexOf(needle));
  assert.ok(at.every(index => index > -1), JSON.stringify(at));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the gates must run before any work');
  const preflight = section('def run_schema_preflight():', 'class YtDlpUnavailableError');
  assert.ok(preflight.indexOf('get_system_bot_id()') > -1
    && preflight.indexOf('get_system_bot_id()') < preflight.indexOf("_request('GET', relation"),
  'the preflight checks the publisher before any other read');
  assert.match(preflight, /read_publication_controls\(\)/);
  assert.match(preflight, /'poker_clips': 'video_id,source_url,is_active,oembed_ok,published_at'/);
  assert.match(preflight, /'sports_clips': 'video_id,source_url,created_at'/);
});

test('poker clip supply routes remain wired to their real workers handlers', () => {
  const workerRoutes = assignmentBlock('WORKERS_PREFERRED');

  for (const [dispatcherPath, workerPath] of [
    ['/api/cron/scrape-poker-clips', '/cron/scrape-poker-clips'],
    ['/api/cron/revalidate-poker-clips', '/cron/revalidate-poker-clips'],
    ['/api/cron/content-supply-watchdog', '/cron/content-supply-watchdog'],
  ]) {
    assert.match(
      workerRoutes,
      new RegExp(`'${dispatcherPath}':\\s*'${workerPath}'`),
      `${dispatcherPath} must stay worker-routed`,
    );
  }
});

test('the isolated horse-video Reel producer is scheduled, worker-routed, bounded, and monitored', () => {
  const scriptJobs = assignmentBlock('SCRIPT_JOBS');
  const workerRoutes = assignmentBlock('WORKERS_PREFERRED');
  const criticalJobs = assignmentBlock('CRITICAL_JOBS');
  const criticalRunbooks = assignmentBlock('CRITICAL_RUNBOOKS');

  assert.match(
    dispatcher,
    /'\/api\/cron\/horse-video-reels',\s*dict\(minute=25\)/,
    'the independent video-only fleet scan must run hourly away from the maintenance window',
  );
  assert.match(
    dispatcher,
    /'\/api\/cron\/horse-video-reels':\s*600/,
    'the dispatcher timeout must cover the worker route internal deadline',
  );
  assert.match(
    workerRoutes,
    /'\/api\/cron\/horse-video-reels':\s*'\/cron\/horse-video-reels'/,
  );
  assert.doesNotMatch(scriptJobs, /horse-video-reels/);
  assert.match(criticalJobs, /'\/api\/cron\/horse-video-reels':\s*3/);
  assert.match(criticalRunbooks, /'\/api\/cron\/horse-video-reels':/);
});

test('Video Library script jobs cannot be silently disabled by stale host flags', () => {
  assert.doesNotMatch(dispatcher, /SP_ENABLE_SCRIPT_JOBS/);
  assert.match(dispatcher, /required SCRIPT_JOB source is missing/);
  assert.match(dispatcher, /if not os\.path\.isfile\(script\)/);
  assert.doesNotMatch(dispatcher, /pip[\s\S]{0,80}install/);
});

test('manual Open Claw deploy can dispatch only the exact merged main workflow', () => {
  assert.match(deployScript, /DEPLOY_REF=main/);
  assert.match(deployScript, /branch --show-current\)" = main/);
  assert.match(deployScript, /local main does not match origin\/main/);
  assert.match(deployScript, /gh workflow run deploy-openclaw\.yml/);
  assert.doesNotMatch(deployScript, /\bssh\b|\bscp\b|pip3? install|StrictHostKeyChecking=accept-new/);
});

test('manual publication can request at most three bounded verified backfill batches after promotion', () => {
  assert.match(
    deployWorkflow,
    /description: Verified 500-item Reel publisher batches to run after promotion/,
  );
  assert.match(deployWorkflow, /publisher_backfill_batches:[\s\S]*options:[\s\S]*- '0'[\s\S]*- '1'[\s\S]*- '2'[\s\S]*- '3'/);
  assert.match(
    deployWorkflow,
    /github\.event_name == 'workflow_dispatch' && inputs\.publisher_backfill_batches != '0'/,
  );
  const backfill = deployWorkflow.slice(deployWorkflow.indexOf('- name: Run requested bounded Reel backfill'));
  assert.match(backfill, /test "\$\(sudo readlink "\$current"\)" = "\$release"/);
  assert.match(backfill, /sha256sum --quiet -c release-manifest\.sha256/);
  assert.match(backfill, /case "\$batch_count" in 1\|2\|3\)/);
  assert.match(
    backfill,
    /ssh[\s\\]*-o ServerAliveInterval=30[\s\\]*-o ServerAliveCountMax=60[\s\\]*-o TCPKeepAlive=yes[\s\\]*"\$SSH_USER@\$HOST"/,
  );
  assert.match(backfill, /systemd-run[\s\S]*--wait[\s\S]*--collect/);
  assert.match(backfill, /trap cleanup_active_unit EXIT HUP INT TERM/);
  assert.match(backfill, /systemctl stop "\$active_unit\.service"/);
  assert.match(backfill, /--property=User=openclaw/);
  assert.match(backfill, /--property=EnvironmentFile=\/etc\/openclaw\.env/);
  assert.match(
    backfill,
    /video_library_to_reels\.py"[\s\\]*--limit 500 --failure-verify-limit 0 --verify --release-recovery/,
  );
  assert.match(
    publisher,
    /--failure-verify-limit[\s\S]*Maximum auxiliary embed-failure reports/,
  );
  assert.match(
    dispatcher,
    /'\/api\/cron\/video-library-reels':\s*\[\s*'--limit',\s*'750',\s*'--verify',\s*'--verify-platform-supply'\s*\]/,
    'the manual recovery correction must not reduce the ordinary daily renewal contract',
  );
  assert.match(backfill, /journalctl -u "\$unit\.service"[\s\S]*Publisher results:/);
  assert.match(backfill, /test "\$unit_rc" -eq 0/);
  assert.match(
    backfill,
    /name: Revoke current Reel backfill custody[\s\S]*always\(\)[\s\S]*systemctl stop "\$unit"/,
  );
  assert.doesNotMatch(backfill, /cat \/etc\/openclaw\.env|source \/etc\/openclaw\.env|set -a/);
});

test('manual source-registry proof is exact-release, bounded, supervised, and summarized', () => {
  assert.match(
    deployWorkflow,
    /source_registry_max_sources:[\s\S]*options:[\s\S]*- '0'[\s\S]*- '25'[\s\S]*- '100'/,
  );
  const start = deployWorkflow.indexOf('- name: Run requested bounded source-registry ingestion');
  const end = deployWorkflow.indexOf('- name: Run requested bounded Reel backfill', start);
  assert.ok(start > -1 && end > start);
  const ingestion = deployWorkflow.slice(start, end);
  assert.match(ingestion, /case "\$SOURCE_REGISTRY_MAX_SOURCES" in 25\|100\)/);
  assert.match(ingestion, /test "\$\(sudo readlink "\$current"\)" = "\$release"/);
  assert.match(ingestion, /sha256sum --quiet -c release-manifest\.sha256/);
  assert.match(ingestion, /systemd-run[\s\S]*--wait[\s\S]*--collect/);
  assert.match(ingestion, /--property=RuntimeMaxSec=1200/);
  assert.match(ingestion, /video_source_registry_ingest\.py"[\s\\]*--max-sources "\$max_sources"/);
  assert.match(ingestion, /set \+e[\s\S]*worker_rc=\$\?[\s\S]*set -e/);
  assert.match(ingestion, /reversed\(sys\.stdin\.read\(\)\.splitlines\(\)\)/);
  assert.match(ingestion, /registry ingestion emitted no structured summary/);
  assert.match(ingestion, /payload\.get\('sources_processed', 0\) < 1/);
  assert.match(ingestion, /failed_sources/);
  assert.match(ingestion, /registry ingestion worker exited/);
  assert.match(ingestion, /'candidates', 'qualified', 'inserted', 'duplicates', 'rejected', 'quota_units'/);
  assert.doesNotMatch(ingestion, /cat \/etc\/openclaw\.env|source \/etc\/openclaw\.env|set -a/);
});

test('release recovery verifies the exact Workers poker and sports pools without publishing them directly', () => {
  assert.match(publisher, /PLATFORM_POOL_LIMIT = 1_000/);
  assert.match(publisher, /def _load_platform_supply_rows\(exclude_video_ids=None\):/);
  assert.match(
    publisher,
    /VERIFIER_INCIDENT_START = datetime\(2026, 9, 27, 3, 32, 27, tzinfo=timezone\.utc\)/,
  );
  assert.match(
    publisher,
    /VERIFIER_INCIDENT_END = datetime\(\s*2026, 9, 27, 4, 4, 25, 948844, tzinfo=timezone\.utc\s*\)/,
  );
  assert.match(
    publisher,
    /CANCELLED_RECOVERY_START = datetime\(\s*2026, 9, 27, 4, 54, 42, 529360, tzinfo=timezone\.utc\s*\)/,
  );
  assert.match(
    publisher,
    /CANCELLED_RECOVERY_END = datetime\(\s*2026, 9, 27, 4, 56, 42, 443254, tzinfo=timezone\.utc\s*\)/,
  );
  assert.match(
    publisher,
    /'poker_clips'[\s\S]*\{'is_active': 'eq\.true', 'oembed_ok': 'not\.is\.false'\}[\s\S]*'published_at\.desc\.nullslast'/,
  );
  assert.match(
    publisher,
    /'sports_clips'[\s\S]*'created_at\.desc\.nullslast'/,
  );
  assert.match(publisher, /surface = f'horse_\{lane\}_supply_verifier'/);
  assert.match(publisher, /def _interleave_supply_candidates\(catalog_rows, platform_rows\):/);
  assert.match(publisher, /catalog_quota = max\(1, \(limit \* 8\) \/\/ 15\)/);
  assert.match(publisher, /RELEASE_RECOVERY_SURFACE_PREFIX = 'release_recovery_v2_'/);
  assert.match(
    publisher,
    /str\(row\.get\('verification_status'\) or ''\)\.lower\(\) == 'error'[\s\S]*_in_cancelled_recovery_window\(row\.get\('last_verified_at'\)\)/,
  );
  assert.doesNotMatch(
    publisher,
    /platform_source[\s\S]{0,400}_publish_row\(/,
    'platform-only supply may receive a shared verdict but never impersonate an official library publication',
  );
});

test('manual stale-backfill cleanup is exact-operation scoped and cannot glob unrelated units', () => {
  assert.match(
    deployWorkflow,
    /publisher_backfill_cleanup_operations:[\s\S]*type: string/,
  );
  const cleanupStart = deployWorkflow.indexOf('- name: Stop explicitly identified stale Reel backfill units');
  const runtimeStart = deployWorkflow.indexOf('- name: Verify runtime and prepare release directories');
  assert.ok(cleanupStart >= 0 && runtimeStart > cleanupStart);
  const cleanup = deployWorkflow.slice(cleanupStart, runtimeStart);
  assert.match(cleanup, /re\.fullmatch\(r'\[1-9\]\[0-9\]\*:\[1-9\]\[0-9\]\{0,2\}'/);
  assert.match(cleanup, /openclaw-reels-backfill-\$\{run_id\}-\$\{run_attempt\}-\$\{batch\}\.service/);
  assert.match(cleanup, /for batch in 1 2 3/);
  assert.match(cleanup, /systemctl stop "\$unit"/);
  assert.match(cleanup, /case "\$active_state" in \(''\|inactive\|failed\)/);
  assert.doesNotMatch(cleanup, /openclaw-reels-backfill-\*/);
});

test('Open Claw workflow builds a hash-locked per-SHA release before atomic promotion', () => {
  assert.match(deployWorkflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(deployWorkflow, /webfactory\/ssh-agent@[0-9a-f]{40}/);
  assert.match(deployWorkflow, /ssh-keyscan[^\n]+2>\/dev\/null/);
  assert.match(
    deployWorkflow,
    /EXPECTED_ED25519_FINGERPRINT: SHA256:MnBhnIy9\+ocCKI8Dlg74XgqBIdMK\+M7TNFKMC9OeVyM/,
  );
  assert.match(deployWorkflow, /Hetzner server 127861894/);
  assert.match(deployWorkflow, /test "\$GITHUB_REF" = refs\/heads\/main/);
  assert.match(deployWorkflow, /Open Claw lock requires CPython 3\.10/);
  assert.match(deployWorkflow, /test "\$\(uname -s\)" = Linux/);
  assert.match(deployWorkflow, /test "\$\(uname -m\)" = x86_64/);
  assert.match(deployWorkflow, /Direct Open Claw requirements do not match hash lock/);
  assert.match(deployWorkflow, /\/opt\/openclaw\/releases\/\$\{release_sha\}/);
  assert.match(deployWorkflow, /--only-binary=:all:[\s\\]*--require-hashes/);
  assert.match(deployWorkflow, /release-manifest\.sha256/);
  const bytecodeEnv = deployWorkflow.indexOf('--env PYTHONDONTWRITEBYTECODE=1');
  const bytecodeDirectoryGuard = deployWorkflow.indexOf('-type d -name __pycache__ -print -quit');
  const bytecodeFileGuard = deployWorkflow.indexOf("-name '*.pyc' -o -name '*.pyo'");
  const manifestCreation = deployWorkflow.indexOf('xargs -0 sha256sum > release-manifest.sha256');
  assert.ok(bytecodeEnv >= 0, 'build-container imports must not write Python bytecode');
  assert.ok(bytecodeDirectoryGuard > bytecodeEnv && bytecodeDirectoryGuard < manifestCreation);
  assert.ok(bytecodeFileGuard > bytecodeEnv && bytecodeFileGuard < manifestCreation);
  assert.match(
    deployWorkflow,
    /test "\$\(sudo sha256sum "\$release\/release-manifest\.sha256"[^\n]+" = "\$manifest_hash"/,
  );
  assert.match(deployWorkflow, /trap rollback ERR/);
  assert.match(deployWorkflow, /"\$was_active" = true[^\n]*"\$had_unit" = true/);
  assert.doesNotMatch(deployWorkflow, /"\$was_active" = true[^\n]*"\$had_current" = true/);

  const publisherPreflight = deployWorkflow.indexOf('video_library_to_reels.py" --preflight-only');
  const promotion = deployWorkflow.indexOf('sudo mv -Tf "$next_link" "$current"');
  const unitVerification = deployWorkflow.indexOf('sudo systemd-analyze verify "$unit_upload"');
  assert.ok(publisherPreflight >= 0);
  assert.ok(promotion > publisherPreflight);
  assert.ok(unitVerification > promotion);
  assert.match(deployWorkflow, /invocation_two=".*InvocationID/);
  assert.match(deployWorkflow, /Registered: \$route/);
  assert.doesNotMatch(
    deployWorkflow,
    /(?:cp|mv|install|tee|printf)[^\n]*\/etc\/openclaw\.env/,
  );
});

test('Open Claw validates routing and database without changing operational inbox delivery', () => {
  for (const key of [
    'CRON_SECRET',
    'WORKERS_CRON_SECRET',
    'WORKERS_BASE_URL',
    'DISPATCHER_PRIVATE_IP',
    'DISPATCHER_ROLE',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    assert.match(deployWorkflow, new RegExp(key));
  }
  assert.doesNotMatch(dispatcher, /WORKERS_CRON_SECRET[^\n]*or CRON_SECRET/);
  assert.match(deployWorkflow, /api\/internal\/cron-auth-probe/);
  assert.match(deployWorkflow, /test "\$production_status" = 200/);
  assert.match(deployWorkflow, /cron\/__auth_probe_no_such_route__/);
  assert.match(deployWorkflow, /test "\$workers_status" = 404/);
  assert.match(dispatcher, /any\(character\.isspace\(\) for character in value\)/);
  assert.match(dispatcher, /unsafe quoting characters/);
  assert.match(deployWorkflow, /curl --disable --silent --show-error/);
  assert.match(dispatcher, /BASE_URL \+ '\/api\/internal\/operational-alert'/);
  assert.match(dispatcher, /resp\.json\(\)\.get\('recorded'\) is True/);
  // Operational alerts stay on the committed inbox: Twilio is never a
  // delivery path here. The workflow carries key-scoped delivery credentials
  // into the host env (proved below) and never hands alert keys to credential
  // probes or release preflights.
  assert.doesNotMatch(dispatcher, /api\.twilio\.com|import twilio|from twilio/);
  const probeBlock = deployWorkflow.match(/--unit "openclaw-workers-auth-preflight[\s\S]*?keep_release=true/)?.[0];
  assert.ok(probeBlock, 'credential probe block is missing');
  assert.doesNotMatch(probeBlock, /TWILIO|ADMIN_PHONE/);
  const managedKeySets = [...deployWorkflow.matchAll(/MANAGED_KEYS = \(([^)]*)\)/g)].map(match => match[1]);
  assert.equal(managedKeySets.length, 2);
  for (const keySet of managedKeySets) {
    for (const key of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER', 'ADMIN_PHONE', 'YOUTUBE_DATA_API_KEY']) {
      assert.match(keySet, new RegExp(`'${key}'`));
    }
  }
  for (const key of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER', 'ADMIN_PHONE', 'YOUTUBE_DATA_API_KEY']) {
    assert.equal(deployWorkflow.match(new RegExp(`secrets\\.${key}\\b`, 'g'))?.length, 1, key);
  }
  for (const hostManaged of ['CRON_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'WORKERS_BASE_URL']) {
    assert.doesNotMatch(deployWorkflow.split('\n  native-reels:\n')[0], new RegExp(`secrets\\.${hostManaged}\\b`), hostManaged);
  }
  assert.doesNotMatch(dispatcher, /DISPATCHER_ROLE\s*=\s*os\.environ\.get\([^\n]+\.lower\(\)/);
  assert.match(dispatcher, /\('WORKERS_BASE_URL', _WORKERS_BASE_URL_RAW\)/);
});

test('Open Claw service verifies the immutable release on every start; schema preflights gate the release', () => {
  assert.match(service, /^WorkingDirectory=\/opt\/openclaw\/current$/m);
  assert.match(service, /^EnvironmentFile=\/etc\/openclaw\.env$/m);
  assert.match(service, /^ExecStartPre=\/usr\/bin\/sha256sum --quiet -c release-manifest\.sha256$/m);
  assert.match(service, /^ExecStartPre=.*openclaw-cron-dispatcher\.py --preflight-only$/m);
  // The unit runs every platform cron. A Supabase outage or a video pipeline
  // misconfiguration must not keep it from starting after a restart, so the
  // networked scraper/publisher schema preflights are release gates only.
  assert.deepEqual(
    service.match(/^ExecStartPre=.*$/gm),
    [
      'ExecStartPre=/usr/bin/sha256sum --quiet -c release-manifest.sha256',
      'ExecStartPre=/usr/bin/env -u PYTHONHOME -u PYTHONPATH PYTHONPATH=/opt/openclaw/current/vendor /usr/bin/python3 -s /opt/openclaw/current/openclaw-cron-dispatcher.py --preflight-only',
    ],
  );
  assert.doesNotMatch(service, /^ExecStartPre=.*video_library_scraper\.py/m);
  assert.doesNotMatch(service, /^ExecStartPre=.*video_library_to_reels\.py/m);
  const promotion = deployWorkflow.indexOf('sudo mv -Tf "$next_link" "$current"');
  for (const script of ['openclaw-cron-dispatcher.py', 'video_source_registry_ingest.py', 'video_library_to_reels.py']) {
    const gate = deployWorkflow.indexOf(`/usr/bin/python3 -s "$release/${script}" --preflight-only`);
    assert.ok(gate >= 0, `${script} release preflight is missing`);
    assert.ok(gate < promotion, `${script} release preflight must run before promotion`);
  }
  assert.match(deployWorkflow, /run_preflight\(\) \{[\s\S]*?systemd-run --quiet --wait --collect[\s\S]*?EnvironmentFile=\/etc\/openclaw\.env/);
  assert.match(service, /^ExecStart=\/usr\/bin\/env -u PYTHONHOME -u PYTHONPATH PYTHONPATH=\/opt\/openclaw\/current\/vendor \/usr\/bin\/python3 -s .*openclaw-cron-dispatcher\.py$/m);
  assert.match(service, /^TimeoutStartSec=300$/m);
  assert.match(service, /^KillMode=control-group$/m);
});

test('dispatcher preflight cannot be bypassed by the live scheduler PID lock', () => {
  assert.match(dispatcher, /LOG_DIR\s*=\s*Path\(os\.environ\.get\('SP_LOG_DIR'\)/);
  const mainBody = dispatcher.slice(dispatcher.indexOf('def main():'));
  const preflightExit = mainBody.indexOf("if sys.argv[1:] == ['--preflight-only']:");
  const lockAcquire = mainBody.indexOf('_pid_lock_fh = _acquire_pid_lock()');
  assert.ok(preflightExit >= 0, 'dispatcher preflight branch is missing');
  assert.ok(lockAcquire > preflightExit, 'singleton lock must be acquired only after preflight returns');
  assert.doesNotMatch(dispatcher, /^_pid_lock_fh = _acquire_pid_lock\(\)$/m);
  assert.match(dispatcher, /open\(PID_FILE, 'a\+'\)[\s\S]{0,200}fcntl\.flock[\s\S]{0,200}fp\.truncate\(\)/);
});

test('Open Claw dependency closure is fully pinned and hashed', () => {
  const requirements = dependencyLock
    .split('\n')
    .filter(line => /^[a-z0-9][a-z0-9._-]*(?:\[[a-z0-9_,.-]+\])?==/i.test(line));
  const hashes = dependencyLock.match(/--hash=sha256:[0-9a-f]{64}/g) || [];
  assert.equal(requirements.length, 38);
  assert.equal(hashes.length, requirements.length);
  // supabase-auth requests this extra: its distribution must stay on the hash lock.
  assert.match(dependencyLock, /^pyjwt\[crypto\]==2\.13\.0 \\$/m);
  const installedPattern = deployWorkflow.match(/expected = dict\(re\.findall\(r'([^']+)'/)?.[1];
  assert.ok(installedPattern);
  const decoded = spawnSync('python3', ['-c',
    'import json,re,sys; print(json.dumps(dict(re.findall(sys.argv[1],sys.stdin.read(),re.M))))', installedPattern],
    { input: dependencyLock, encoding: 'utf8', timeout: 5000 });
  assert.equal(decoded.status, 0, decoded.stderr);
  const installed = JSON.parse(decoded.stdout);
  assert.equal(Object.keys(installed).length, 38);
  assert.equal(installed.pyjwt, '2.13.0');
  assert.match(dependencyLock, /^supabase==2\.31\.0 \\/m);
  assert.match(dependencyLock, /^yt-dlp==2026\.8\.19 \\/m);
});

test('publisher preflight keeps isolated yt-dlp while discovery uses the supported registry API', () => {
  assert.match(publisher, /def run_schema_preflight\(\):/);
  assert.match(publisher, /record_youtube_embed_failure_verdict/);
  assert.match(publisher, /publish_video_library_reel/);
  assert.match(publisher, /'22023'/);
  assert.match(publisher, /is_deleted,caption,created_at/);
  assert.match(scraper, /fn_reserve_video_source_quota/);
  assert.match(scraper, /self\.youtube\('playlistItems'/);
  assert.match(scraper, /'chart': 'mostPopular'/);
  assert.match(scraper, /if args\.preflight_only:/);
  assert.doesNotMatch(scraper, /yt[_-]dlp|video_library_scraper\.py/i);
  assert.doesNotMatch(scraper, /SLACK_WEBHOOK_URL|hooks\.slack\.com/);
  assert.doesNotMatch(dispatcher, /Twilio HTTP \{resp\.status_code\}: \{resp\.text/);

  assert.match(publisher, /sys\.executable,[\s\S]{0,80}'-m',[\s\S]{0,80}'yt_dlp'/);
  assert.match(publisher, /'--ignore-config'/);
  assert.match(publisher, /'--no-plugin-dirs'/);
  assert.match(publisher, /'--no-cache-dir'/);
  assert.doesNotMatch(publisher, /shutil\.which\('yt-dlp'\)|\['yt-dlp'/);
});

test('recovery excludes terminal failures and disabled payload keys are unique', () => {
  assert.match(recoveryRoute, /TERMINAL_FAILURE_PATTERNS/);
  for (const marker of ['video unavailable', 'cookies', 'sign in to confirm', 'age-restricted']) {
    assert.match(recoveryRoute.toLowerCase(), new RegExp(marker));
  }
  assert.match(recoveryRoute, /eligibleReelIds\.has\(candidate\.reel_id\)/);
  assert.match(recoveryRoute, /!isTerminalFailure\(candidate\.error_message\)/);
  const disabledPayload = recoveryRoute.match(
    /if \(nativeControl\.state !== 'enabled'\) \{[\s\S]*?\n    \}/,
  )?.[0] || '';
  assert.equal((disabledPayload.match(/scanned:\s*0/g) || []).length, 1);
});

test('the scraper help preflight succeeds before production secrets are injected', () => {
  const isolatedDirectory = mkdtempSync(`${tmpdir()}/sp-scraper-help-`);
  const environment = {
    ...process.env,
    SP_LOG_DIR: `${isolatedDirectory}/logs`,
    SP_EVIDENCE_DIR: `${isolatedDirectory}/evidence`,
  };
  delete environment.NEXT_PUBLIC_SUPABASE_URL;
  delete environment.SUPABASE_SERVICE_ROLE_KEY;

  const result = spawnSync('python3', [scraperPath, '--help'], {
    encoding: 'utf8',
    env: environment,
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Registry-driven YouTube Video Library ingestion/);
  assert.doesNotMatch(result.stderr, /Missing required Supabase/);
});


test('Open Claw builds only locally and an inactive service is never started', () => {
  const requiredWorkflow = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  const sharedRun = sharedRunTestFiles(); // what _test-guards-exist imports, by discovery
  assert.match(requiredWorkflow, /node --test[\s\S]*?__tests__\/_test-guards-exist\.test\.mjs/);
  assert.ok(sharedRun.includes('openclaw-video-library-routing.test.mjs'));
  assert.ok(sharedRun.includes('yt-worker-release-safety.test.mjs'));
  assert.match(deployWorkflow, /runs-on: ubuntu-latest/);
  assert.match(deployWorkflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(deployWorkflow, /self-hosted|smarter-local-publish|sudo (?:apt-get|pip|npm)|systemctl enable|systemctl disable/);
  assert.match(deployWorkflow, /docker run --rm --pull=never[\s\S]*--platform linux\/amd64/);
  assert.match(deployWorkflow, /--target vendor --requirement openclaw-requirements\.lock/);
  const build = deployWorkflow.indexOf('python3 -m pip install');
  const transfer = deployWorkflow.indexOf('scp "$archive"');
  const selection = deployWorkflow.match(/# Accept only immutable registry digests[\s\S]*?(?=          local_stage=)/)?.[0];
  assert.ok(selection);
  const digest = 'sha256:' + 'a'.repeat(64);
  for (const [reference, observedId, platform, accepted] of [
    [digest, digest, 'linux/amd64', true],
    ['python@' + digest, digest, 'linux/amd64', true],
    ['python:latest', digest, 'linux/amd64', false],
    ['sha256:abcd', digest, 'linux/amd64', false],
    [digest, 'sha256:' + 'b'.repeat(64), 'linux/amd64', false],
    [digest, digest, 'linux/arm64', false],
    [digest, '', 'linux/amd64', false],
  ]) {
    const selected = spawnSync('bash', ['-euc', `
      docker() {
        if [ "$4" = '{{.Id}}' ]; then printf '%s\\n' "$OBSERVED_ID";
        elif [ "$4" = '{{.Os}}/{{.Architecture}}' ]; then printf '%s\\n' "$PLATFORM";
        else return 1; fi
      }
      ${selection}
    `], { encoding: 'utf8', timeout: 5000, env: { PATH: '/usr/bin:/bin', BUILD_IMAGE: reference, OBSERVED_ID: observedId, PLATFORM: platform } });
    assert.equal(selected.status === 0, accepted, `${reference} / ${platform}: ${selected.stderr}`);
  }
  assert.match(deployWorkflow, /--entrypoint \/bin\/sh "\$image_id"/);

  // Owner policy 2.9 (17 Sep 2026): restored routes are GitHub-hosted, so the
  // build image has to be pulled by immutable digest before selection.
  assert.match(deployWorkflow, /docker pull --quiet --platform linux\/amd64 "\$BUILD_IMAGE"/);
  assert.ok(deployWorkflow.indexOf('docker pull --quiet') < deployWorkflow.indexOf('# Accept only immutable registry digests'));
  // A failed start must never publish the service journal wholesale, and must
  // fail through the ERR trap (an explicit exit would skip rollback).
  assert.doesNotMatch(deployWorkflow, /journalctl "_SYSTEMD_INVOCATION_ID=\$[a-z_]+" --no-pager\n\s+exit 1/);
  const journalFilter = deployWorkflow.match(/\| grep -Eiv 'secret[\s\S]*?\| tail -n 60 \|\| true\n[\s\S]*?\n\s+false\n/)?.[0];
  assert.ok(journalFilter, 'bounded, filtered journal excerpt followed by a trapped failure');
  const filterPipeline = journalFilter.slice(0, journalFilter.indexOf(' || true'));
  const filtered = spawnSync('bash', ['-euo', 'pipefail', '-c', `cat ${filterPipeline}`], {
    encoding: 'utf8',
    timeout: 5000,
    env: { PATH: '/usr/bin:/bin' },
    input: [
      'svc: Authorization: Bearer LEAKED-HEADER-VALUE',
      'svc: CRON_SECRET=LEAKED-ENV-VALUE',
      'svc: GET https://user:LEAKEDPW@example.com/x?sig=LEAKEDQUERY failed',
      'svc: jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJMRUFLRUQifQ.LEAKEDSIG rejected',
      'svc: opaque ' + 'L'.repeat(40) + ' rejected',
      'svc: Traceback (most recent call last):',
    ].join('\n') + '\n',
  });
  assert.equal(filtered.status, 0, filtered.stderr);
  assert.doesNotMatch(filtered.stdout, /LEAKED|L{32}/);
  assert.match(filtered.stdout, /Traceback \(most recent call last\):/);
  assert.match(filtered.stdout, /https:\/\/\[REDACTED\]@example\.com\/x\?\[REDACTED\] failed/);

  assert.ok(build > 0 && transfer > build);
  assert.match(deployWorkflow, /actual != \{normalize\(k\): v for k, v in expected\.items\(\)\}/);
  assert.match(
    deployWorkflow,
    /journalctl "_SYSTEMD_INVOCATION_ID=\$invocation_two" --no-pager \\\n\s+\| grep -F "Registered: \$route  \[" >\/dev\/null/,
  );
  assert.match(
    deployWorkflow,
    /journalctl "_SYSTEMD_INVOCATION_ID=\$invocation_two" --no-pager \\\n\s+\| grep -E 'ERROR\|Exception\|Traceback' >\/dev\/null; then/,
  );
  assert.doesNotMatch(
    deployWorkflow,
    /journalctl "_SYSTEMD_INVOCATION_ID=\$invocation_two" --no-pager \\\n\s+\| grep -[FE]q/,
  );
  const body = deployWorkflow.match(/# BEGIN preserve-active-state([\s\S]*?)# END preserve-active-state/)?.[1];
  assert.ok(body);
  const result = spawnSync('bash', ['-euc', `
    was_active=false
    sudo() { printf 'CALL:%s\\n' "$*" >&2; printf 'inactive\\n'; }
    ${body}
  `], { encoding: 'utf8', timeout: 5000, env: { PATH: '/usr/bin:/bin' } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /remains inactive/);
  for (const observation of ['active', 'failed', 'unknown', '']) {
    const refused = spawnSync('bash', ['-euc', `
      was_active=false
      sudo() { printf '%s\\n' \"$OBSERVATION\"; }
      ${body}
    `], { encoding: 'utf8', timeout: 5000, env: { PATH: '/usr/bin:/bin', OBSERVATION: observation } });
    assert.notEqual(refused.status, 0, `must refuse ${observation || 'empty'} service state`);
  }
  assert.deepEqual(result.stderr.split('\n').filter(line => line.startsWith('CALL:')), ['CALL:systemctl show openclaw.service -p ActiveState --value']);
  assert.match(deployWorkflow, /test "\$\(sudo systemctl is-enabled openclaw\.service[^\n]+" = "\$enabled_before"/);
});


test('runner alert secrets normalize safely and malformed values retain the validated host copy', () => {
  const marker = `python3 - "$managed" <<'PY'\n`;
  const start = deployWorkflow.indexOf(marker);
  assert.ok(start >= 0, 'runner managed-secret collector is missing');
  const end = deployWorkflow.indexOf('\n          PY\n', start);
  assert.ok(end > start);
  const program = deployWorkflow.slice(start + marker.length, end)
    .split('\n').map(line => line.replace(/^ {10}/, '')).join('\n') + '\n';

  const dir = mkdtempSync(join(tmpdir(), 'openclaw-managed-alert-'));
  const managedPath = join(dir, 'managed.env');
  const outerWhitespaceToken = 'TOKENVALUE0123456789';
  const malformedSid = 'AC BAD SECRET MUST NOT LEAK';
  try {
    const result = spawnSync('python3', ['-', managedPath], {
      input: program,
      encoding: 'utf8',
      timeout: 10000,
      env: {
        PATH: process.env.PATH,
        TWILIO_ACCOUNT_SID: malformedSid,
        TWILIO_AUTH_TOKEN: `  ${outerWhitespaceToken}\n`,
        TWILIO_PHONE_NUMBER: '+15550000001',
        ADMIN_PHONE: '',
      },
    });
    const output = result.stdout + result.stderr;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(managedPath, 'utf8'), [
      `TWILIO_AUTH_TOKEN=${outerWhitespaceToken}`,
      'TWILIO_PHONE_NUMBER=+15550000001',
      '',
    ].join('\n'));
    assert.match(output, /TWILIO_ACCOUNT_SID is malformed; retaining the validated host value/);
    assert.doesNotMatch(output, new RegExp(malformedSid));
    assert.doesNotMatch(output, new RegExp(outerWhitespaceToken));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('managed delivery keys merge key by key, atomically, only after the full contract validates', () => {
  const marker = `sudo /usr/bin/python3 - /etc/openclaw.env "$managed_upload" <<'PY'\n`;
  const start = deployWorkflow.indexOf(marker);
  assert.ok(start >= 0, 'host merge program is missing');
  const end = deployWorkflow.indexOf('\n          PY\n', start);
  assert.ok(end > start);
  const program = deployWorkflow.slice(start + marker.length, end)
    .split('\n').map(line => line.replace(/^ {10}/, '')).join('\n') + '\n';
  const after = deployWorkflow.slice(end, deployWorkflow.indexOf('EOSSH', end));
  assert.match(after, /test "\$\(sudo stat -c '%U:%G %a' \/etc\/openclaw\.env\)" = 'root:root 600'/);
  assert.match(program, /tempfile\.mkstemp\(prefix='\.openclaw\.env\.', dir=str\(ENV_PATH\.parent\)\)/);
  assert.match(program, /os\.fsync\(handle\.fileno\(\)\)[\s\S]*os\.replace\(staged, ENV_PATH\)/);

  const secrets = {
    cron: 'CRONSECRETVALUE0123456789',
    workers: 'WORKERSSECRETVALUE0123456789',
    service: 'SERVICEROLEVALUE0123456789',
    oldToken: 'OLDTOKENVALUE0123456789',
    newToken: 'NEWTOKENVALUE0123456789',
    sid: 'ACSIDVALUE0123456789',
    from: '+15550000001',
    admin: '+15550000002',
    youtube: 'YOUTUBEKEYVALUE0123456789',
  };
  const hostLines = [
    '# host managed',
    `CRON_SECRET="${secrets.cron}"`,
    `WORKERS_CRON_SECRET=${secrets.workers}`,
    `SUPABASE_SERVICE_ROLE_KEY=${secrets.service}`,
    'NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co',
    'WORKERS_BASE_URL=http://10.0.0.3:8081',
    'DISPATCHER_PRIVATE_IP=10.0.0.2',
    'DISPATCHER_ROLE=secondary',
  ];
  const twilioLines = [
    `TWILIO_ACCOUNT_SID=${secrets.sid}`,
    `TWILIO_AUTH_TOKEN=${secrets.oldToken}`,
    `TWILIO_PHONE_NUMBER=${secrets.from}`,
  ];
  const dir = mkdtempSync(join(tmpdir(), 'openclaw-env-merge-'));
  const envPath = join(dir, 'openclaw.env');
  const managedPath = join(dir, 'managed.env');
  const run = (envText, managedText) => {
    writeFileSync(envPath, envText, { mode: 0o600 });
    writeFileSync(managedPath, managedText, { mode: 0o600 });
    const result = spawnSync('python3', ['-', envPath, managedPath], {
      input: program, encoding: 'utf8', timeout: 10000, env: { PATH: process.env.PATH },
    });
    const output = result.stdout + result.stderr;
    for (const value of Object.values(secrets)) {
      assert.ok(!output.includes(value), 'merge output must never contain a credential value');
    }
    assert.deepEqual(readdirSync(dir).filter(name => name.startsWith('.openclaw.env.')), []);
    return { ...result, output, env: readFileSync(envPath, 'utf8') };
  };
  try {
    const complete = [...hostLines, ...twilioLines, `ADMIN_PHONE=${secrets.admin}`,
      `YOUTUBE_DATA_API_KEY=${secrets.youtube}`].join('\n') + '\n';

    // Unset GitHub secrets leave a complete host file byte-identical.
    let result = run(complete, '');
    assert.equal(result.status, 0, result.output);
    assert.match(result.stdout, /managed delivery keys unchanged/);
    assert.equal(result.env, complete);

    // Main required every alert key: a host missing one fails before any write.
    const missingAdmin = [...hostLines, ...twilioLines].join('\n') + '\n';
    result = run(missingAdmin, '');
    assert.notEqual(result.status, 0);
    assert.match(result.output, /missing or malformed \/etc\/openclaw\.env key: ADMIN_PHONE/);
    assert.equal(result.env, missingAdmin);

    // Omitting a malformed GitHub value cannot make a malformed retained host
    // value pass the complete runtime contract.
    const malformedHostSid = complete.replace(/^TWILIO_ACCOUNT_SID=.*$/m, 'TWILIO_ACCOUNT_SID=AC BAD');
    result = run(malformedHostSid, '');
    assert.notEqual(result.status, 0);
    assert.match(result.output, /missing or malformed \/etc\/openclaw\.env key: TWILIO_ACCOUNT_SID/);
    assert.equal(result.env, malformedHostSid);

    // A configured secret replaces only its own key in place and appends a
    // missing one; host-managed lines, quoting and comments are untouched.
    result = run(missingAdmin, `TWILIO_AUTH_TOKEN=${secrets.newToken}\nADMIN_PHONE=${secrets.admin}\nYOUTUBE_DATA_API_KEY=${secrets.youtube}\n`);
    assert.equal(result.status, 0, result.output);
    assert.match(result.stdout, /merged managed delivery keys: ADMIN_PHONE, TWILIO_AUTH_TOKEN, YOUTUBE_DATA_API_KEY/);
    assert.equal(result.env, [
      ...hostLines,
      `TWILIO_ACCOUNT_SID=${secrets.sid}`,
      `TWILIO_AUTH_TOKEN=${secrets.newToken}`,
      `TWILIO_PHONE_NUMBER=${secrets.from}`,
      `ADMIN_PHONE=${secrets.admin}`,
      `YOUTUBE_DATA_API_KEY=${secrets.youtube}`,
    ].join('\n') + '\n');
    assert.equal(statSync(envPath).mode & 0o777, 0o600);

    // Host-managed credentials can never be supplied through the managed file.
    result = run(complete, `CRON_SECRET=${secrets.newToken}\n`);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /unexpected managed delivery line 1/);
    assert.equal(result.env, complete);

    // Malformed managed values are refused by key name, never echoed.
    result = run(complete, `TWILIO_AUTH_TOKEN="${secrets.newToken}"\n`);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /malformed managed delivery key: TWILIO_AUTH_TOKEN/);
    assert.equal(result.env, complete);

    // An invalid host contract blocks the merge entirely.
    const brokenHost = complete.replace(/^WORKERS_CRON_SECRET=.*\n/m, '');
    result = run(brokenHost, `TWILIO_AUTH_TOKEN=${secrets.newToken}\n`);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /missing or malformed \/etc\/openclaw\.env key: WORKERS_CRON_SECRET/);
    assert.equal(result.env, brokenHost);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the incumbent /opt/openclaw is untouched until promotion, and rollback restores it', () => {
  const validation = deployWorkflow.indexOf('- name: Validate the complete runtime contract and merge managed delivery keys');
  const preparation = deployWorkflow.slice(
    deployWorkflow.indexOf('- name: Verify runtime and prepare release directories'),
    validation,
  );
  assert.ok(preparation.length > 0 && validation > 0);
  assert.doesNotMatch(preparation, /chown|chmod/);
  const installs = preparation.match(/^.*install -d.*$/gm) || [];
  assert.equal(installs.length, 3);
  for (const line of installs) {
    const index = preparation.indexOf(line);
    assert.match(preparation.slice(0, index), /if ! sudo test -e "?[$/\w.-]+"?; then\n$/, line);
  }

  const promotionStep = deployWorkflow.slice(deployWorkflow.indexOf('- name: Atomically promote, restart, and verify exact release'));
  const captured = promotionStep.indexOf(`base_owner_before="$(sudo stat -c '%u:%g' /opt/openclaw)"`);
  const trapped = promotionStep.indexOf('trap rollback ERR');
  const chown = promotionStep.indexOf('sudo chown root:root /opt/openclaw');
  const swap = promotionStep.indexOf('sudo mv -Tf "$next_link" "$current"');
  assert.ok(captured >= 0 && captured < trapped && trapped < chown && chown < swap);
  assert.equal(deployWorkflow.match(/chown root:root \/opt\/openclaw\n/g)?.length, 1);
  const rollback = promotionStep.match(/rollback\(\) \{([\s\S]*?)\n          \}/)?.[1];
  assert.ok(rollback);
  const restore = rollback.indexOf('sudo chown "$base_owner_before" /opt/openclaw');
  assert.ok(restore >= 0);
  assert.ok(rollback.indexOf('sudo chmod "$base_mode_before" /opt/openclaw') > restore);
  assert.ok(rollback.indexOf('sudo systemctl restart openclaw.service') > restore,
    'the legacy dispatcher must get its original directory back before it restarts');
});
