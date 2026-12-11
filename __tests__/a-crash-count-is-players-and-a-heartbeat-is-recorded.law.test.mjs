/**
 * LAW: the crash count is players' crashes, and a probe's heartbeat is one the
 * database accepts.
 *
 * 2026-12-07. The daily digest said "45 app crashes"; 42 came from a local build
 * at 127.0.0.1 writing to production. The same day spin-sweep's heartbeat was
 * refused 17 times because it wrote a status probe_heartbeats does not allow,
 * and its thin-pool alarm paged on retired clubs' empty pools.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLocalPageUrl, nonProductionCrashReason } from '../src/lib/crashSource.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PROD = { VERCEL_ENV: 'production' };

test('a local page is recognised by host, and a real one never is', () => {
  for (const url of [
    'http://127.0.0.1:3569/hub/training/academy/phase-1/course-1-1',
    'http://localhost:3000/', 'http://[::1]:3000/', 'http://192.168.0.216:3000/', 'http://10.0.0.4/',
    'http://172.16.4.1/', 'http://mac-studio.local:3000/', 'http://app.localhost/',
  ]) assert.equal(isLocalPageUrl(url), true, url);
  for (const url of [
    'https://smarter.poker/hub/venues/bellagio-poker-room', 'https://commander.smarter.poker/',
    'https://172.15.0.1/', 'https://10.example.com/', 'https://localhost.example.com/', '', null, undefined, 'SSR',
  ]) assert.equal(isLocalPageUrl(url), false, String(url));
});

test('only a production server storing a non-local page counts; an unknown address still does', () => {
  assert.equal(nonProductionCrashReason({ url: 'https://smarter.poker/hub', env: PROD }), null);
  assert.equal(nonProductionCrashReason({ url: null, env: PROD }), null);
  assert.equal(nonProductionCrashReason({ url: 'http://127.0.0.1:3569/hub', env: PROD }), 'local-page');
  assert.equal(nonProductionCrashReason({ url: 'http://127.0.0.1:3569/hub', env: {} }), 'non-production-server');
  assert.equal(nonProductionCrashReason({ url: 'https://x.vercel.app/', env: { VERCEL_ENV: 'preview' } }), 'non-production-server');
});

test('every writer of client_crash_log asks before it inserts', () => {
  const writers = walk('pages/api').filter((f) => /from\('client_crash_log'\)\s*\.insert/.test(read(f)));
  assert.deepEqual(writers.sort(), ['pages/api/auth/log-client-error.js', 'pages/api/client-crash.js']);
  for (const f of writers) {
    const src = read(f);
    const asked = src.indexOf('nonProductionCrashReason({');
    assert.ok(asked > 0 && asked < src.indexOf("from('client_crash_log')"), `${f} must ask first`);
  }
});

function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(js|ts|mjs)$/.test(e.name)) out.push(rel);
  }
  return out;
}

test('a probe heartbeat writes only a status the database allows', () => {
  // probe_heartbeats_status_check, migration 20261019101300.
  const allowed = new Set(['ok', 'failed', 'partial', 'skipped']);
  const bad = [];
  let seen = 0;
  for (const f of [...walk('pages/api'), ...walk('src/lib')]) {
    const src = read(f);
    for (const m of src.matchAll(/from\('probe_heartbeats'\)\s*\.insert\(\{([\s\S]*?)\n\s*\}\)/g)) {
      const status = m[1].match(/^\s*status:\s*(.+?),?\s*$/m)?.[1];
      if (!status) continue;
      seen += 1;
      // The values of the expression, not what it compares against.
      const values = status.includes('?') ? status.slice(status.indexOf('?')) : status;
      for (const lit of values.matchAll(/'([a-z_]+)'/g)) if (!allowed.has(lit[1])) bad.push(`${f}: ${lit[1]}`);
    }
  }
  assert.ok(seen >= 10, `the scan must see the heartbeat writers (saw ${seen})`);
  assert.deepEqual(bad, []);
});

test('spin-sweep reads the pools in use, and its heartbeat is the status it answers', () => {
  const src = read('pages/api/cron/spin-sweep.js');
  const view = src.slice(src.indexOf("from('v_spin_reserve_health')"), src.indexOf('if (healthErr)'));
  assert.match(view, /\.or\(\s*'spin_count\.gt\.0,shortfall_events\.gt\.0,unbooked_24h\.gt\.0,null_multiplier_24h\.gt\.0,fee_violations_24h\.gt\.0'/);
  assert.match(src, /return Boolean\(recentErr\) \|\| \(recent \|\| \[\]\)\.length > 0;/);
  assert.match(src, /status: payload\.status,/);
});
