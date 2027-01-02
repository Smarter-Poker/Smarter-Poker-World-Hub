// LAW (2027-01-01): a browser call uses a method its route answers, and an opt-in switch stays on.
//
// "Turn On High Pay Alerts" sent POST to a route that answers GET and PATCH. The 405 was ignored, so
// the button did nothing for anybody. With the method right it would still have failed: turning a type
// on deletes its key, and this type is off without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadRoute } from './helpers/route-harness.mjs';
import * as pushPrefs from '../src/lib/push/push-prefs.js';

const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`])).filter((f) => /\.(?:jsx?|tsx?|mjs)$/.test(f));
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

/** The methods a route names in the Allow header of its 405, or null when it names none. */
function allowed(source) {
  const named = [...source.matchAll(/setHeader\(\s*['"]Allow['"]\s*,\s*(\[[^\]]*\]|'[^']*'|"[^"]*")/g)].flatMap((m) => m[1].match(/[A-Z]{3,7}/g) || []);
  return named.length ? new Set(named) : null;
}

/** Each literal fetch to our API: the address and the method, when both are written out. */
function calls(source) {
  const found = [];
  for (const m of source.matchAll(/\b\w*[fF]etch\w*\(\s*(['"`])(\/api\/[^'"`?#$]*)\1/g)) {
    let depth = 0;
    let end = m.index + m[0].indexOf('(');
    for (; end < source.length; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')' && (depth -= 1) === 0) break;
    }
    const call = source.slice(m.index, end);
    const method = /\bmethod:\s*['"](\w+)['"]/.exec(call)?.[1] || (/^\w+\(\s*(['"`])[^'"`]*\1\s*,?\s*$/.test(call) ? 'GET' : null);
    if (method) found.push({ path: m[2].replace(/\/$/, ''), method, line: source.slice(0, m.index).split('\n').length });
  }
  return found;
}

test('no browser call is refused by its own route for its method', () => {
  const routes = new Map(walk('pages/api').map((f) => [f.replace(/^pages/, '').replace(/\.\w+$/, '').replace(/\/index$/, ''), f]));
  let judged = 0;
  const wrong = [];
  for (const file of ['pages', 'src'].flatMap(walk).filter((f) => !f.startsWith('pages/api/') && !/\.test\.|__tests__/.test(f))) {
    for (const call of calls(read(file))) {
      const route = routes.get(call.path);
      const methods = route && allowed(read(route));
      if (!methods) continue;
      judged += 1;
      if (!methods.has(call.method)) wrong.push(`${file}:${call.line} ${call.method} ${call.path} (answers ${[...methods].join(', ')})`);
    }
  }
  assert.ok(judged > 300, `the check read the calls (${judged})`);
  assert.deepEqual(wrong, []);
});

const KEY = 'micro_task_big_offer';
async function switchOn({ row, body = { key: KEY, enabled: true }, clash } = {}) {
  let clashed = false;
  const db = {
    rpc: async (_name, { p_key, p_enabled }) => {
      if (p_enabled) delete row[p_key]; else row[p_key] = false;
      return { data: { ...row }, error: null };
    },
    from: () => {
      let patch;
      const eq = {};
      const q = { select: () => q, update: (next) => { patch = next; return q; }, eq: (k, v) => { eq[k] = v; return q; },
        maybeSingle: async () => {
          if (!patch) return { data: { push_type_prefs: { ...row } }, error: null };
          if (clash && !clashed) { clashed = true; Object.assign(row, clash); }
          if (eq.push_type_prefs !== JSON.stringify(row)) return { data: null, error: null };
          Object.assign(row, patch.push_type_prefs);
          return { data: { push_type_prefs: { ...row } }, error: null };
        } };
      return q;
    },
  };
  const route = await loadRoute('pages/api/notifications/push-types.js', { imports: {
    supabaseServerClient: { createClient: () => db }, serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'u1' } }) },
    apiRateLimit: { applyRateLimit: () => true }, 'push-prefs': pushPrefs,
  } });
  const res = { statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
  await route.default({ method: 'PATCH', headers: {}, body }, res);
  return res;
}

test('an opt-in type that is turned on is on, and turning it off or another type on is unchanged', async () => {
  const row = { social_like: false };
  const res = await switchOn({ row });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(row, { social_like: false, [KEY]: true });
  assert.equal(pushPrefs.pushTypeAllowed(res.body.prefs, KEY), true);
  await switchOn({ row, body: { key: KEY, enabled: false } });
  assert.equal(pushPrefs.pushTypeAllowed(row, KEY), false);
  const other = [...pushPrefs.PUSH_TYPE_KEYS].find((key) => !pushPrefs.OPT_IN_PUSH_TYPES.has(key));
  const on = { [other]: false };
  await switchOn({ row: on, body: { key: other, enabled: true } });
  assert.deepEqual(on, {}, 'a default-on type still stores nothing');
});

test('a switch tapped at the same moment is kept', async () => {
  const row = {};
  assert.equal((await switchOn({ row, clash: { friend_request: false } })).statusCode, 200);
  assert.deepEqual(row, { friend_request: false, [KEY]: true });
});
