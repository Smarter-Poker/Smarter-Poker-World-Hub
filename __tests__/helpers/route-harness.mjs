/**
 * Runs a real pages/api handler with its imports replaced by stubs.
 *
 * The route file is parsed and executed whole by vm.SourceTextModule (the
 * harness of delete-account-closes-the-account.test.mjs): no import, guard or
 * handler line is rewritten. An import the test did not stub fails the test,
 * so a route cannot quietly reach a real database, network or provider.
 *
 * Run a test that uses this with: node --experimental-vm-modules --test <file>
 */
import { execFileSync } from 'node:child_process';
import * as pacedRouteBudget from '../../src/lib/requestPace/pacedRouteBudget.mjs';
import * as commanderPlans from '../../src/lib/commanderPlans.mjs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { serviceRoleKeyDoubleFor } from './service-role-key-double.mjs';
import * as realWebhookReplay from '../../src/lib/security/webhookReplay.mjs';
import * as realRefusedRequest from '../../src/lib/refusedRequest.mjs';
import * as realIsProductionRuntime from '../../src/lib/isProductionRuntime.mjs';
import * as realClubMetadataCache from '../../src/lib/messenger/clubMetadataCache.mjs';
import * as realPokerNewsCache from '../../src/lib/news/pokerNewsCache.mjs';
import { fileURLToPath } from 'node:url';
import * as realClubMembership from '../../src/lib/clubMembership.mjs';
import * as realExactEmailPattern from '../../src/lib/security/exactEmailPattern.mjs';
import * as realPlayerBlocks from '../../src/lib/home-games/playerBlocks.server.mjs';
import * as realPrivatePageViewer from '../../src/lib/social/privatePageViewer.mjs';
import * as realVipCheckoutError from '../../src/lib/store/vipCheckoutError.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const baseName = (specifier) => specifier.split('/').at(-1).replace(/\.(mjs|cjs|js)$/, '');

/**
 * @param {string} routePath repo-relative path of the route
 * @param {object} options
 *   imports:  { [module base name]: exports } for `import` statements
 *   requires: { [module base name]: exports } for `require()` calls; a relative
 *             CommonJS helper not listed here is loaded for real
 *   globals:  extra globals for the route (fetch, process, ...)
 *   source:   run this text instead of the file
 *
 * ROUTE_SOURCE_REF=<git ref> runs the route as it is at that ref instead of
 * the working tree. It exists for one purpose: showing that a restricted-case
 * test FAILS on the code before a fix (ROUTE_SOURCE_REF=origin/main). CI never
 * sets it.
 */
export function routeSource(routePath) {
  const ref = process.env.ROUTE_SOURCE_REF;
  if (ref) return execFileSync('git', ['show', `${ref}:${routePath}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return readFile(path.join(ROOT, routePath), 'utf8');
}

export async function loadRoute(routePath, { imports = {}, requires = {}, globals = {}, source } = {}) {
  const file = path.join(ROOT, routePath);
  const realRequire = createRequire(file);
  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    process: { env: {} },
    URL, URLSearchParams, Buffer, AbortController, AbortSignal, TextDecoder, TextEncoder,
    setTimeout, clearTimeout, Promise, Date, Math, JSON, structuredClone,
    require(specifier) {
      const name = baseName(specifier);
      if (requires[name]) return requires[name];
      if (specifier.startsWith('.')) return realRequire(specifier);
      throw new Error(`Unexpected require: ${specifier}`);
    },
    ...globals,
  });
  const module = new vm.SourceTextModule(source ?? (await routeSource(routePath)), {
    context,
    identifier: routePath,
    importModuleDynamically: (specifier) => { throw new Error(`Unexpected dynamic import: ${specifier}`); },
  });
  // 2026-12-11 (security wave 2): the server-key resolver answers as a
  // configured server, unless the suite supplies its own double.
  const keyDouble = imports.serviceRoleKey ? null
    : serviceRoleKeyDoubleFor(() => context.process && context.process.env);
  const decoyDouble = imports.decoyCredentials ? null : {
    refuseIfDecoy: async () => false,
    presentsDecoy: async () => null,
    requestAddress: () => '',
  };
  const webhookReplayDouble = imports.webhookReplay ? null : {
    ...realWebhookReplay,
    claimWebhookEventId: async () => ({ claimed: true, duplicate: false }),
  };
  await module.link((specifier) => {
    const name = baseName(specifier);
    const exports = imports[name]
      || (name === 'serviceRoleKey' ? keyDouble : undefined)
      || (name === 'decoyCredentials' ? decoyDouble : undefined)
      || (name === 'webhookReplay' ? webhookReplayDouble : undefined)
      // The limiter's refusal counter (src/lib/rateLimitRefusals.mjs) reports to the
      // database; under test it counts nothing unless a suite supplies its own.
      || (name === 'rateLimitRefusals' ? { noteRefusal: () => {} } : undefined)
      // Paced route budgets are plain numbers shared by pages and routes; a route under test gets the real ones.
      || (name === 'pacedRouteBudget' ? pacedRouteBudget : undefined)
      // Club Commander's published prices are plain numbers.
      || (name === 'commanderPlans' ? commanderPlans : undefined)
      // authUtils sends through the real refusal handling (src/lib/refusedRequest.mjs).
      || (name === 'refusedRequest' ? realRefusedRequest : undefined)
      // The live-site check is a pure function of the env a route passes it; a route under test gets the real one.
      || (name === 'isProductionRuntime' ? realIsProductionRuntime : undefined)
      // Exact email matching is a pure string rule; a route under test gets the real one.
      || (name === 'exactEmailPattern' ? realExactEmailPattern : undefined)
      // Who may read a private page is one rule shared by two routes; a route under test gets the real one.
      || (name === 'privatePageViewer' ? realPrivatePageViewer : undefined)
      || (name === 'clubMembership' ? realClubMembership : undefined)
      // Pure in-memory L1 invalidation helper for club/social_pages metadata.
      || (name === 'clubMetadataCache' ? realClubMetadataCache : undefined)
      // Pure in-memory L1 invalidation helpers for poker news & venue location pages.
      // Who is blocked is one rule shared by the Home Games routes; a route under test gets the real one.
      || (name === 'playerBlocks.server' ? realPlayerBlocks : undefined)
      || (name === 'pokerNewsCache' ? realPokerNewsCache : undefined)
      || (name === 'vipCheckoutError' ? realVipCheckoutError : undefined)
      || (name === 'locationPages' ? { invalidatePokerVenueLocationCache: () => {}, getPokerVenueLocationCacheGeneration: () => 0 } : undefined);
    if (!exports) throw new Error(`Unexpected import in ${routePath}: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}

/** A response object in the shape a pages/api handler writes to. */
export function fakeRes() {
  return {
    statusCode: 200, headersSent: false, headers: {}, body: undefined,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; return this; },
    getHeader(name) { return this.headers[String(name).toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = JSON.parse(JSON.stringify(value ?? null)); this.headersSent = true; return this; },
    send(value) { this.body = value; this.headersSent = true; return this; },
    end(value) { if (value !== undefined) this.body = value; this.headersSent = true; return this; },
  };
}

/** Commas inside brackets belong to an in-list or an and(), not to the next term. */
function splitTerms(text) {
  const terms = [''];
  let depth = 0;
  for (const c of text) {
    if (c === ',' && depth === 0) { terms.push(''); continue; }
    depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    terms[terms.length - 1] += c;
  }
  return terms;
}

/** Whether a row meets one PostgREST term: eq, neq, is.null, in, not.in, or and(...) of them. */
function holds(row, term) {
  if (term.startsWith('and(')) return splitTerms(term.slice(4, -1)).every((one) => holds(row, one));
  const [col, op, ...rest] = term.split('.');
  const value = rest.join('.');
  const list = (text) => text.slice(text.indexOf('(') + 1, -1).split(',');
  if (op === 'is' && value === 'null') return row[col] == null;
  if (op === 'neq') return row[col] != null && String(row[col]) !== value;
  if (op === 'in') return row[col] != null && list(value).includes(String(row[col]));
  if (op === 'not' && value.startsWith('in.')) return row[col] != null && !list(value).includes(String(row[col]));
  return op === 'eq' && String(row[col]) === value;
}

/**
 * An in-memory stand-in for the Supabase query builder. `tables` maps a table
 * name to its rows. Filters are APPLIED (eq, neq, in, is, or of eq terms), so
 * a test asserts on the rows a route would really get back, and every write
 * is recorded in `db.writes` and applied to the rows.
 */
export function fakeDb(tables = {}, { rpc = {}, errors = {} } = {}) {
  const writes = [];
  const reads = [];
  const rpcCalls = [];
  const rowsOf = (table) => (tables[table] ??= []);

  function builder(table) {
    const q = { table, op: 'select', filters: [], payload: null, single: false, limitN: null };
    const match = (row) => q.filters.every((f) => f(row));
    const api = {
      select() { return api; },
      insert(payload) { q.op = 'insert'; q.payload = payload; return api; },
      update(payload) { q.op = 'update'; q.payload = payload; return api; },
      upsert(payload) { q.op = 'upsert'; q.payload = payload; return api; },
      delete() { q.op = 'delete'; return api; },
      eq(col, val) { q.filters.push((r) => r[col] === val); return api; },
      neq(col, val) { q.filters.push((r) => r[col] !== val); return api; },
      in(col, vals) { q.filters.push((r) => vals.includes(r[col])); return api; },
      is(col, val) { q.filters.push((r) => (r[col] ?? null) === val); return api; },
      gt() { return api; }, gte() { return api; }, lt() { return api; }, lte() { return api; },
      ilike() { return api; }, like() { return api; }, not() { return api; }, contains() { return api; },
      or(expr) {
        q.filters.push((r) => splitTerms(String(expr)).some((term) => holds(r, term)));
        return api;
      },
      order() { return api; },
      range() { return api; },
      limit(n) { q.limitN = n; return api; },
      maybeSingle() { q.single = true; return api; },
      single() { throw new Error('.single() is forbidden: use .maybeSingle()'); },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
    };
    function run() {
      if (errors[table]) return { data: null, error: errors[table] };
      const rows = rowsOf(table);
      if (q.op === 'select') {
        let found = rows.filter(match);
        if (q.limitN != null) found = found.slice(0, q.limitN);
        reads.push({ table, count: found.length });
        found = found.map((r) => structuredClone(r)); // a route never holds a live row
        return { data: q.single ? (found[0] ?? null) : found, error: null, count: found.length };
      }
      if (q.op === 'insert' || q.op === 'upsert') {
        const list = (Array.isArray(q.payload) ? q.payload : [q.payload]).map((r) => structuredClone(r));
        rows.push(...list);
        writes.push({ table, op: q.op, payload: q.payload });
        return { data: q.single ? list[0] : list, error: null };
      }
      if (q.op === 'update') {
        const hit = rows.filter(match);
        for (const row of hit) Object.assign(row, q.payload);
        writes.push({ table, op: 'update', payload: q.payload, matched: hit.length });
        const copies = hit.map((r) => structuredClone(r));
        return { data: q.single ? (copies[0] ?? null) : copies, error: null };
      }
      if (q.op === 'delete') {
        const hit = rows.filter(match);
        tables[table] = rows.filter((r) => !hit.includes(r));
        writes.push({ table, op: 'delete', matched: hit.length });
        return { data: hit, error: null };
      }
      throw new Error(`Unsupported op ${q.op}`);
    }
    return api;
  }

  return {
    tables, writes, reads, rpcCalls,
    from: (table) => builder(table),
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      const impl = rpc[name];
      if (!impl) return { data: null, error: null };
      return impl(args);
    },
  };
}
