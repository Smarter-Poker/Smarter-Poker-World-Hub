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
import { spawnSync } from 'node:child_process';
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
function fakeFetch({ githubAll = false, vercel = true, rulesetHistory, observe } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, auth: init.headers?.Authorization || init.headers?.authorization });
    if (u.startsWith('https://api.github.com')) {
      const p = u.replace('https://api.github.com', '');
      if (/\/rulesets\?/.test(p)) return json(200, [{ id: 7 }]);
      if (/\/rulesets\/7\/history\?/.test(p)) return rulesetHistory ? json(200, rulesetHistory) : json(403, { message: 'Resource not accessible' });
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
      // As Vercel documents it: any parameter but kind and status is a 400.
      if (u.includes('/v6/user/tokens?') && [...new URL(u).searchParams.keys()].some(k => !['kind', 'status'].includes(k))) return json(400, { error: { code: 'bad_request' } });
      if (u === 'https://api.vercel.com/v6/user/tokens?status=active') return json(200, { pagination: {count: 1, next: null, prev: null}, tokens: [{ id: 'tok1', name: 'SMARTERCLAUDE TOKEN', type: 'token', origin: 'manual', scopes: [{ type: 'team', teamId: 'tt', lastAuthenticatedAt: 99 }, { type: 'user', sudo: { email: 'private@example.invalid' } }], createdAt: 1 }] });
      if (u === `https://api.vercel.com/v3/teams/${pw.DEFAULT_VERCEL_TEAM}/members?limit=100`) return json(200, { members: [{ uid: 'u1', username: 'admin', role: 'OWNER', confirmed: true, mfaEnabled: false }], pagination: { count: 1, hasNext: false, next: null, prev: null } });
      if (u.includes('/integrations/configurations')) return json(200, [{ id: 'icfg1', slug: 'upstash' }]);
      if (u.includes('/v3/events')) {
        const start = Date.parse(new URL(u).searchParams.get('since'));
        return json(200, { events: [
          { id: 'e1', type: 'user-token-created', createdAt: start + 2000, principalId: 'p1', principal: { username: 'admin' }, via: [{ name: 'Vercel CLI', clientId: 'cl_1' }], text: 'You created a token' },
          { id: 'e2', type: 'deployment', createdAt: start + 1000, principalId: 'p1', principal: { username: 'admin' }, via: [] },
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

test('a ruleset says who made each version; when that cannot be read it says nothing and no gap is raised', async () => {
  const snapshot = async (rulesetHistory) => {
    let sent;
    const { coverage } = await pw.runProviderAccountWatch({ env: ENV, now: 1797000100000,
      fetchImpl: fakeFetch({ rulesetHistory, observe: (b) => (sent = b) }) });
    return { coverage, rule: sent.p_items.find((i) => i.kind === 'ruleset') };
  };
  const known = await snapshot([
    { version_id: 2, updated_at: '2026-12-27T00:44:28.923-06:00', actor: { id: 254329056, type: 'User' } },
    { version_id: 1, updated_at: '2026-11-28T14:49:46-06:00', actor: null },
  ]);
  assert.deepEqual(known.rule.made_by, [
    { at: '2026-12-27T00:44:28.923-06:00', actor: 'User:254329056' },
    { at: '2026-11-28T14:49:46-06:00', actor: null },
  ]);
  const unread = await snapshot();
  assert.equal(unread.rule.made_by, null);
  assert.equal(unread.rule.fingerprint, known.rule.fingerprint, 'who made it is no change of the rule');
  assert.ok(!Object.keys(unread.coverage.endpoints).some((k) => k.includes('history')), 'not a watched endpoint, so no coverage alert');
  assert.ok(unread.coverage.complete.includes('github:ruleset'));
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

test('the token list is asked only for what Vercel accepts, so it is really read', async () => {
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch() });
  assert.equal(coverage.endpoints['vercel:user-tokens'], 200);
  assert.ok(coverage.complete.includes('vercel:token'));
});

test('Vercel snapshots retain access scope without private step-up or transient activity data', async () => {
  let sent;
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ observe: b => { sent = b; } }) });
  const token = sent.p_items.find(item => item.provider === 'vercel' && item.kind === 'token');
  assert.deepEqual(token.detail.scopes, [{ type: 'team', teamId: 'tt' }, { type: 'user' }]);
  assert.doesNotMatch(JSON.stringify(sent), /private@example|lastAuthenticatedAt/);
});

test('a partial token or member page and malformed events never advance a baseline or watermark', async () => {
  for (const next of [0, 'another-page']) {
    let sent;
    const base = fakeFetch({ observe: b => { sent = b; } });
    const fetchImpl = async (url, init) => {
      if (url.includes('api.vercel.com')) {
        if (url.includes('/user/tokens')) return json(200, { tokens: [], pagination: { count: 0, next } });
        if (url.includes('/members')) return json(200, { members: [], pagination: { count: 0, next, hasNext: false } });
        if (url.includes('/v3/events?teamId=')) return json(200, { events: [{ id: 'broken', createdAt: 'invalid' }] });
      }
      return base(url, init);
    };
    const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl });
    assert.ok(!coverage.complete.includes('vercel:member'));
    assert.ok(!coverage.complete.includes('vercel:token'));
    assert.ok(!coverage.complete.includes('vercel:access-client'));
    assert.ok(!coverage.alert_on_removal.includes('vercel:member'));
    assert.ok(!coverage.events_complete.includes('vercel'));
    assert.deepEqual(sent.p_events, []);
    assert.ok(coverage.complete.includes('vercel:integration'));
  }
});

test('five forbidden Vercel endpoints remain one actionable alert with the real status', async () => {
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl: fakeFetch({ vercel: false }) });
  const alerts = pw.buildCoverageGapAlerts({ coverage, env: ENV }).filter(a => a.payload.provider === 'vercel');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].payload.http_status, 403);
  assert.equal(alerts[0].payload.endpoint_count, 5);
  assert.match(alerts[0].payload.next_step, /VERCEL_TOKEN/);
  assert.match(coverage.gaps['supabase:management'], /not implemented/i);
});

test('malformed successful inventories do not erase baselines or block independent reads', async () => {
  const base = fakeFetch();
  const pagination = { count: 1, hasNext: false, next: null, prev: null };
  const fetchImpl = async (url, init) => {
    if (url.includes('api.vercel.com')) {
      if (url.includes('/user/tokens')) return json(200, { tokens: [{ id: 't', name: 'token', type: 'token', scopes: [null] }], pagination });
      if (url.includes('/members')) return json(200, { members: [{ uid: 'u' }], pagination });
      if (url.includes('/integrations/')) return json(200, [null]);
    }
    return base(url, init);
  };
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl });
  assert.deepEqual(coverage.complete.filter(k => k.startsWith('vercel:')), ['vercel:access-client']);
  assert.ok(coverage.complete.includes('supabase:database-role'));
});

test('the actual probe requires a persisted run and complete Vercel reads even when the route returns 200', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/provider-account-watch-verify.yml'), 'utf8');
  const script = workflow.match(/node -e '([\s\S]*?)' "\$body_file"/)[1];
  const endpoints = Object.fromEntries(['user-tokens', 'team-members', 'integrations', 'team-events', 'user-events'].map(k => ['vercel:' + k, 200]));
  const complete = ['vercel:member', 'vercel:token', 'vercel:access-client', 'vercel:integration'];
  const probe = (overrides = {}) => spawnSync(process.execPath, ['-e', script.replace('process.argv[1]', '0')], {
    env: {}, input: JSON.stringify({ ok: true, run_id: 1, endpoints, complete, ...overrides }),
  }).status;
  assert.equal(probe(), 0);
  assert.equal(probe({ run_id: null }), 1);
  assert.equal(probe({ complete: complete.slice(1) }), 1);
  assert.equal(probe({ endpoints: { 'github:rulesets': 200 } }), 1);
  for (const status of [403, 404, 'error: TimeoutError']) {
    assert.equal(probe({ endpoints: { ...endpoints, 'vercel:user-events': status } }), 1);
  }
});

test('coverage recovery retains every endpoint even when more than thirty fail', () => {
  const labels = Array.from({ length: 35 }, (_, i) => 'github:owner/repo:ruleset:' + i).sort();
  const coverage = { endpoints: Object.fromEntries(labels.map(label => [label, 403])) };
  const [alert] = pw.buildCoverageGapAlerts({ coverage, env: ENV });
  assert.equal(alert.payload.endpoint_count, labels.length);
  assert.deepEqual(alert.payload.endpoints, labels);
});

test('Vercel 403 reasons reach the run and alert without credentials or changing the incident key', async () => {
  const now = 1797000100000;
  let snapshot;
  let recorded;
  let reads = 0;
  const base = fakeFetch({ observe: body => { snapshot = body; } });
  const fetchImpl = async (url, init) => {
    // The credential itself works; what it may read is this test's subject.
    if (url.endsWith('/user/tokens/current')) return json(200, { token: { id: 'own' } });
    if (url.startsWith('https://api.vercel.com/')) {
      reads++;
      const error = { message: VC, token: VC, teamId: 'do-not-retain', code: 'forbidden' };
      if (url.includes('/user/tokens')) return json(403, { error: { ...error, invalidToken: true } });
      if (url.includes('/members')) return json(403, { err: { ...error, saml: true } });
      if (url.includes('/integrations/')) return json(403, { error: { ...error, code: 'not_authorized_for_scope' } });
      if (url.includes('teamId=')) return json(403, { error: { ...error, missingToken: true } });
      return json(403, { error });
    }
    if (url.endsWith('/fn_record_operational_alerts')) {
      recorded = JSON.parse(init.body).p_events;
      return json(200, recorded.map((_, i) => i + 1));
    }
    return base(url, init);
  };
  const result = await pw.runProviderAccountWatch({ env: ENV, fetchImpl, now });
  const denials = {
    'vercel:user-tokens': 'invalid_token',
    'vercel:team-members': 'saml_required',
    'vercel:integrations': 'not_authorized_for_scope',
    'vercel:team-events': 'missing_token',
    'vercel:user-events': 'forbidden',
  };
  assert.equal(reads, 5);
  assert.deepEqual(snapshot.p_coverage.denials, denials);
  assert.deepEqual(result.coverage.denials, denials);
  const alerts = recorded.filter(a => a.payload.provider === 'vercel');
  assert.equal(alerts.length, 1);
  assert.deepEqual(alerts[0].payload.denials, denials);
  const endpoints = Object.fromEntries(Object.keys(denials).map(label => [label, 403]));
  const [legacy] = pw.buildCoverageGapAlerts({ coverage: { endpoints }, env: ENV, now });
  assert.equal(alerts[0].event_key, legacy.event_key);
  assert.deepEqual(alerts[0].payload.endpoints, Object.keys(denials).sort());
  assert.ok(!recorded.find(a => a.payload.provider === 'github').payload.denials);
  assert.ok(!JSON.stringify({ snapshot, recorded, result }).includes(VC));
  assert.doesNotMatch(JSON.stringify({ snapshot, recorded, result }), /do-not-retain/);
});

test('unknown, malformed or interrupted denial bodies keep numeric statuses and never supply free text', async () => {
  for (const [response, expected] of [
    [json(403, { error: { invalidToken: 'true', saml: 1, missingToken: false, code: VC, reason: VC } }), 'unknown'],
    [new Response('<html>unavailable</html>', { status: 403 }), 'unknown'],
    [{ status: 401, ok: false, json: async () => { throw new Error(VC); } }, 'unknown'],
    [json(401, { error: { code: 'unauthorized', message: VC } }), 'unauthorized'],
    [json(403, { error: { code: 'forbidden', reason: 'scope_not_accessible' } }), 'scope_not_accessible'],
  ]) {
    const coverage = { endpoints: {} };
    const read = pw.makeReader({ coverage, fetchImpl: async () => response });
    assert.equal(await read('vercel:user-events', 'https://example.invalid', {}), null);
    assert.deepEqual(coverage.endpoints, { 'vercel:user-events': response.status });
    assert.deepEqual(coverage.denials, { 'vercel:user-events': expected });
    assert.ok(!JSON.stringify(coverage).includes(VC));
  }
});

test('mixed 401 and 403 responses retain only the matching diagnosis in each group', () => {
  const coverage = {
    endpoints: { 'vercel:user-tokens': 401, 'vercel:team-members': 403 },
    denials: { 'vercel:user-tokens': 'unauthorized', 'vercel:team-members': 'saml_required' },
  };
  const alerts = pw.buildCoverageGapAlerts({ coverage, env: ENV });
  assert.equal(alerts.length, 2);
  const unauthorized = alerts.find(a => a.payload.http_status === 401);
  assert.deepEqual(unauthorized.payload.denials, { 'vercel:user-tokens': 'unauthorized' });
  assert.doesNotMatch(unauthorized.payload.next_step, /expired|revoked/);
  assert.deepEqual(alerts.find(a => a.payload.http_status === 403).payload.denials, { 'vercel:team-members': 'saml_required' });
});

test('members with only totalCount and an empty pagination object require an exact complete inventory', async () => {
  for (const totalCount of [2, 3, 1, undefined]) {
    const base = fakeFetch();
    const members = [true, false].map((confirmed, i) => ({ uid: 'u' + i, username: 'member' + i, role: 'MEMBER', confirmed }));
    const fetchImpl = (url, init) => url.includes('api.vercel.com/v3/teams/')
      ? json(200, { totalCount, members, pagination: {} }) : base(url, init);
    const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl });
    assert.equal(coverage.complete.includes('vercel:member'), totalCount === 2);
    assert.equal(coverage.alert_on_removal.includes('vercel:member'), totalCount === 2);
  }
});

test('Vercel inventories follow encoded opaque token cursors and numeric member cursors without losing scope', async () => {
  let sent;
  const base = fakeFetch({ observe: body => { sent = body; } });
  const cursor = 'cursor+/=?&teamId=injected';
  const seen = [];
  const fetchImpl = (url, init) => {
    const u = new URL(url);
    if (u.host === 'api.vercel.com' && (u.pathname.endsWith('/tokens') || u.pathname.endsWith('/members'))) {
      const next = u.searchParams.get('until');
      seen.push([u.pathname, next]);
      if (u.pathname.endsWith('/tokens')) {
        assert.equal(u.searchParams.get('status'), 'active');
        assert.equal(u.searchParams.has('limit'), false, 'Vercel answers 400 to a limit here');
        assert.equal(u.searchParams.has('teamId'), false);
        const tokens = [{ id: next ? 'second' : 'first', name: 'fixture', type: 'token' }];
        return json(200, { tokens, pagination: { count: 1, next: next ? null : cursor } });
      }
      const members = [{ uid: next ? 'pending' : 'confirmed', username: 'member', role: 'MEMBER', confirmed: !next }];
      return json(200, { members, totalCount: 2, pagination: { count: 1, hasNext: !next, next: next ? null : 101 } });
    }
    return base(url, init);
  };
  await pw.runProviderAccountWatch({ env: ENV, fetchImpl });
  assert.equal(seen.length, 4);
  assert.deepEqual(seen.map(entry => entry[1]).filter(Boolean).sort(), ['101', cursor]);
  assert.deepEqual(sent.p_items.filter(r => r.provider === 'vercel' && r.kind === 'token').map(r => r.key), ['first', 'second']);
  assert.deepEqual(sent.p_items.filter(r => r.provider === 'vercel' && r.kind === 'member').map(r => r.key), ['confirmed', 'pending']);
  assert.ok(!JSON.stringify(sent).includes(cursor));
});

test('a repeated inventory cursor or denied continuation leaves the whole kind unobserved', async () => {
  for (const denied of [false, true]) {
    let pages = 0;
    let sent;
    const base = fakeFetch({ observe: body => { sent = body; } });
    const fetchImpl = (url, init) => {
      if (!url.includes('/v6/user/tokens')) return base(url, init);
      if (++pages > 1 && denied) return json(403, { error: { invalidToken: true } });
      return json(200, { tokens: [{ id: 'key' + pages, name: 'fixture', type: 'token' }], pagination: { count: 1, next: 'loop' } });
    };
    const { coverage } = await pw.runProviderAccountWatch({ env: ENV, fetchImpl });
    assert.equal(pages, 2);
    assert.ok(!coverage.complete.includes('vercel:token'));
    assert.ok(!sent.p_items.some(row => row.kind === 'token'));
    assert.equal(coverage.endpoints['vercel:user-tokens'], denied ? 403 : 200);
    if (denied) assert.equal(coverage.denials['vercel:user-tokens'], 'invalid_token');
  }
});

test('full descending event pages overlap the boundary, include older sensitive events, and deduplicate both feeds', async () => {
  const now = 1797000100000;
  const rows = Array.from({ length: 103 }, (_, i) => ({
    id: 'event-' + i, createdAt: now - 2 * Math.floor((i + 1) / 2),
    type: i === 102 ? 'user-token-created' : 'deployment', via: null,
  }));
  let sent;
  const base = fakeFetch({ observe: body => { sent = body; } });
  const queries = [];
  const fetchImpl = (url, init) => {
    if (!url.includes('/v3/events')) return base(url, init);
    const params = new URL(url).searchParams;
    const until = params.get('until');
    queries.push({ since: params.get('since'), until });
    const events = rows.filter(e => !until || e.createdAt < Date.parse(until)).slice(0, 100);
    return json(200, { events });
  };
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, now, fetchImpl });
  assert.equal(queries.length, 4);
  assert.ok(queries.every(q => q.since === new Date(now - pw.EVENT_LOOKBACK_MS).toISOString()));
  assert.equal(queries.filter(q => q.until === new Date(rows[99].createdAt + 1).toISOString()).length, 2);
  assert.ok(coverage.events_complete.includes('vercel'));
  assert.equal(sent.p_events.length, 103);
  assert.equal(sent.p_events.find(e => e.id === 'event-102').sensitive, true);
});

test('a stuck full event page never advances the shared watermark', async () => {
  const now = 1797000100000;
  const events = Array.from({ length: 100 }, (_, i) => ({ id: String(i), createdAt: now - i }));
  let sent;
  const base = fakeFetch({ observe: body => { sent = body; } });
  const fetchImpl = (url, init) => url.includes('/v3/events?teamId=') ? json(200, { events }) : base(url, init);
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, now, fetchImpl });
  assert.ok(!coverage.events_complete.includes('vercel'));
  assert.ok(!coverage.complete.includes('vercel:access-client'));
  assert.deepEqual(sent.p_events, []);
});

test('the combined observation bounds cannot silently trim a complete event feed or inventory', async () => {
  const now = 1797000100000;
  let sent;
  const base = fakeFetch({ observe: body => { sent = body; } });
  const fetchImpl = (url, init) => {
    if (!url.includes('/v3/events')) return base(url, init);
    const params = new URL(url).searchParams;
    const until = params.get('until');
    const events = Array.from({ length: 501 }, (_, i) => ({
      id: (params.has('teamId') ? 'team' : 'user') + i, createdAt: now - i,
    })).filter(e => !until || e.createdAt < Date.parse(until)).slice(0, 100);
    return json(200, { events });
  };
  const { coverage } = await pw.runProviderAccountWatch({ env: ENV, now, fetchImpl });
  assert.deepEqual(sent.p_events, []);
  assert.deepEqual(coverage.events_complete, []);
  assert.match(coverage.gaps['vercel:events'], /observation limit/);
  sent = null;
  const overflow = (url, init) => url.endsWith('/fn_provider_account_database_roles')
    ? json(200, Array.from({ length: 2000 }, (_, i) => ({ key: String(i) }))) : base(url, init);
  await assert.rejects(pw.runProviderAccountWatch({ env: ENV, now, fetchImpl: overflow }), /inventory exceeds/);
  assert.equal(sent, null);
});
