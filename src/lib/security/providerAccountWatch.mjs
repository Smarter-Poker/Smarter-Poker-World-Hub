// PROVIDER ACCOUNT WATCH (2026-12-11, security swarm item 2).
//
// Reads, READ-ONLY and with the credentials this deployment already holds,
// what the accounts that own the platform look like today, and hands one
// snapshot to public.fn_provider_account_observe (Club Arena migration
// 20261212000543), which compares it with a baseline and raises Production
// Alerts for what is new, changed or removed. The first complete listing of
// each kind is the baseline and alerts nothing.
//
//   GitHub  (GH_PAT, else GITHUB_TOKEN): repository rulesets, branch
//           protection, deploy keys, webhooks and collaborators of the four
//           repositories; the Smarter-Software-PIQ organisation's members,
//           app installations and audit log; the account's SSH and GPG keys.
//   Vercel  (VERCEL_TOKEN, VERCEL_TEAM_ID): account tokens (names and
//           scopes; the API never returns a value), team members and roles,
//           integrations, the team's and the account's audit events, and every
//           (principal, app/client) seen acting (a new one is a new device or
//           application signing in).
//   Supabase: management API coverage is not implemented here; the database's own login and
//           privilege surface is read through fn_provider_account_database_roles.
//
// Every endpoint's answer is recorded in the run's coverage. An endpoint the
// credential cannot read is a recorded gap (with the permission it needs),
// never a guess; a kind whose listing was incomplete is never diffed, so a
// failed fetch can never read as "everything was removed". No token, key or
// secret is ever placed in an item, an event, a log line or a response.

import { createHash } from 'node:crypto';
import { alertEventKey, withDestination } from '../operationalAlerts.mjs';
import { runCredentialWatch } from './credentialWatch.mjs';

export const COVERAGE_GAP_ALERT_SOURCE = 'worldhub.provider-account-watch';
export const COVERAGE_GAP_ALERT_NAME = 'ProviderAccountWatchCoverageGap';
export const TOKEN_EXPIRING_ALERT_NAME = 'ProviderAccountTokenExpiringSoon';
export const TOKEN_EXPIRY_WARNING_DAYS = 14;

export const REPOS = [
  'Smarter-Poker/Smarter-Poker-World-Hub',
  'Smarter-Poker/smarter-poker-commander',
  'Smarter-Poker/smarter-poker-workers',
  'Smarter-Software-PIQ/Smarter-Poker-Club-Arena',
];
export const ORG = 'Smarter-Software-PIQ';
export const DEFAULT_VERCEL_TEAM = 'team_SVD8r7AOPH065G3usBxVvrBc';
export const EVENT_LOOKBACK_MS = 3 * 24 * 3600 * 1000;

// What a 403/404 means, and where the missing permission is granted.
export const NEEDS = {
  'github:ruleset': 'fine-grained PAT repository permission "Metadata: read" (already held)',
  'github:branch-protection': 'Check whether classic protection is configured. A 404 can indicate rulesets only. For denied reads check repository permission "Administration: read" on GH_PAT',
  'github:deploy-key': 'fine-grained PAT repository permission "Administration: read" (same place)',
  'github:webhook': 'fine-grained PAT repository permission "Webhooks: read" (same place)',
  'github:collaborator': 'fine-grained PAT repository permission "Administration: read" (same place)',
  'github:org-member': 'fine-grained PAT organization permission "Members: read" for Smarter-Software-PIQ (same place)',
  'github:app-installation': 'fine-grained PAT organization permission "Administration: read" for Smarter-Software-PIQ (same place)',
  'github:audit-log': 'GitHub Enterprise Cloud plan for Smarter-Software-PIQ plus organization permission "Administration: read"; the account security log has no REST API at all',
  'github:ssh-key': 'fine-grained PAT account permission "Git SSH keys: read" (same place)',
  'github:gpg-key': 'fine-grained PAT account permission "GPG keys: read" (same place)',
  'supabase:management': 'Management API coverage is not implemented. Setting SUPABASE_ACCESS_TOKEN alone cannot enable it',
};

// Vercel audit event types that are always worth a look. Everything else is
// still seen (for the new-client check) but does not alert by itself.
export const SENSITIVE_VERCEL_EVENTS = [
  /^user-token-/, /^user-tokens-/, /^team-member-/, /^team-mfa-/, /^team-saml/, /^user-mfa-/,
  /^integration-(installation|configuration|scope|secret|access-token|previous-secret)/, /^oauth-app-/,
  /^login-connection-/, /^unlink-login-connection$/, /^sso-login$/, /^saml-/, /^admin-saml-/,
  /^access-group-/, /^project-member-/, /^edge-config-token-/, /^global-config-token-/,
  /^connect-(import-tokens|revoke-all-tokens|create-connector)$/, /^vercel-app-tokens-revoked$/,
  /^password-protection-disabled$/, /^env-variable-read(?!:cli:env:ls$)/, /^storage-access-token-set$/,
];
export const isSensitiveVercelEvent = (type) => SENSITIVE_VERCEL_EVENTS.some((re) => re.test(String(type || '')));

function stable(v) {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])]));
  return v;
}
export async function fingerprintOf(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(stable(value)));
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Vercel CLI distinguishes rejected credentials and SAML from an ordinary
// forbidden response. Only these fixed classifications may leave this reader.
// Never persist provider messages, team IDs, redirect URLs or token fragments.
async function vercelDenial(response) {
  let body;
  try {
    body = await response.json();
  } catch {
    // HTML errors and interrupted bodies must not mask a known HTTP status.
    return 'unknown';
  }
  const error = body?.error ?? body?.err;
  if (error?.invalidToken === true) return 'invalid_token';
  if (error?.missingToken === true) return 'missing_token';
  if (error?.saml === true) return 'saml_required';
  if (error?.code === 'not_authorized_for_scope') return 'not_authorized_for_scope';
  if (error?.reason === 'scope_not_accessible') return 'scope_not_accessible';
  if (error?.reason === 'permission_denied') return 'permission_denied';
  if (error?.code === 'forbidden') return 'forbidden';
  if (error?.code === 'unauthorized') return 'unauthorized';
  return 'unknown';
}

/** A JSON reader that records every endpoint's status in coverage and never throws. */
export function makeReader({ fetchImpl = globalThis.fetch, coverage, timeoutMs = 10_000, signal }) {
  return async function read(label, url, headers) {
    try {
      const res = await fetchImpl(url, { headers, signal: signal ?? AbortSignal.timeout(timeoutMs) });
      coverage.endpoints[label] = res.status;
      if (!res.ok) {
        if (label.startsWith('vercel:') && (res.status === 401 || res.status === 403)) {
          coverage.denials ??= {};
          coverage.denials[label] = await vercelDenial(res);
        }
        return null;
      }
      return await res.json();
    } catch (err) {
      coverage.endpoints[label] = `error: ${String(err?.name || 'fetch failed')}`;
      return null;
    }
  };
}

function newCoverage() {
  return { complete: [], alert_on_removal: [], accumulate: [], events_complete: [], endpoints: {}, gaps: {} };
}
function gap(coverage, kind) {
  coverage.gaps[kind] = NEEDS[kind] || 'not readable with the configured credential';
}

export async function collectGithub({ token, fetchImpl, coverage }) {
  const items = [];
  if (!token) {
    for (const k of Object.keys(NEEDS).filter((k) => k.startsWith('github:'))) gap(coverage, k);
    coverage.gaps['github:token'] = 'GH_PAT (or GITHUB_TOKEN) is not set in this deployment';
    return items;
  }
  const read = makeReader({ fetchImpl, coverage });
  // A read that only adds to an item. Its failure is no blind spot, so it is kept apart from the watched endpoints.
  coverage.extra ??= { endpoints: {} };
  const readExtra = makeReader({ fetchImpl, coverage: coverage.extra });
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const api = (p) => `https://api.github.com${p}`;
  const okKinds = new Map();
  const mark = (kind, ok) => okKinds.set(kind, (okKinds.get(kind) ?? true) && ok);

  for (const repo of REPOS) {
    const list = await read(`github:${repo}:rulesets`, api(`/repos/${repo}/rulesets?per_page=100&includes_parents=true`), h);
    mark('ruleset', Array.isArray(list));
    for (const rs of Array.isArray(list) ? list : []) {
      const detail = await read(`github:${repo}:ruleset:${rs.id}`, api(`/repos/${repo}/rulesets/${rs.id}`), h);
      mark('ruleset', !!detail);
      if (!detail) continue;
      const d = { repo, id: rs.id, name: detail.name, target: detail.target, enforcement: detail.enforcement,
        source: detail.source, conditions: detail.conditions, rules: detail.rules, bypass_actors: detail.bypass_actors ?? null };
      // Who made each version, newest first. Not part of the fingerprint: it only tells the database
      // (Club Arena 20270101194500) whether our own account made the change. Unread stays null, which is told.
      const history = await readExtra(`github:${repo}:ruleset-history:${rs.id}`, api(`/repos/${repo}/rulesets/${rs.id}/history?per_page=30`), h);
      const madeBy = Array.isArray(history)
        ? history.map((v) => ({ at: v.updated_at ?? null, actor: v.actor?.type && v.actor?.id ? `${v.actor.type}:${v.actor.id}` : null }))
        : null;
      items.push({ provider: 'github', kind: 'ruleset', key: `${repo}#${rs.id}`, fingerprint: await fingerprintOf(d), detail: d, made_by: madeBy,
        summary: `GitHub ruleset "${detail.name}" on ${repo}` });
    }
    const prot = await read(`github:${repo}:branch-protection`, api(`/repos/${repo}/branches/main/protection`), h);
    mark('branch-protection', !!prot);
    if (prot) {
      const d = { repo, protection: prot };
      items.push({ provider: 'github', kind: 'branch-protection', key: `${repo}:main`, fingerprint: await fingerprintOf(d), detail: { repo },
        summary: `Branch protection of ${repo} main` });
    }
    const keys = await read(`github:${repo}:deploy-keys`, api(`/repos/${repo}/keys?per_page=100`), h);
    mark('deploy-key', Array.isArray(keys));
    for (const k of Array.isArray(keys) ? keys : []) {
      const d = { repo, title: k.title, read_only: k.read_only, created_at: k.created_at };
      items.push({ provider: 'github', kind: 'deploy-key', key: `${repo}#${k.id}`, fingerprint: await fingerprintOf(d), detail: d,
        summary: `New deploy key "${k.title}" on ${repo}${k.read_only ? '' : ' (WRITE access)'}` });
    }
    const hooks = await read(`github:${repo}:hooks`, api(`/repos/${repo}/hooks?per_page=100`), h);
    mark('webhook', Array.isArray(hooks));
    for (const w of Array.isArray(hooks) ? hooks : []) {
      const d = { repo, url: w.config?.url, events: w.events, active: w.active };
      items.push({ provider: 'github', kind: 'webhook', key: `${repo}#${w.id}`, fingerprint: await fingerprintOf(d), detail: d,
        summary: `Webhook on ${repo} to ${w.config?.url}` });
    }
    const collab = await read(`github:${repo}:collaborators`, api(`/repos/${repo}/collaborators?per_page=100&affiliation=all`), h);
    mark('collaborator', Array.isArray(collab));
    for (const c of Array.isArray(collab) ? collab : []) {
      const d = { repo, login: c.login, role: c.role_name };
      items.push({ provider: 'github', kind: 'collaborator', key: `${repo}:${c.login}`, fingerprint: await fingerprintOf(d), detail: d,
        summary: `${c.login} has ${c.role_name} on ${repo}` });
    }
  }

  const members = await read('github:org:members', api(`/orgs/${ORG}/members?per_page=100&role=all`), h);
  const admins = await read('github:org:admins', api(`/orgs/${ORG}/members?per_page=100&role=admin`), h);
  // A token without "Members: read" sees only public members (often none): an
  // empty list cannot be told from "no members", so an empty answer is a gap.
  const memberOk = Array.isArray(members) && members.length > 0 && Array.isArray(admins);
  mark('org-member', memberOk);
  if (memberOk) {
    const adminSet = new Set(admins.map((a) => a.login));
    for (const m of members) {
      const d = { org: ORG, login: m.login, role: adminSet.has(m.login) ? 'admin' : 'member' };
      items.push({ provider: 'github', kind: 'org-member', key: `${ORG}:${m.login}`, fingerprint: await fingerprintOf(d), detail: d,
        summary: `${m.login} is ${d.role} of ${ORG}` });
    }
  }
  const inst = await read('github:org:installations', api(`/orgs/${ORG}/installations?per_page=100`), h);
  mark('app-installation', !!inst && Array.isArray(inst.installations));
  for (const i of inst?.installations || []) {
    const d = { org: ORG, app: i.app_slug, permissions: i.permissions, events: i.events, repository_selection: i.repository_selection };
    items.push({ provider: 'github', kind: 'app-installation', key: `${ORG}#${i.id}`, fingerprint: await fingerprintOf(d), detail: d,
      summary: `GitHub App "${i.app_slug}" installed on ${ORG}` });
  }
  const audit = await read('github:org:audit-log', api(`/orgs/${ORG}/audit-log?per_page=1`), h);
  mark('audit-log', Array.isArray(audit));
  const ssh = await read('github:user:ssh-keys', api('/user/keys?per_page=100'), h);
  mark('ssh-key', Array.isArray(ssh));
  for (const k of Array.isArray(ssh) ? ssh : []) {
    const d = { title: k.title, created_at: k.created_at, read_only: k.read_only ?? null };
    items.push({ provider: 'github', kind: 'ssh-key', key: String(k.id), fingerprint: await fingerprintOf(d), detail: d,
      summary: `New SSH key "${k.title}" on the GitHub account` });
  }
  const gpg = await read('github:user:gpg-keys', api('/user/gpg_keys?per_page=100'), h);
  mark('gpg-key', Array.isArray(gpg));
  for (const k of Array.isArray(gpg) ? gpg : []) {
    const d = { key_id: k.key_id, created_at: k.created_at };
    items.push({ provider: 'github', kind: 'gpg-key', key: String(k.id), fingerprint: await fingerprintOf(d), detail: d,
      summary: `New GPG key ${k.key_id} on the GitHub account` });
  }

  for (const [kind, ok] of okKinds) {
    if (kind === 'audit-log') {
      if (!ok) gap(coverage, 'github:audit-log');
      continue;
    }
    if (ok) {
      coverage.complete.push(`github:${kind}`);
      if (['ruleset', 'branch-protection', 'org-member', 'collaborator', 'app-installation'].includes(kind)) {
        coverage.alert_on_removal.push(`github:${kind}`);
      }
    } else gap(coverage, `github:${kind}`);
  }
  return items;
}

function viaKey(e) {
  const via = Array.isArray(e.via) && e.via.length ? e.via.map((v) => v.clientId || v.id || v.name).filter(Boolean).sort().join('+') : 'dashboard';
  return `${e.principalId || e.userId || 'unknown'}|${via}`;
}

// RPC limits are hard boundaries. A partial inventory must not be compared
// against a complete baseline, and a partial event feed must not move the cursor.
const MAX_ITEMS = 2000;
const MAX_EVENTS = 1000;
const PAGE_SIZE = 100;

// Vercel's tokens CLI passes the opaque next cursor as "until" without a
// team. Members use numeric cursors or just totalCount and an empty pagination.
async function collectInventory(read, label, url, field, key) {
  const rows = new Map();
  const cursors = new Set();
  const request = new URL(url);
  // Vercel's token list takes `kind` and `status` only and answers 400 to a limit.
  // A dead key's 403 hid that until the key was replaced on 2026-12-26.
  const pageMax = field === 'tokens' ? MAX_ITEMS : PAGE_SIZE;
  if (field !== 'tokens') request.searchParams.set('limit', String(PAGE_SIZE));
  let total;
  for (let page = 0; page < MAX_ITEMS / PAGE_SIZE; page++) {
    const body = await read(label, request.href);
    const batch = body?.[field];
    const meta = body?.pagination ?? (field === 'members' && Number.isSafeInteger(body?.totalCount) ? {} : null);
    if (!Array.isArray(batch) || batch.length > pageMax || !meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
    if (meta.count !== undefined && meta.count !== batch.length) return null;
    if (field === 'members' && body.totalCount !== undefined) {
      if (!Number.isSafeInteger(body.totalCount) || body.totalCount < 0 ||
        (total !== undefined && total !== body.totalCount)) return null;
      total = body.totalCount;
    }
    if (total === undefined && meta.count === undefined) return null;
    for (const row of batch) {
      const id = row?.[key];
      if (typeof id !== 'string' || !id || rows.has(id)) return null;
      rows.set(id, row);
    }
    if (meta.next == null) {
      if (meta.hasNext !== undefined && meta.hasNext !== false) return null;
      if (total === undefined ? meta.next !== null : rows.size !== total) return null;
      return [...rows.values()];
    }
    if (!batch.length || (total !== undefined && rows.size >= total) ||
      (meta.hasNext !== undefined && meta.hasNext !== true)) return null;
    const cursor = meta.next;
    if (!(Number.isSafeInteger(cursor) && cursor > 0) &&
      !(field === 'tokens' && typeof cursor === 'string' && cursor.length > 0)) return null;
    if (cursors.has(String(cursor))) return null;
    cursors.add(String(cursor));
    request.searchParams.set('until', String(cursor));
  }
  return null;
}

// /v3/events returns newest first, with no pagination metadata. Overlap the
// oldest millisecond so a tied timestamp split across pages cannot be skipped.
async function collectEventFeed(read, label, url, since) {
  const request = new URL(url);
  request.searchParams.set('limit', String(PAGE_SIZE));
  request.searchParams.set('withPayload', 'true');
  request.searchParams.set('since', new Date(since).toISOString());
  const events = new Map();
  let oldest = Infinity;
  for (let page = 0; page < MAX_EVENTS / PAGE_SIZE + 2; page++) {
    const body = await read(label, request.href);
    if (!validEvents(body) || body.events.length > PAGE_SIZE) return null;
    let previous = Infinity;
    for (const event of body.events) {
      if (event.createdAt < since || event.createdAt > previous) return null;
      previous = event.createdAt;
      events.set(event.id, event);
    }
    if (events.size > MAX_EVENTS) return null;
    if (body.events.length < PAGE_SIZE) return events;
    if (previous >= oldest) return null;
    oldest = previous;
    request.searchParams.set('until', new Date(oldest + 1).toISOString());
  }
  return null;
}

function validEvents(body) {
  return Array.isArray(body?.events) && body.events.every(event =>
    typeof event?.id === 'string' && event.id.length > 0 &&
    Number.isSafeInteger(event.createdAt) && Number.isFinite(new Date(event.createdAt + 1).valueOf()) &&
    (event.via == null || (Array.isArray(event.via) && event.via.every(v => v && typeof v === 'object')))
  );
}

export async function collectVercel({ token, teamId, fetchImpl, coverage, now = Date.now() }) {
  const items = [];
  const events = [];
  if (!token) {
    coverage.gaps['vercel:token'] = 'VERCEL_TOKEN is not set in this deployment';
    return { items, events };
  }
  // Parallel independent feeds share one request budget across all pages.
  const request = makeReader({ fetchImpl, coverage, signal: AbortSignal.timeout(10_000) });
  const h = { Authorization: `Bearer ${token}` };
  const read = (label, url) => request(label, url, h);
  const api = (p) => `https://api.vercel.com${p}`;
  const team = encodeURIComponent(teamId || DEFAULT_VERCEL_TEAM);
  const since = now - EVENT_LOOKBACK_MS;
  const [tokens, members, integ, teamEvents, userEvents] = await Promise.all([
    collectInventory(read, 'vercel:user-tokens', api('/v6/user/tokens?status=active'), 'tokens', 'id'),
    collectInventory(read, 'vercel:team-members', api('/v3/teams/' + team + '/members'), 'members', 'uid'),
    read('vercel:integrations', api('/v1/integrations/configurations?view=account&teamId=' + team)),
    collectEventFeed(read, 'vercel:team-events', api('/v3/events?teamId=' + team), since),
    collectEventFeed(read, 'vercel:user-events', api('/v3/events'), since),
  ]);

  if (tokens &&
    tokens.every(t => typeof t.name === 'string' && typeof t.type === 'string' &&
      (t.scopes == null || (Array.isArray(t.scopes) && t.scopes.every(s =>
        s?.type === 'user' || (s?.type === 'team' && typeof s.teamId === 'string')))))) {
    for (const t of tokens) {
      // Only stable grants belong in the fingerprint, never last use,
      // token fragments or the nested step-up authentication metadata.
      const scopes = t.scopes?.map(({ type, teamId, origin, createdAt, expiresAt }) =>
        ({ type, teamId, origin, createdAt, expiresAt }));
      const d = { name: t.name, type: t.type, origin: t.origin, scopes, expiresAt: t.expiresAt ?? null, createdAt: t.createdAt };
      items.push({ provider: 'vercel', kind: 'token', key: String(t.id), fingerprint: await fingerprintOf(d), detail: d,
        summary: `New Vercel token "${t.name}"` });
    }
    coverage.complete.push('vercel:token');
  } else gap(coverage, 'vercel:token');

  if (members &&
    members.every(m => typeof m.username === 'string' && typeof m.role === 'string' &&
      typeof m.confirmed === 'boolean')) {
    for (const m of members) {
      const d = { username: m.username, role: m.role, teamRoles: m.teamRoles ?? null, confirmed: m.confirmed, mfaEnabled: m.mfaEnabled ?? null };
      items.push({ provider: 'vercel', kind: 'member', key: String(m.uid), fingerprint: await fingerprintOf(d), detail: d,
        summary: `Vercel team member ${m.username}: ${m.role}${m.confirmed === false ? ' (pending)' : ''}` });
    }
    coverage.complete.push('vercel:member');
    coverage.alert_on_removal.push('vercel:member');
  } else gap(coverage, 'vercel:member');

  if (Array.isArray(integ) && integ.every(c => typeof c?.id === 'string' && c.id.length > 0)) {
    for (const c of integ) {
      const d = { slug: c.slug, scopes: c.scopes ?? null, projects: c.projects ?? null, projectSelection: c.projectSelection ?? null };
      items.push({ provider: 'vercel', kind: 'integration', key: String(c.id), fingerprint: await fingerprintOf(d), detail: d,
        summary: `Vercel integration "${c.slug}"` });
    }
    coverage.complete.push('vercel:integration');
    coverage.alert_on_removal.push('vercel:integration');
  } else gap(coverage, 'vercel:integration');

  const combined = teamEvents && userEvents ? new Map([...teamEvents, ...userEvents]) : null;
  const haveEvents = combined && combined.size <= MAX_EVENTS;
  const all = haveEvents ? combined.values() : [];
  const clients = new Map();
  for (const e of all) {
    const id = e.id;
    events.push({
      provider: 'vercel', id, type: e.type, at: new Date(e.createdAt).toISOString(), sensitive: isSensitiveVercelEvent(e.type),
      summary: `Vercel: ${String(e.text || e.type).slice(0, 300)}`,
      detail: { type: e.type, principal: e.principal?.username ?? null, via: (e.via || []).map((v) => v.name).slice(0, 5) },
    });
    const k = viaKey(e);
    if (!clients.has(k)) clients.set(k, { principal: e.principal?.username ?? e.user?.username ?? null, via: (e.via || []).map((v) => v.name) });
  }
  for (const [k, d] of clients) {
    items.push({ provider: 'vercel', kind: 'access-client', key: k, fingerprint: 'seen', detail: d, severity: 'warning',
      summary: `New app or device acting on Vercel: ${d.principal || 'unknown'} via ${d.via.join(', ') || 'dashboard'}` });
  }
  if (haveEvents) {
    coverage.events_complete.push('vercel');
    coverage.complete.push('vercel:access-client');
    coverage.accumulate.push('vercel:access-client');
  } else if (combined) {
    coverage.gaps['vercel:events'] = 'Combined event feeds exceed the observation limit. Watermark unchanged.';
  } else {
    coverage.gaps['vercel:events'] = 'Team and user event feeds must both be complete. Watermark unchanged.';
  }
  coverage.gaps['vercel:sign-in-location'] = 'Vercel audit events carry no IP address, country or ASN, so a sign-in from a new country/ASN cannot be told from this API; a new principal/app/client acting is watched instead';
  return { items, events };
}

export async function supabaseRpc({ url, key, fetchImpl = globalThis.fetch }, fn, args) {
  const res = await fetchImpl(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args || {}),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${fn} refused (HTTP ${res.status})`);
  return res.json();
}

export function providerForEndpoint(label) {
  const clean = String(label || '').toLowerCase();
  if (clean.startsWith('github:')) return 'github';
  if (clean.startsWith('vercel:')) return 'vercel';
  if (clean.startsWith('supabase:')) return 'supabase';
  return 'unknown';
}

export function githubCandidateTokens(env = {}) {
  const seen = new Set();
  const out = [];
  for (const raw of [env.GH_PAT, env.GITHUB_TOKEN, env.AUTOFIX_GITHUB_TOKEN]) {
    const token = String(raw || '').trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

export function isProviderConfigured(provider, env = {}) {
  if (provider === 'github') return githubCandidateTokens(env).length > 0;
  if (provider === 'vercel') return Boolean(String(env.VERCEL_TOKEN || '').trim());
  if (provider === 'supabase') return Boolean(String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || env.SUPABASE_ACCESS_TOKEN || '').trim());
  return false;
}

/**
 * Build deduplicated Production Alerts whenever a CONFIGURED provider returns
 * HTTP 401 or 403 on one or more watched endpoints so blind spots never go
 * silent. Grouped by (provider, http_status). payload.problem_key names the
 * problem (that pair and the exact failing endpoints), so the alert store keeps
 * one open row while it lasts, not one a day. Never includes tokens, keys, or
 * secrets.
 */
export function buildCoverageGapAlerts({ coverage, env = {}, now = Date.now() } = {}) {
  const endpoints = coverage?.endpoints && typeof coverage.endpoints === 'object' ? coverage.endpoints : {};
  const gaps = coverage?.gaps && typeof coverage.gaps === 'object' ? coverage.gaps : {};
  const grouped = new Map();

  for (const [label, status] of Object.entries(endpoints)) {
    if (status !== 401 && status !== 403) continue;
    const provider = providerForEndpoint(label);
    if (!isProviderConfigured(provider, env)) continue;
    const groupKey = `${provider}:${status}`;
    if (!grouped.has(groupKey)) grouped.set(groupKey, { provider, status, endpoints: [] });
    grouped.get(groupKey).endpoints.push(label);
  }

  const utcDay = new Date(now).toISOString().slice(0, 10);
  const alerts = [];
  for (const { provider, status, endpoints: failing } of grouped.values()) {
    const sortedEndpoints = [...failing].sort();
    const providerGaps = Object.fromEntries(
      Object.entries(gaps)
        .filter(([k]) => k.startsWith(`${provider}:`))
        .sort(([a], [b]) => a.localeCompare(b))
    );
    // Diagnostic evidence can change between reads of the same incident.
    // Keep it out of the event key and separate by provider and HTTP status.
    const denials = Object.fromEntries(sortedEndpoints
      .filter(label => coverage.denials?.[label])
      .map(label => [label, coverage.denials[label]]));
    const eventKey = alertEventKey({
      source: COVERAGE_GAP_ALERT_SOURCE,
      alertname: COVERAGE_GAP_ALERT_NAME,
      provider,
      http_status: status,
      endpoints: sortedEndpoints,
      day: utcDay,
    });
    alerts.push({
      source: COVERAGE_GAP_ALERT_SOURCE,
      event_key: eventKey,
      alertname: COVERAGE_GAP_ALERT_NAME,
      status: 'firing',
      severity: status === 401 ? 'critical' : 'warning',
      payload: withDestination({
        problem_key: `coverage-gap:${provider}:${status}:${createHash('sha256').update(sortedEndpoints.join(',')).digest('hex')}`,
        summary: `Provider account watch received HTTP ${status} from configured ${provider} credential on ${sortedEndpoints.length} endpoint(s)`,
        provider,
        http_status: status,
        endpoint_count: sortedEndpoints.length,
        // The resolver must verify every failed endpoint before recovery.
        endpoints: sortedEndpoints,
        gaps: providerGaps,
        ...(Object.keys(denials).length ? { denials } : {}),
        next_step: provider === 'vercel'
          ? 'Check the denial codes in the latest run and verify the existing VERCEL_TOKEN identity, expiry, team access and SSO requirements in hub-vanguard production. Recheck with the provider probe.'
          : status === 401
            ? `Rotate or repair the expired/revoked ${provider} token in Vercel hub-vanguard env and re-run /api/internal/provider-account-watch?trigger=on-demand.`
            : `Grant the missing read-only scopes listed in gaps for the ${provider} credential so provider-account-watch has full visibility.`,
      }),
    });
  }
  return alerts;
}

/**
 * Build deduplicated Production Alerts when any manual Vercel API token is
 * within TOKEN_EXPIRY_WARNING_DAYS (14 days) of expiry so credentials are
 * rotated before they turn into HTTP 401/403 blind spots. Never includes any
 * token secret (Vercel's /v6/user/tokens API never returns values).
 */
export function buildExpiringTokenAlerts({ items = [], now = Date.now(), warningDays = TOKEN_EXPIRY_WARNING_DAYS } = {}) {
  const cutoffMs = now + warningDays * 86_400_000;
  const utcDay = new Date(now).toISOString().slice(0, 10);
  const alerts = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.provider !== 'vercel' || item?.kind !== 'token') continue;
    if (item?.detail?.origin !== 'manual') continue;
    const rawExp = item?.detail?.expiresAt;
    if (rawExp === null || rawExp === undefined || rawExp === '') continue;
    const exp = Number(rawExp);
    if (!Number.isFinite(exp) || exp <= 0 || exp > cutoffMs) continue;
    const daysRemaining = Math.max(0, Math.ceil((exp - now) / 86_400_000));
    const tokenName = String(item?.detail?.name || item?.key || 'unknown').slice(0, 120);
    const expiresAtIso = new Date(exp).toISOString();
    alerts.push({
      source: COVERAGE_GAP_ALERT_SOURCE,
      event_key: alertEventKey({
        source: COVERAGE_GAP_ALERT_SOURCE,
        alertname: TOKEN_EXPIRING_ALERT_NAME,
        provider: 'vercel',
        token_id: String(item.key || ''),
        day: utcDay,
      }),
      alertname: TOKEN_EXPIRING_ALERT_NAME,
      status: 'firing',
      severity: 'warning',
      payload: withDestination({
        problem_key: `token-expiring:vercel:${item.key || tokenName}:${expiresAtIso}`,
        summary: `Manual Vercel token "${tokenName}" expires in ${daysRemaining} day(s) (${expiresAtIso.slice(0, 10)})`,
        provider: 'vercel',
        token_id: String(item.key || ''),
        token_name: tokenName,
        expires_at: expiresAtIso,
        days_remaining: daysRemaining,
        next_step: `Rotate "${tokenName}" before ${expiresAtIso.slice(0, 10)} in Vercel account settings and update scripts/ci/vercel-env-baseline.json if stored in hub-vanguard.`,
      }),
    });
  }
  return alerts;
}

export async function runProviderAccountWatch({ env = process.env, fetchImpl = globalThis.fetch, trigger = 'scheduled', now = Date.now(), confirmMs } = {}) {
  const coverage = newCoverage();
  const supabase = { url: String(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '').trim(), key: String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim(), fetchImpl };
  if (!supabase.url || !supabase.key) throw new Error('the database is not configured');

  const ghTokens = githubCandidateTokens(env);
  let githubItems = [];
  if (ghTokens.length <= 1) {
    githubItems = await collectGithub({ token: ghTokens[0] || '', fetchImpl, coverage });
  } else {
    let bestItems = [];
    let bestCoverage = null;
    for (const candidate of ghTokens) {
      const attemptCoverage = newCoverage();
      const attemptItems = await collectGithub({ token: candidate, fetchImpl, coverage: attemptCoverage });
      const ghStatuses = Object.entries(attemptCoverage.endpoints)
        .filter(([k]) => k.startsWith('github:'))
        .map(([, v]) => v);
      bestItems = attemptItems;
      bestCoverage = attemptCoverage;
      if (ghStatuses.length === 0 || ghStatuses.some((s) => s !== 401)) break;
    }
    githubItems = bestItems;
    if (bestCoverage) {
      coverage.complete.push(...bestCoverage.complete);
      coverage.alert_on_removal.push(...bestCoverage.alert_on_removal);
      coverage.accumulate.push(...bestCoverage.accumulate);
      coverage.events_complete.push(...bestCoverage.events_complete);
      Object.assign(coverage.endpoints, bestCoverage.endpoints);
      Object.assign(coverage.gaps, bestCoverage.gaps);
    }
  }
  const vercel = await collectVercel({ token: String(env.VERCEL_TOKEN || '').trim(), teamId: String(env.VERCEL_TEAM_ID || '').trim(), fetchImpl, coverage, now });

  let roleItems = [];
  try {
    roleItems = await supabaseRpc(supabase, 'fn_provider_account_database_roles', {});
    coverage.endpoints['supabase:database-roles'] = 200;
    coverage.complete.push('supabase:database-role');
    coverage.alert_on_removal.push('supabase:database-role');
  } catch (err) {
    coverage.endpoints['supabase:database-roles'] = String(err.message).slice(0, 120);
    coverage.gaps['supabase:database-role'] = 'fn_provider_account_database_roles is not readable (migration 20261212000543 installed?)';
  }
  gap(coverage, 'supabase:management');

  const items = [...githubItems, ...vercel.items, ...(Array.isArray(roleItems) ? roleItems : [])];
  if (items.length > MAX_ITEMS) throw new Error('Provider inventory exceeds observation limit. No partial baseline recorded.');
  const events = vercel.events;
  const result = await supabaseRpc(supabase, 'fn_provider_account_observe', {
    p_trigger: trigger, p_items: items, p_events: events, p_coverage: coverage,
  });

  // Does each provider still accept the credential this deployment holds?
  const credentials = await runCredentialWatch({
    env, fetchImpl, now, supabase, confirmMs, record: (events) => supabaseRpc(supabase, 'fn_record_operational_alerts', { p_events: events }),
  });
  // One alert per credential: a dead or ending one is that watch's row, and the
  // endpoints it can no longer read are not a second problem.
  const dead = new Set(credentials.answers.filter((a) => a.verdict === 'rejected').map((a) => a.provider));
  const ownToken = credentials.answers.find((a) => a.name === 'VERCEL_TOKEN')?.id;

  // Emit deduplicated Production Alerts for any HTTP 401/403 blind spots on configured providers
  // and any manual Vercel API tokens approaching expiry within 14 days.
  const gapAlerts = [
    ...buildCoverageGapAlerts({ coverage, env, now }).filter((a) => !dead.has(a.payload.provider)),
    ...buildExpiringTokenAlerts({ items: vercel.items.filter((i) => !ownToken || i.key !== String(ownToken)), now }),
  ];
  const coverageAlerts = { attempted: gapAlerts.length, recorded: 0 };
  if (gapAlerts.length > 0) {
    try {
      const ids = await supabaseRpc(supabase, 'fn_record_operational_alerts', { p_events: gapAlerts });
      if (Array.isArray(ids)) coverageAlerts.recorded = ids.length;
    } catch (alertErr) {
      console.warn('[provider-account-watch] coverage gap alert could not be recorded:', String(alertErr?.message || alertErr).slice(0, 160));
    }
  }

  return { result, coverage, observed: items.length, events: events.length, coverageAlerts, credentials };
}
