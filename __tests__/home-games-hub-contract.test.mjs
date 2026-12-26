/**
 * Home Games cross-app contract, World Hub side (2026-12-17).
 *
 * The World Hub reaches the Club Commander Home Games API through the
 * /api/commander/* rewrite. __tests__/contracts/home-games-hub-contract.json
 * (byte-identical to Commander's tests/contracts/home-games-hub-contract.json)
 * lists, per route and method, what this repo sends and what it reads.
 * Commander proves its handlers accept those requests and answer those fields
 * (tests/unit/homeGamesHubContract.test.js there). This file proves the other
 * half: every call site in src/ and pages/ reaches a route and method the
 * contract lists, sends no literal body field outside it, every caller the
 * contract names still calls its route, and the fields the contract says this
 * repo reads are named in those callers.
 *
 * Why: the Hub's own comments record the breakages a contract would have
 * caught ("members API only allows PUT (was PATCH -> 405)", "the events API
 * requires scheduled_date and start_time as SEPARATE fields", "read BOTH
 * response shapes"), and on 2026-12-17 the contract found that every Message
 * button (home-games/[id], [id]/manage, [id]/roster) read a dm_url the
 * Commander route never returned.
 *
 * To change a field: edit the JSON in BOTH repositories in the same pair of
 * pull requests (Commander first), then the call site.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { MANAGE_DIR, MANAGE_PAGE } from './helpers/home-game-manage-source.mjs';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contractPath = path.join(repoRoot, '__tests__', 'contracts', 'home-games-hub-contract.json');
const contractText = readFileSync(contractPath, 'utf8');
const contract = JSON.parse(contractText);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|jsx|mjs|ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** The text of a call starting at the `(` at index `open`, balanced over parens, strings and templates. */
export function callText(src, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (quote) {
      if (c === '\\') { i += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(') depth += 1;
    else if (c === ')') { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  return src.slice(open);
}

/** A call's first argument as a path: literal parts kept, interpolations become `:param`, query dropped. */
export function callPath(text) {
  const arg = text.slice(1);
  let out = '';
  let i = 0;
  while (i < arg.length) {
    const c = arg[i];
    if (c === "'" || c === '"') {
      const end = arg.indexOf(c, i + 1);
      out += arg.slice(i + 1, end);
      i = end + 1;
    } else if (c === '`') {
      let j = i + 1;
      while (j < arg.length && arg[j] !== '`') {
        if (arg[j] === '$' && arg[j + 1] === '{') {
          let depth = 1;
          j += 2;
          while (j < arg.length && depth) { if (arg[j] === '{') depth += 1; else if (arg[j] === '}') depth -= 1; j += 1; }
          out += ':param';
        } else { out += arg[j]; j += 1; }
      }
      i = j + 1;
    } else if (c === '+' || /\s/.test(c)) {
      i += 1;
    } else if (c === ',' || c === ')') {
      break;
    } else {
      let depth = 0;
      while (i < arg.length) {
        const d = arg[i];
        if (d === '(' || d === '[' || d === '{') depth += 1;
        else if (d === ')' || d === ']' || d === '}') { if (depth === 0) break; depth -= 1; }
        else if ((d === '+' || d === ',') && depth === 0) break;
        i += 1;
      }
      out += ':param';
    }
  }
  return out.split('?')[0].replace(/(:param)+/g, ':param');
}

/** Keys of the object literal at the start of `text` (depth one only). */
export function topLevelKeys(text) {
  const start = text.indexOf('{');
  let depth = 0;
  let quote = null;
  let token = '';
  const keys = [];
  let expectKey = true;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (quote) { if (c === '\\') { i += 1; continue; } if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if ('{[('.includes(c)) { depth += 1; if (depth === 1) { expectKey = true; token = ''; } continue; }
    if ('}])'.includes(c)) {
      if (depth === 1 && expectKey && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim());
      depth -= 1;
      if (depth === 0) break;
      continue;
    }
    if (depth !== 1) continue;
    if (c === ':' && expectKey) { keys.push(token.trim().replace(/^['"]|['"]$/g, '')); expectKey = false; token = ''; continue; }
    if (c === ',') { if (expectKey && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim()); expectKey = true; token = ''; continue; }
    if (expectKey) token += c;
  }
  return keys.filter((k) => !k.startsWith('...'));
}

export function scanHubCalls(source, prefix) {
  const calls = [];
  const re = /\b(fetch|apiFetch|fetchImpl)\s*\(\s*[`'"]/g;
  let m;
  while ((m = re.exec(source))) {
    const open = source.indexOf('(', m.index);
    const text = callText(source, open);
    const p = callPath(text);
    if (!p.startsWith(prefix)) continue;
    const method = (/\bmethod\s*:\s*['"`]([A-Z]+)['"`]/.exec(text) || [])[1] || 'GET';
    const stringified = /JSON\.stringify\(\s*\{/.exec(text);
    let bodyKeys = null;
    if (stringified) bodyKeys = topLevelKeys(callText(text, text.indexOf('(', stringified.index)).slice(1, -1));
    else if (/\bbody\s*:\s*\{/.test(text)) bodyKeys = topLevelKeys(text.slice(text.search(/\bbody\s*:\s*\{/)).replace(/^body\s*:\s*/, ''));
    calls.push({ path: p, method, bodyKeys, line: source.slice(0, m.index).split('\n').length });
  }
  return calls;
}

const routeRegex = (hubPath) => new RegExp(`^${hubPath.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`);

export function classifyCall(call, file) {
  const dynamic = (contract.dynamic_calls || []).find((d) => d.file === file && d.path === call.path && d.method === call.method);
  if (dynamic) return { kind: 'dynamic', routes: dynamic.routes };
  if ((contract.hub_served || []).some((h) => routeRegex(h.hub_path).test(call.path) && (h.method === '*' || h.method === call.method))) {
    return { kind: 'hub', routes: [] };
  }
  const routes = contract.routes.filter((r) => routeRegex(r.hub_path).test(call.path) && r.method === call.method).map((r) => r.id);
  return routes.length ? { kind: 'commander', routes } : { kind: 'missing', routes: [] };
}

const LOCAL_RELAY_PREFIXES = [
  ['/api/commander-home-join/', '/api/commander/home-games/join/'],
];

/** Every call site under the contract's source roots, minus this repo's own forwarding API routes. */
function allCalls() {
  const out = [];
  const prefixes = [...contract.hub_prefixes, ...LOCAL_RELAY_PREFIXES.map(([p]) => p.replace(/\/$/, ''))];
  for (const root of contract.hub_source_roots) {
    for (const p of walk(path.join(repoRoot, root))) {
      const file = path.relative(repoRoot, p).split(path.sep).join('/');
      if (file.startsWith('pages/api/')) continue;
      const source = readFileSync(p, 'utf8');
      for (const rawCall of prefixes.flatMap((prefix) => scanHubCalls(source, prefix))) {
        let normalizedPath = rawCall.path;
        for (const [aliasPrefix, canonicalPrefix] of LOCAL_RELAY_PREFIXES) {
          if (normalizedPath.startsWith(aliasPrefix)) {
            normalizedPath = canonicalPrefix + normalizedPath.slice(aliasPrefix.length);
          }
        }
        const c = { ...rawCall, path: normalizedPath };
        out.push({ ...c, file, ...classifyCall(c, file) });
      }
    }
  }
  return out;
}

const byId = new Map(contract.routes.map((r) => [r.id, r]));
const calls = allCalls();

test('the scanner reads the call shapes this repo uses', () => {
  const src = [
    "await fetch('/api/commander/home-games/events/'+encodeURIComponent(game.id)+'/rsvp',{headers,cache:'no-store'});",
    'await fetch(`/api/commander/home-games/groups/${id}/members`, { method: \'DELETE\', body: JSON.stringify({ member_id: member.id }) });',
    'apiFetch(`/api/commander/home-games/events?group_id=${group.id}&limit=${N}`, token)',
    "fetch('/api/commander/home-games/'+path,{headers})",
    "fetch('/api/other')",
  ].join('\n');
  assert.deepEqual(scanHubCalls(src, contract.hub_prefix).map((c) => [c.method, c.path, c.bodyKeys]), [
    ['GET', '/api/commander/home-games/events/:param/rsvp', null],
    ['DELETE', '/api/commander/home-games/groups/:param/members', ['member_id']],
    ['GET', '/api/commander/home-games/events', null],
    ['GET', '/api/commander/home-games/:param', null],
  ]);
  assert.equal(classifyCall({ path: '/api/commander/home-games/events/:param', method: 'PATCH' }, 'x').kind, 'missing');
});

test('the scan finds the Home Games call sites (an empty scan proves nothing)', () => {
  assert.ok(calls.length >= contract.routes.length, `only ${calls.length} call sites found`);
});

test('every call site reaches a route and method the contract lists', () => {
  const missing = calls.filter((c) => c.kind === 'missing').map((c) => `${c.file}:${c.line} ${c.method} ${c.path}`);
  assert.deepEqual(missing, [], 'add the route to the contract in both repos, or fix the call');
});

test('no call site sends a literal body field outside the contract', () => {
  const extra = [];
  for (const c of calls) {
    if (c.kind !== 'commander' || !c.bodyKeys) continue;
    const allowed = new Set(c.routes.flatMap((id) => Object.keys(byId.get(id).body)));
    const unknown = c.bodyKeys.filter((k) => !allowed.has(k));
    if (unknown.length) extra.push(`${c.file}:${c.line} ${c.method} ${c.path} sends ${unknown.join(', ')}`);
  }
  assert.deepEqual(extra, []);
});

test('every caller the contract names still calls its route', () => {
  const seen = new Set(calls.flatMap((c) => c.routes.map((id) => `${id}|${c.file}`)));
  const stale = [];
  for (const r of contract.routes) for (const file of r.callers) if (!seen.has(`${r.id}|${file}`)) stale.push(`${file} -> ${r.id}`);
  assert.deepEqual(stale, []);
  // A new tab must declare its calls too. A call from another tab or the
  // parent page cannot stand in for the component sending the request.
  for (const { file, routes, kind, bodyKeys, line } of calls) {
    if (kind !== 'commander' || (!file.startsWith(MANAGE_DIR) && file !== MANAGE_PAGE)) continue;
    // Several operations can share a method and path (RSVP action vs status).
    const declared = routes.map(id => byId.get(id)).some(route =>
      route.callers.includes(file) && (!bodyKeys || bodyKeys.every(key => Object.hasOwn(route.body, key))));
    assert.ok(declared, `${file}:${line} must declare the matching request for ${routes.join(', ')}`);
  }
  for (const d of contract.dynamic_calls || []) {
    for (const id of d.routes) assert.ok(byId.has(id), `${d.file} names unknown route ${id}`);
  }
});

test('the request and response fields the contract lists are named by a caller', () => {
  const absent = [];
  for (const r of contract.routes) {
    const text = [...r.callers, ...(r.payload_sources || [])].map((f) => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n');
    const named = (field) => new RegExp(`(^|[^\\w$])${field.replace(/[$]/g, '\\$')}([^\\w$]|$)`).test(text);
    // A body built elsewhere (a form payload variable, a shared form) is checked here by name.
    for (const field of Object.keys(r.body)) if (!named(field)) absent.push(`${r.id} request ${field}`);
    const reads = [...r.response, ...(r.response_one_of || []).flat(), ...(r.response_optional || [])];
    for (const p of reads) {
      const leaf = p.split('.').pop().replace(/\[\]$/, '');
      if (!named(leaf)) absent.push(`${r.id} response ${p}`);
    }
  }
  assert.deepEqual(absent, []);
});

test('routes this repo answers itself still exist here', () => {
  const vercel = readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8');
  assert.ok(existsSync(path.join(repoRoot, 'pages/api/commander/home-games/[id]/posts.js')), 'GET /api/commander/home-games/:id/posts is answered here');
  assert.match(vercel, /"source":\s*"\/api\/commander\/home-games\/groups\/:id\/posts"/);
  assert.ok(existsSync(path.join(repoRoot, 'pages/api/home-games/groups/[id]/posts.js')) || existsSync(path.join(repoRoot, 'pages/api/commander/home-games/groups/[id]/posts.js')));
});

test('the contract is byte-identical to the Commander copy when a checkout is available', { skip: !process.env.COMMANDER_DIR && !existsSync(path.join(repoRoot, '../smarter-poker-commander/tests/contracts')) }, () => {
  const dir = process.env.COMMANDER_DIR || path.join(repoRoot, '../smarter-poker-commander');
  assert.equal(readFileSync(path.join(dir, 'tests/contracts/home-games-hub-contract.json'), 'utf8'), contractText);
});
