// ONE CONTINUING PROBLEM IS ONE OPEN ALERT ROW (2026-12-25).
//
// ProviderAccountWatchCoverageGap stood at 12 firing rows for one refused token
// because the event key held the day, so the alert store saw a new event every
// morning. A producer now names the problem in payload.problem_key and the store
// (Club Arena migration 20261225162754) keeps one open row for it. This law
// fails on a producer whose event key holds a day and whose payload names no
// problem, and proves the two producers that opened most of the rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alertEventKey } from '../src/lib/operationalAlerts.mjs';
import { buildCoverageGapAlerts, buildExpiringTokenAlerts } from '../src/lib/security/providerAccountWatch.mjs';
import { spikeAlertEvent } from '../src/lib/security/cspReports.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = /\bday\b|dayBucket|toISOString\(\)\.slice\(0, ?10\)/;

/** Firing events whose key holds a day and whose payload names no problem. */
export function datedKeysWithoutAProblem(text) {
  const lines = text.split('\n');
  const found = [];
  lines.forEach((line, i) => {
    if (!/\b(?:p_)?event_key:/.test(line)) return;
    const key = lines.slice(i, i + 9).join('\n').split(/\balertname:|\bp_alertname:/)[0];
    if (!DAY.test(key) || /:resolved/.test(key)) return;
    const event = lines.slice(Math.max(0, i - 4), i + 24).join('\n');
    if (!/status: ?'info'/.test(event) && !/problem_key/.test(event)) found.push(line.trim());
  });
  return found;
}

test('it catches the producers as they were', () => {
  const before = `alerts.push({\n event_key: alertEventKey({ provider, day: utcDay }),\n alertname: 'X', status: 'firing',\n payload: { provider },\n});`;
  assert.equal(datedKeysWithoutAProblem(before).length, 1);
  assert.equal(datedKeysWithoutAProblem(before.replace('{ provider },', '{ problem_key: provider },')).length, 0);
});

test('no World Hub producer opens a new firing row each day', () => {
  const files = execFileSync('git', ['grep', '-lE', 'fn_record_operational_alert|recordOperationalAlerts|alertEventKey', '--', 'src', 'pages'],
    { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.(m?js|ts|tsx|jsx)$/.test(f));
  assert.ok(files.length > 10);
  const found = files.flatMap((f) => datedKeysWithoutAProblem(readFileSync(resolve(ROOT, f), 'utf8')).map((l) => `${f}: ${l}`));
  assert.deepEqual(found, []);
});

const gap = (now, endpoints) => buildCoverageGapAlerts({ coverage: { endpoints, gaps: {} }, env: { VERCEL_TOKEN: 'x' }, now })[0];

test('a coverage gap is the same problem on every day, and another set of endpoints is another', () => {
  const day = 86_400_000;
  const a = gap(0, { 'vercel:b': 403, 'vercel:a': 403 });
  assert.equal(a.payload.problem_key, gap(day, { 'vercel:a': 403, 'vercel:b': 403 }).payload.problem_key);
  assert.notEqual(a.payload.problem_key, gap(0, { 'vercel:a': 403 }).payload.problem_key);
  assert.notEqual(a.payload.problem_key, gap(0, { 'vercel:a': 401, 'vercel:b': 401 }).payload.problem_key);
  // The migration links the old rows under this exact key.
  assert.match(a.payload.problem_key, /^coverage-gap:vercel:403:[0-9a-f]{64}$/);
});

test('an expiring token is one problem until it is renewed', () => {
  const item = (exp) => [{ provider: 'vercel', kind: 'token', key: 't1', detail: { origin: 'manual', expiresAt: exp, name: 'n' } }];
  const at = (now, exp) => buildExpiringTokenAlerts({ items: item(exp), now })[0].payload.problem_key;
  assert.equal(at(0, 10 * 86_400_000), at(3 * 86_400_000, 10 * 86_400_000));
  assert.notEqual(at(0, 10 * 86_400_000), at(0, 11 * 86_400_000));
});

test('a blocked source is one problem across its episodes', () => {
  const at = (episode, blocked = 'eval') => spikeAlertEvent({ shape_key: 's', episode, directive: 'script-src', blocked, pages: [] }, alertEventKey);
  assert.equal(at('2026-12-14T01').payload.problem_key, 'csp:script-src:eval');
  assert.equal(at('2026-12-20T17').payload.problem_key, at('2026-12-14T01').payload.problem_key);
  assert.notEqual(at('2026-12-14T01', 'about').payload.problem_key, at('2026-12-14T01').payload.problem_key);
});
