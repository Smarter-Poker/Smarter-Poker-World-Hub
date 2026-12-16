// Shared harness for Poker Academy API tests: loads a Next.js API route with
// its Academy modules and an in-memory Supabase that supports the queries the
// assessment, grade and rewards routes make. No network, no database.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import * as curriculumMod from '../../src/content/academy/curriculum.js';
import * as questionBankMod from '../../src/content/academy/questionBank.server.js';
import * as academyEngineMod from '../../src/lib/academy/academyEngine.server.js';
import * as readerCheckpointMod from '../../src/lib/academy/readerCheckpoint.server.mjs';
import * as recentStudyFocusMod from '../../src/lib/academy/recentStudyFocus.mjs';
import * as assessmentAttemptMod from '../../src/lib/academy/assessmentAttempt.server.mjs';
import * as rewardLedgerMod from '../../src/lib/academy/academyRewardLedger.server.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

export function loadApi(relPath) {
  const absPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  }, fileName: absPath }).outputText;
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.includes('curriculum')) return curriculumMod;
    if (specifier.includes('questionBank.server')) return questionBankMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('readerCheckpoint.server')) return readerCheckpointMod;
    if (specifier.includes('recentStudyFocus')) return recentStudyFocusMod;
    if (specifier.includes('assessmentAttempt.server')) return assessmentAttemptMod;
    if (specifier.includes('academyRewardLedger.server')) return rewardLedgerMod;
    if (specifier.endsWith('/assessmentSummary.mjs')) return createRequire(absPath)(specifier);
    if (specifier === './progress' || specifier === './progress.js') return { loadAcademyProgressSnapshot: async () => ({}) };
    if (specifier.includes('supabaseServerClient')) return { createClient: () => null };
    // Tests pass deps.supabase; the caller-token client is never built here.
    if (specifier.includes('server/callerSupabase')) return { callerSupabase: () => { throw new Error('unmocked caller client'); } };
    if (specifier.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null, error: new Error('unmocked') }) };
    if (specifier.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (specifier.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (specifier.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (specifier.includes('awardGuard')) return { safeAward: async () => ({ ok: false, data: null }) };
    if (specifier.startsWith('.')) return createRequire(absPath)(specifier);
    return require(specifier);
  };
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

export function makeRes() {
  return { statusCode: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; }, json(payload) { this.body = payload; return this; } };
}

/** In-memory Supabase: select/insert/upsert/update with eq/in/is/lte/order/limit and the receipt RPCs. */
export function createDb(initial = {}) {
  let nextId = 1;
  const state = {};
  const table = (name) => (state[name] ||= []);
  for (const [name, rows] of Object.entries(initial)) state[name] = rows.map((row) => ({ ...row }));
  function builder(name) {
    const rows = table(name);
    const filters = [];
    const sorters = [];
    let action = 'select', payload = null, options = {}, limit = null;
    async function run(single) {
      await Promise.resolve();
      if (action === 'insert' || action === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const out = [];
        for (const item of items) {
          if (action === 'insert' && item.id && rows.some((r) => r.id === item.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          const cols = String(options.onConflict || '').split(',').map((c) => c.trim()).filter(Boolean);
          const at = cols.length ? rows.findIndex((r) => cols.every((c) => r[c] === item[c])) : -1;
          if (at >= 0) { if (!options.ignoreDuplicates) { Object.assign(rows[at], item); out.push({ ...rows[at] }); } continue; }
          const created = { id: item.id || `${name}-${nextId++}`, ...item };
          rows.push(created);
          out.push({ ...created });
        }
        return { data: single ? out[0] ?? null : out, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') {
        for (const r of matched) Object.assign(r, payload);
        return { data: single ? matched[0] ?? null : matched.map((r) => ({ ...r })), error: null };
      }
      let result = matched.map((r) => ({ ...r }));
      for (let i = sorters.length - 1; i >= 0; i -= 1) {
        const { col, asc } = sorters[i];
        result.sort((a, b) => (a[col] === b[col] ? 0 : (a[col] < b[col] ? -1 : 1) * (asc ? 1 : -1)));
      }
      if (limit !== null) result = result.slice(0, limit);
      return { data: single ? result[0] ?? null : result, error: null };
    }
    const b = {
      select() { return b; },
      insert(p) { action = 'insert'; payload = p; return b; },
      upsert(p, o = {}) { action = 'upsert'; payload = p; options = o; return b; },
      update(p) { action = 'update'; payload = p; return b; },
      eq(c, v) { filters.push((r) => r[c] === v); return b; },
      neq(c, v) { filters.push((r) => r[c] !== v); return b; },
      in(c, list) { filters.push((r) => list.includes(r[c])); return b; },
      is(c, v) { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return b; },
      lte(c, v) { filters.push((r) => r[c] != null && String(r[c]) <= String(v)); return b; },
      gte(c, v) { filters.push((r) => r[c] != null && String(r[c]) >= String(v)); return b; },
      order(col, { ascending = true } = {}) { sorters.push({ col, asc: ascending }); return b; },
      limit(n) { limit = n; return b; },
      maybeSingle() { return run(true); },
      then(ok, fail) { return run(false).then(ok, fail); },
    };
    return b;
  }
  return {
    state,
    from: builder,
    async rpc(name, args) {
      // The receipt RPCs: one badge row per learner and key, first time true.
      if (!['record_academy_pass_milestone', 'record_academy_reward_milestone', 'record_academy_course2_milestone'].includes(name)) {
        return { data: null, error: { code: '42883', message: `function ${name} does not exist` } };
      }
      const pass = table('academy_assessment_attempts').find((r) => r.id === args.p_attempt_id && r.user_id === args.p_user_id && r.passed);
      if (!pass) return { data: null, error: { code: '22023', message: 'Academy reward requires its recorded qualifying attempt' } };
      const had = table('academy_milestones').some((r) => r.user_id === args.p_user_id && r.milestone_key === args.p_milestone_key);
      if (!had) table('academy_milestones').push({ id: `milestone-${nextId++}`, user_id: args.p_user_id, milestone_key: args.p_milestone_key,
        badge_slug: args.p_badge_slug, diamonds_awarded: Math.max(0, args.p_diamonds_awarded), award_reason: args.p_award_reason });
      return { data: !had, error: null };
    },
  };
}

/**
 * A stand-in for award_diamonds_v2 over the same in-memory ledger: one row
 * per (user, reference), 'duplicate' after that, and a daily wallet cap that
 * refuses with the production ledger's P0407 DR7 error while `capped()`.
 */
export function createAwardLedger(db, { amounts = {}, capped = () => false } = {}) {
  const calls = [];
  async function award(_db, args) {
    calls.push(args);
    await Promise.resolve();
    const ledger = db.state.diamond_transactions ||= [];
    if (ledger.some((row) => row.user_id === args.p_user_id && row.reference_id === args.p_reference_id)) {
      return { ok: true, data: { success: false, awarded: 0, reason: 'duplicate' }, migrationMissing: false, error: null };
    }
    if (capped()) {
      return { ok: false, data: null, migrationMissing: false,
        error: { code: 'P0407', message: 'DR7:user_over_daily_cap: promotional issuance refused (fixture)' } };
    }
    const amount = amounts[args.p_action_key] ?? 5;
    ledger.push({ user_id: args.p_user_id, reference_id: args.p_reference_id, transaction_type: args.p_action_key,
      amount, created_at: new Date(Date.UTC(2026, 11, 10, 0, 0, ledger.length)).toISOString() });
    return { ok: true, data: { success: true, awarded: amount, reason: 'ok' }, migrationMissing: false, error: null };
  }
  return { award, calls };
}

export { curriculumMod, questionBankMod, academyEngineMod, readerCheckpointMod, assessmentAttemptMod, rewardLedgerMod };
