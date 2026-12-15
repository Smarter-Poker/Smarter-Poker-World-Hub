// PROVIDER ACCOUNT WATCH (2026-12-11, security swarm item 2).
//
// The collectors read GitHub, Vercel and the database read-only and build one
// snapshot for fn_provider_account_observe (Club Arena 20261212000543, whose
// native proof shows the first run only baselines and every later change
// alerts once). Pinned here: what each endpoint answer becomes (an item, a
// complete kind, or a recorded gap naming the missing permission), that a
// partial listing is never offered for diffing, that sensitive Vercel events
// are marked, that no token ever reaches the snapshot or the response, that
// the route is CRON_SECRET-only, and that Open Claw schedules it daily.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pw = await import(join(ROOT, 'src/lib/security/providerAccountWatch.mjs'));
const GH = 'synthetic-github-token-0123456789';
const VC = 'synthetic-vercel-token-0123456789';
const SR = 'synthetic-service-role-0123456789';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// A provider that answers like production did on 2026-12-11 for the existing
// fine-grained token: rulesets readable, everything else 403.
function fakeFetch({ githubAll = false, vercel = true, observe } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, auth: init.headers?.Authorization || init.headers?.authorization });
    if (u.startsWith('https://api.github.com')) {
      const p = u.replace('https://api.github.com', '');
      if (/\/rulesets\?/.test(p)) return json(200, [{ id: 7 }]);
      if (/\/rulesets\/7$/.test(p)) return json(200, { id: 7, name: 'main: no rewinds', target: 'branch', enforcement: 'active', rules: [{ type: 'non_fast_forward' }], bypass_actors: [] });
      if (!githubAll) return json(403, { message: 'Resource not accessible by personal access token' });
      if (/\/protection$/.test(p)) return json(200, { required_signatures: { enabled: false } });
      if (/\/keys\?/.test(p) && p.startsWith('/repos')) return json(200, [{ id: 1, title: 'deploy', read_only: false }]);
      if (/\/hooks\?/.test(p)) return json(200, []);
      if (/\/collaborators\?/.test(p)) return json(200, [{ login: 'Smarter-Poker', role_name: 'admin' }]);
      if (/\/members\?.*role=admin/.test(p)) return json(200, [{ login: 'Smarter-Poker' }]);
      if (/\/members\?/.test(p)) return json(200, [{ login: 'Smarter-Poker' }, { login: 'helper' }]);
      if (/\/installations\?/.test(p)) return json(200, { installations: [{ id: 3, app_slug: 'smarter-poker-autopilot', permissions: { contents: 'write' } }] });
      if (/audit-log/.test(p)) return json(403, {});
      if (p.startsWith('/user/keys')) return json(200, [{ id: 9, title: 'mac studio' }]);
      if (p.startsWith('/user/gpg_keys')) return json(200, []);
      return json(404, {});
    }
    if (u.startsWith('https://api.vercel.com')) {
      if (!vercel) return json(403, { error: { code: 'forbidden' } });
      if (u.includes('/v5/user/tokens')) return json(200, { tokens: [{ id: 'tok1', name: 'SMARTERCLAUDE TOKEN', type: 'token', origin: 'manual', scopes: [{ type: 'team' }], createdAt: 1 }] });
      if (u.includes('/members')) return json(200, { members: [{ uid: 'u1', username: 'admin', role: 'OWNER', confirmed: true, mfaEnabled: false }], pagination: { hasNext: false } });
      if (u.includes('/integrations/configurations')) return json(200, [{ id: 'icfg1', slug: 'upstash' }]);
      if (u.includes('/v3/events')) {
        return json(200, { events: [
          { id: 'e1', type: 'user-token-created', createdAt: 1797000000000, principalId: 'p1', principal: { username: 'admin' }, via: [{ name: 'Vercel CLI', clientId: 'cl_1' }], text: 'You created a token' },
          { id: 'e2', type: 'deployment', createdAt: 1797000001000, principalId: 'p1', principal: { username: 'admin' }, via: [] },
        ] });
      }
      return json(404, {});
    }
    if (u.includes('/rest/v1/rpc/fn_provider_account_database_roles')) {
      return json(200, [{ provider: 'supabase', kind: 'database-role', key: 'service_role', fingerprint: 'x', detail: {} }]);
    }
    if (u.includes('/rest/v1/rpc/fn_provider_account_observe')) {
      const body = JSON.parse(init.body);
      observe?.(body);
      return json(200, { run_id: 1, findings: 0, baselined: body.p_coverage.complete });
    }
    return json(404, {});
  };
  fn.calls = calls;
  return fn;
}
const ENV = { GH_PAT: GH, VERCEL_TOKEN: VC, NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.invalid', SUPABASE_SERVICE_ROLE_KEY: SR };

test('with the token as it is today: rulesets are watched, every unreadable endpoint is a gap naming its permission', async () => {
  let sent;
  const f = fakeFetch({ observe: (b) => (sent = b) });
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl: f, trigger: 'on-demand', now: 1797000100000 });
  assert.ok(coverage.complete.includes('github:ruleset'));
  for (const k of ['branch-protection', 'deploy-key', 'webhook', 'collaborator', 'org-member', 'app-installation', 'audit-log', 'ssh-key', 'gpg-key']) {
    assert.ok(!coverage.complete.includes(`github:${k}`), k);
    assert.match(coverage.gaps[`github:${k}`], /permission|Enterprise/, k);
  }
  assert.match(coverage.gaps['supabase:management'], /SUPABASE_ACCESS_TOKEN/);
  assert.match(coverage.gaps['vercel:sign-in-location'], /no IP address, country or ASN/);
  assert.equal(sent.p_trigger, 'on-demand');
  assert.equal(coverage.endpoints['github:org:audit-log'], 403);
});

test('a partial listing is never offered for diffing (so a failed fetch cannot read as removals)', async () => {
  let sent;
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ observe: (b) => (sent = b) }), now: 1797000100000 });
  const complete = new Set(sent.p_coverage.complete);
  assert.ok(!complete.has('github:collaborator') && !complete.has('github:deploy-key'));
  assert.ok(complete.has('vercel:token') && complete.has('vercel:member') && complete.has('vercel:integration') && complete.has('supabase:database-role'));
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ vercel: false }), now: 1797000100000 });
  assert.ok(!coverage.complete.some((k) => k.startsWith('vercel:')), 'Vercel refused: no Vercel kind is complete');
  assert.deepEqual(coverage.events_complete, []);
});

test('with every permission granted, each kind is watched and removals alert for rulesets, members, roles and installations', async () => {
  let sent;
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ githubAll: true, observe: (b) => (sent = b) }), now: 1797000100000 });
  for (const k of ['ruleset', 'branch-protection', 'deploy-key', 'webhook', 'collaborator', 'org-member', 'app-installation', 'ssh-key', 'gpg-key']) {
    assert.ok(sent.p_coverage.complete.includes(`github:${k}`), k);
  }
  for (const k of ['github:ruleset', 'github:org-member', 'github:app-installation', 'vercel:member', 'supabase:database-role']) {
    assert.ok(sent.p_coverage.alert_on_removal.includes(k), k);
  }
  const deployKey = sent.p_items.find((i) => i.kind === 'deploy-key');
  assert.match(deployKey.summary, /WRITE access/);
});

test('Vercel: tokens, members, integrations and (principal, client) pairs are items; sensitive events are marked', async () => {
  let sent;
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ observe: (b) => (sent = b) }), now: 1797000100000 });
  const kinds = new Set(sent.p_items.filter((i) => i.provider === 'vercel').map((i) => i.kind));
  assert.deepEqual([...kinds].sort(), ['access-client', 'integration', 'member', 'token']);
  assert.ok(sent.p_coverage.accumulate.includes('vercel:access-client'), 'a client seen once stays known');
  const ev = Object.fromEntries(sent.p_events.map((e) => [e.id, e]));
  assert.equal(ev.e1.sensitive, true);
  assert.equal(ev.e2.sensitive, false);
  for (const t of ['user-token-created', 'team-member-role-update', 'integration-installation-completed', 'user-mfa-configuration-updated', 'oauth-app-created', 'login-connection-linked']) {
    assert.equal(pw.isSensitiveVercelEvent(t), true, t);
  }
  assert.equal(pw.isSensitiveVercelEvent('deployment'), false);
});

test('no token or secret ever reaches the snapshot, and each provider gets only its own credential', async () => {
  let sent;
  const f = fakeFetch({ githubAll: true, observe: (b) => (sent = b) });
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: f, now: 1797000100000 });
  const text = JSON.stringify(sent);
  for (const s of [GH, VC, SR]) assert.ok(!text.includes(s));
  for (const c of f.calls) {
    if (c.url.startsWith('https://api.github.com')) assert.equal(c.auth, `Bearer ${GH}`);
    if (c.url.startsWith('https://api.vercel.com')) assert.equal(c.auth, `Bearer ${VC}`);
  }
  assert.ok(f.calls.every((c) => !/[?&](token|secret|key)=/.test(c.url)), 'no credential in a URL');
});

test('read-only: every provider call is a GET', async () => {
  const methods = [];
  const base = fakeFetch();
  const spy = async (url, init = {}) => {
    if (!String(url).includes('/rest/v1/rpc/')) methods.push(init.method || 'GET');
    return base(url, init);
  };
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: spy, now: 1797000100000 });
  assert.ok(methods.length > 10 && methods.every((m) => m === 'GET'));
});

test('the route is CRON_SECRET-only and never echoes a credential', async () => {
  const { default: handler } = await import(join(ROOT, 'pages/api/internal/provider-account-watch.js'));
  const saved = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'synthetic-cron-secret-0123456789';
  try {
    const res = { code: 0, body: null, headers: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; } };
    await handler({ method: 'GET', headers: {}, query: {} }, res);
    assert.equal(res.code, 401);
    await handler({ method: 'GET', headers: { authorization: 'Bearer wrong-secret-0123456789' }, query: {} }, res);
    assert.equal(res.code, 401);
    await handler({ method: 'DELETE', headers: {}, query: {} }, res);
    assert.equal(res.code, 405);
  } finally {
    if (saved === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = saved;
  }
  const src = readFileSync(join(ROOT, 'pages/api/internal/provider-account-watch.js'), 'utf8');
  assert.match(src, /validateCronAuth\(req\)/);
  assert.doesNotMatch(src, /process\.env\.(GH_PAT|VERCEL_TOKEN|SUPABASE_SERVICE_ROLE_KEY)[^\n]*json/);
});

test('Open Claw runs it daily (off the hour and the :55 break), with room for its calls', () => {
  const d = readFileSync(join(ROOT, 'scripts/openclaw-cron-dispatcher.py'), 'utf8');
  assert.match(d, /\('\/api\/internal\/provider-account-watch',\s+dict\(hour=12, minute=41\)\)/);
  assert.match(d, /'\/api\/internal\/provider-account-watch': 90,/);
});

test('when GH_PAT returns 401 and a distinct fallback GITHUB_TOKEN works, GitHub collection falls back cleanly without leaking either token', async () => {
  const EXPIRED = 'synthetic-expired-gh-pat-0123456789';
  const BACKUP = 'synthetic-working-github-token-9876543210';
  let sent;
  const base = fakeFetch({ githubAll: true, observe: (b) => (sent = b) });
  const fallbackFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com') && init.headers?.Authorization === `Bearer ${EXPIRED}`) {
      return json(401, { message: 'Bad credentials' });
    }
    return base(url, init);
  };
  const { coverage, coverageAlerts } = await pw.runProviderAccountWatch({
    env: { ...ENV, GH_PAT: EXPIRED, GITHUB_TOKEN: BACKUP },
    fetchImpl: fallbackFetch,
    trigger: 'on-demand',
    now: 1797000100000,
  });
  assert.ok(coverage.complete.includes('github:ruleset'));
  assert.equal(coverage.endpoints['github:org:members'], 200);
  assert.equal(Object.values(coverage.endpoints).filter((s) => s === 401).length, 0);
  const gapAlerts = pw.buildCoverageGapAlerts({ coverage, env: { ...ENV, GH_PAT: EXPIRED, GITHUB_TOKEN: BACKUP }, now: 1797000100000 });
  assert.equal(gapAlerts.filter((a) => a.payload.http_status === 401).length, 0);
  const serialized = JSON.stringify({ sent, coverage, gapAlerts });
  assert.equal(serialized.includes(EXPIRED), false);
  assert.equal(serialized.includes(BACKUP), false);
});

test('buildExpiringTokenAlerts warns 14 days before a manual Vercel token expires and ignores non-expiring (null/0), long-lived or browser tokens', () => {
  const now = Date.UTC(2026, 11, 15, 0, 0, 0);
  const alerts = pw.buildExpiringTokenAlerts({
    now,
    items: [
      { provider: 'vercel', kind: 'token', key: 'tok_soon', detail: { name: 'ops-token', origin: 'manual', expiresAt: now + 7 * 86_400_000 } },
      { provider: 'vercel', kind: 'token', key: 'tok_never_null', detail: { name: 'antigravity-agent', origin: 'manual', expiresAt: null } },
      { provider: 'vercel', kind: 'token', key: 'tok_never_undef', detail: { name: 'claude-code', origin: 'manual' } },
      { provider: 'vercel', kind: 'token', key: 'tok_never_empty', detail: { name: 'empty-exp', origin: 'manual', expiresAt: '' } },
      { provider: 'vercel', kind: 'token', key: 'tok_zero', detail: { name: 'zero-exp', origin: 'manual', expiresAt: 0 } },
      { provider: 'vercel', kind: 'token', key: 'tok_far', detail: { name: 'long-token', origin: 'manual', expiresAt: now + 60 * 86_400_000 } },
      { provider: 'vercel', kind: 'token', key: 'tok_web', detail: { name: 'Chrome login', origin: 'github', expiresAt: now + 3 * 86_400_000 } },
    ],
  });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].alertname, pw.TOKEN_EXPIRING_ALERT_NAME);
  assert.equal(alerts[0].severity, 'warning');
  assert.equal(alerts[0].payload.token_id, 'tok_soon');
  assert.equal(alerts[0].payload.days_remaining, 7);
});
