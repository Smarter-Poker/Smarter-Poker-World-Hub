// Support diagnostics collected on the device for "Report An Issue" (2026-12-17).
// The redaction is the point: nothing that identifies a person, a session or a
// private page may leave the device inside a support report.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ERROR_LENGTH, browserFamily, buildDiagnostics, collectDiagnostics, createErrorBuffer, redactMessage,
} from '../src/lib/home-games/diagnostics.mjs';

test('redaction removes urls, emails, ids, secrets, tokens, query paths and numbers', () => {
  const cases = [
    ['Fetch failed https://smarter.poker/api/x?token=abc123', /https|smarter\.poker|abc123/],
    ['user dan@example.com was rejected', /dan@example\.com/],
    ['row 11111111-1111-4111-8111-111111111111 missing', /11111111/],
    ['Authorization token=sk_live_abc failed', /sk_live_abc/],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', /eyJhbGci/],
    ['load /hub/home-games/my-game?invite=XYZ failed', /invite=XYZ|my-game/],
    ['Call (708) 555-1212 now', /555-1212/],
  ];
  for (const [raw, leak] of cases) {
    const out = redactMessage(raw);
    assert.doesNotMatch(out, leak, `${raw} -> ${out}`);
    assert.ok(out.length > 0);
  }
  assert.equal(redactMessage(new Error('Plain failure')), 'Plain failure');
  assert.ok(redactMessage('x '.repeat(400)).length <= MAX_ERROR_LENGTH);
});

test('the error buffer keeps the last five redacted messages only', () => {
  const buffer = createErrorBuffer();
  for (let i = 1; i <= 8; i++) buffer.push(`Error ${i} at https://smarter.poker/x`);
  buffer.push('');
  assert.deepEqual(buffer.list(), [4, 5, 6, 7, 8].map((i) => `Error ${i} at [url]`));
});

test('browser family and version only, never the full user agent', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  assert.deepEqual(browserFamily(iphone), { browser: 'Safari', browserVersion: '17.4' });
  assert.deepEqual(browserFamily('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70'), { browser: 'Edge', browserVersion: '131.0' });
  assert.deepEqual(browserFamily('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.6778.81 Mobile Safari/537.36'), { browser: 'Chrome', browserVersion: '131.0' });
  assert.deepEqual(browserFamily('Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/133.0'), { browser: 'Firefox', browserVersion: '133.0' });
  assert.deepEqual(browserFamily(''), { browser: 'Other', browserVersion: null });
});

test('the built object has only the agreed keys and fits the server bound', () => {
  const out = buildDiagnostics({ permission: 'denied', subscribed: true, userAgent: 'Mozilla/5.0 Firefox/133.0',
    appVersion: '8e2d3fee', online: false, timeZone: 'America/Chicago',
    errors: Array.from({ length: 9 }, (_, i) => `Failure ${i} ${'y'.repeat(300)}`) });
  assert.deepEqual(Object.keys(out).sort(), ['appVersion', 'browser', 'browserVersion', 'errors', 'online', 'pushPermission', 'pushSubscribed', 'timeZone']);
  assert.equal(out.errors.length, 5);
  assert.ok(JSON.stringify(out).length < 4096);
  const odd = buildDiagnostics({ permission: 'weird', appVersion: '<script>', timeZone: '../../etc' });
  assert.equal(odd.pushPermission, 'unsupported');
  assert.equal(odd.appVersion, undefined);
  assert.equal(odd.timeZone, undefined);
  assert.equal(odd.pushSubscribed, false);
});

test('collection reads the device and survives a browser without push', async () => {
  const sub = { endpoint: 'https://push.example/secret-endpoint', keys: { auth: 'k' } };
  const env = {
    Notification: { permission: 'granted' },
    navigator: { userAgent: 'Mozilla/5.0 Chrome/131.0.1 Safari/537.36', onLine: true,
      serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'America/Chicago' }) }) },
    __NEXT_DATA__: { buildId: 'build_123' },
  };
  const out = await collectDiagnostics(env, { errors: ['oops'] });
  assert.deepEqual(out, { pushPermission: 'granted', pushSubscribed: true, browser: 'Chrome', browserVersion: '131.0',
    online: true, appVersion: 'build_123', timeZone: 'America/Chicago', errors: ['oops'] });
  assert.doesNotMatch(JSON.stringify(out), /secret-endpoint|push\.example/);
  const bare = await collectDiagnostics({ navigator: {} });
  assert.equal(bare.pushPermission, 'unsupported');
  assert.equal(bare.pushSubscribed, false);
  const broken = await collectDiagnostics({ navigator: { serviceWorker: { getRegistration: async () => { throw new Error('blocked'); } } } }, { appVersion: 'abc' });
  assert.equal(broken.pushSubscribed, false);
  assert.equal(broken.appVersion, 'abc');
});

// 2026-12-17: the server accepted diagnostics, but no screen sent them, so
// every host report arrived with a topic only. The desk sends them right after
// the report itself is recorded.
test('the host desk sends device diagnostics after a support report is recorded', async () => {
  const { readFileSync } = await import('node:fs');
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  const record = desk.indexOf('await desk(groupId,gameId,action,payload);');
  const send = desk.indexOf("supabase.rpc('hg_help_diagnostics',{p_group:groupId,p_topic:payload?.category,p_diag:d})");
  assert.ok(record > 0 && send > record, 'diagnostics follow the recorded report');
  assert.match(desk.slice(record, send), /if\(action==='help'\)collectDiagnostics\(window,\{errors:deskErrors\.list\(\)\}\)/);
  assert.match(desk, /addEventListener\('unhandledrejection',keep\)/);
  assert.match(desk, /removeEventListener\('error',keep\)/);
});

test('private arrival notes, short passes and coordinates are discarded before buffering or reporting',()=>{
  const errors=['Join /hub/home-games/join#pass=ABC','Walk to 1034 North River Drive','Door code 2783',
    '41.7349, -87.7349','Authorization: Bearer xyz','123%20Main%20St','invitation = abc','gate code: open'];
  for (const line of errors) assert.equal(redactMessage(line),'[private]');
  const buffer=createErrorBuffer(-1);
  buffer.push('Private');
  assert.deepEqual(buffer.list(),[]);
  assert.deepEqual(buildDiagnostics({errors}).errors,Array(5).fill('[private]'));
});
