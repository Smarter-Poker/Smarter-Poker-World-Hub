/**
 * __tests__/no-supabase-builder-catch.law.test.mjs
 *
 * PERMANENT REGRESSION LAW:
 * Never chain `.catch(` or `.finally(` directly onto a Supabase Postgrest
 * query builder (`from(...)`, `rpc(...)`, and their chained filter/modifier
 * methods).
 *
 * Why:
 * `@supabase/postgrest-js`'s `PostgrestBuilder` / `PostgrestFilterBuilder` /
 * `PostgrestTransformBuilder` implements `PromiseLike` (ONLY `.then()`), NOT
 * a native `Promise`. It has NO `.catch()` and NO `.finally()` methods.
 * Chaining `.catch(...)` or `.finally(...)` directly throws a runtime
 * `TypeError: ...catch is not a function` the moment that code path executes
 * against a real Supabase client (unit tests with `async` mocks hide it!).
 *
 * Safe patterns:
 *   - `.then((res) => res, (err) => ...)`
 *   - `Promise.resolve(supabase.from(...).select(...)).catch(...)`
 *   - `try { await supabase.rpc(...); } catch (err) { ... }`
 *   - `supabase.from(...).select('*').then((r) => r).catch(...)`
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SCAN_DIRS = ['pages', 'src', 'lib', 'scripts', 'app', 'utils', 'services', 'worker'];
const SCAN_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', 'vendor']);

const NON_SUPABASE_FROM_RECEIVERS = new Set([
  'Array',
  'Buffer',
  'Uint8Array',
  'Int8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
  'Set',
  'Map',
  'Object',
  'String',
  'URL',
  'Readable',
  'Stream',
  'Observable',
  'rxjs',
]);

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, out);
    } else if (ent.isFile() && SCAN_EXTS.has(path.extname(ent.name))) {
      out.push(full);
    }
  }
  return out;
}

function parseSource(code, filename) {
  const isTS = /\.tsx?$/.test(filename);
  const basePlugins = [
    'jsx',
    'decorators-legacy',
    'classProperties',
    'classPrivateProperties',
    'classPrivateMethods',
    'dynamicImport',
    'exportDefaultFrom',
    'exportNamespaceFrom',
    'objectRestSpread',
    'optionalChaining',
    'nullishCoalescingOperator',
    'topLevelAwait',
    'importAttributes',
    'importAssertions',
  ];
  if (isTS) basePlugins.push('typescript');
  try {
    return parse(code, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins: basePlugins,
    });
  } catch (err) {
    if (isTS && filename.endsWith('.ts')) {
      return parse(code, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        errorRecovery: true,
        plugins: basePlugins.filter((p) => p !== 'jsx'),
      });
    }
    throw err;
  }
}

function unwrapExpr(node) {
  let cur = node;
  while (
    cur &&
    (cur.type === 'ParenthesizedExpression' ||
      cur.type === 'TSAsExpression' ||
      cur.type === 'TSNonNullExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'TypeCastExpression' ||
      cur.type === 'ChainExpression')
  ) {
    cur = cur.expression;
  }
  return cur;
}

function memberPropName(member) {
  if (!member) return null;
  if (!member.computed && member.property?.type === 'Identifier') {
    return member.property.name;
  }
  if (member.computed && member.property?.type === 'StringLiteral') {
    return member.property.value;
  }
  return null;
}

function walkAst(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, fn);
    return;
  }
  if (typeof node.type !== 'string') return;
  fn(node);
  for (const key of Object.keys(node)) {
    if (
      key === 'loc' ||
      key === 'start' ||
      key === 'end' ||
      key === 'tokens' ||
      key === 'comments' ||
      key === 'extra'
    ) {
      continue;
    }
    const val = node[key];
    if (val && typeof val === 'object') walkAst(val, fn);
  }
}

function isStorageAccess(node, code) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === 'MemberExpression' || expr.type === 'OptionalMemberExpression') {
    if (memberPropName(expr) === 'storage') return true;
  }
  const src = code.slice(expr.start, expr.end);
  return /(?:^|\.)storage\s*$/.test(src);
}

function isPostgrestBuilderExpr(node, builderVars, code) {
  const expr = unwrapExpr(node);
  if (!expr) return false;

  if (expr.type === 'Identifier') {
    return builderVars.has(expr.name);
  }

  if (expr.type === 'ConditionalExpression') {
    return (
      isPostgrestBuilderExpr(expr.consequent, builderVars, code) ||
      isPostgrestBuilderExpr(expr.alternate, builderVars, code)
    );
  }

  if (expr.type === 'CallExpression' || expr.type === 'OptionalCallExpression') {
    const callee = unwrapExpr(expr.callee);
    if (!callee || (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression')) {
      return false;
    }
    const method = memberPropName(callee);
    if (!method) return false;

    // Calling .then(), .catch(), or .finally() produces a real Promise.
    if (method === 'then' || method === 'catch' || method === 'finally') {
      return false;
    }

    const receiver = unwrapExpr(callee.object);
    if (!receiver) return false;

    // Promise.resolve(builder) produces a real Promise.
    if (receiver.type === 'Identifier' && receiver.name === 'Promise') {
      return false;
    }

    if (method === 'from' || method === 'rpc') {
      if (isStorageAccess(receiver, code)) return false;
      if (receiver.type === 'Identifier' && NON_SUPABASE_FROM_RECEIVERS.has(receiver.name)) {
        return false;
      }
      return true;
    }

    return isPostgrestBuilderExpr(receiver, builderVars, code);
  }

  return false;
}

export function findDirectSupabaseBuilderCatchCalls(code, filename = 'source.js') {
  if (!code.includes('catch') && !code.includes('finally')) return [];

  const ast = parseSource(code, filename);
  const builderVars = new Set();

  // Fixed-point pass for local variables assigned to a Supabase query builder
  // (e.g. `let q = supabase.from('x').select('*'); q = q.eq('a', 1); q.catch(...)`).
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    walkAst(ast.program, (node) => {
      if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && node.init) {
        if (!builderVars.has(node.id.name) && isPostgrestBuilderExpr(node.init, builderVars, code)) {
          builderVars.add(node.id.name);
          changed = true;
        }
      } else if (node.type === 'AssignmentExpression' && node.left?.type === 'Identifier') {
        if (isPostgrestBuilderExpr(node.right, builderVars, code)) {
          if (!builderVars.has(node.left.name)) {
            builderVars.add(node.left.name);
            changed = true;
          }
        } else if (builderVars.has(node.left.name)) {
          // Reassigned to a real Promise (e.g. `q = Promise.resolve(q)`).
          const right = unwrapExpr(node.right);
          if (right && right.type === 'CallExpression') {
            const c = unwrapExpr(right.callee);
            if (c && c.type === 'MemberExpression') {
              const m = memberPropName(c);
              if (m === 'then' || (unwrapExpr(c.object)?.name === 'Promise')) {
                builderVars.delete(node.left.name);
                changed = true;
              }
            }
          }
        }
      }
    });
    if (!changed) break;
  }

  const violations = [];
  walkAst(ast.program, (node) => {
    if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return;
    const callee = unwrapExpr(node.callee);
    if (!callee || (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression')) {
      return;
    }
    const terminator = memberPropName(callee);
    if (terminator !== 'catch' && terminator !== 'finally') return;

    if (isPostgrestBuilderExpr(callee.object, builderVars, code)) {
      const line = callee.property?.loc?.start?.line ?? node.loc?.start?.line ?? 0;
      const snippet = code
        .slice(node.start, Math.min(node.end, node.start + 160))
        .replace(/\s+/g, ' ');
      violations.push({
        file: filename,
        line,
        terminator,
        snippet,
      });
    }
  });

  return violations;
}

test('runtime proof: real @supabase/supabase-js Postgrest builders lack .catch() and .finally()', () => {
  const sb = createClient(
    'https://example.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.signature'
  );
  const fromBuilder = sb.from('profiles').select('id').eq('id', 'u1').maybeSingle();
  const rpcBuilder = sb.rpc('fn_example', { p_id: 'u1' });

  assert.equal(typeof fromBuilder.then, 'function');
  assert.equal(typeof fromBuilder.catch, 'undefined');
  assert.equal(typeof fromBuilder.finally, 'undefined');

  assert.equal(typeof rpcBuilder.then, 'function');
  assert.equal(typeof rpcBuilder.catch, 'undefined');
  assert.equal(typeof rpcBuilder.finally, 'undefined');
});

test('AST detector catches direct .catch() and .finally() on Supabase query builders', () => {
  const badSamples = [
    `async function f() { await supabase.from('profiles').select('*').eq('id', uid).catch(() => null); }`,
    `async function f() { await db.rpc('fn_ca_operator_set_policy', { p_patch: {} }).catch((e) => ({ data: null, error: e })); }`,
    `async function f() { await supabase.from('logs').insert({ ok: true }).finally(() => done()); }`,
    `async function f() { await (supabase.from('items').delete().eq('id', 1) as any).catch(() => {}); }`,
    `async function f() { let q = supabase.from('items').select('*'); q = q.eq('active', true); await q.catch(() => ({ data: [] })); }`,
    `async function f() { await supabase.schema('public').from('t').upsert({ id: 1 }).maybeSingle().finally(cleanup); }`,
  ];

  for (const sample of badSamples) {
    const hits = findDirectSupabaseBuilderCatchCalls(sample, 'sample.ts');
    assert.equal(hits.length, 1, `expected detector to flag: ${sample}`);
  }
});

test('AST detector allows safe patterns and non-Supabase builders', () => {
  const goodSamples = [
    `async function f() { await db.rpc('fn_ca_operator_set_policy', { p_patch: {} }).then((r) => r, (err) => ({ data: null, error: err })); }`,
    `async function f() { await Promise.resolve(supabase.from('t').select('*')).catch(() => ({ data: [] })); }`,
    `async function f() { try { await supabase.rpc('exec_sql', { sql: 'SELECT 1' }); } catch {} }`,
    `async function f() { await supabase.from('t').select('*').then((r) => r).catch(() => null); }`,
    `async function f() { await supabase.storage.from('avatars').download('a.png').catch(() => null); }`,
    `reg.update().catch(() => {});`,
    `fetch('/api/health').catch(() => null);`,
    `Promise.all([supabase.from('a').select('*')]).catch(() => []);`,
    `Array.from(items).filter(Boolean);`,
  ];

  for (const sample of goodSamples) {
    const hits = findDirectSupabaseBuilderCatchCalls(sample, 'safe.ts');
    assert.deepEqual(hits, [], `unexpected false positive on: ${sample}`);
  }
});

test('World Hub source tree has zero direct .catch() or .finally() calls on Supabase Postgrest builders', () => {
  const files = [];
  for (const dir of SCAN_DIRS) {
    walkFiles(path.join(ROOT, dir), files);
  }
  assert.ok(files.length > 1000, `expected to scan World Hub source tree, found only ${files.length} files`);

  const allViolations = [];
  const parseErrors = [];

  for (const abs of files) {
    const rel = path.relative(ROOT, abs);
    const code = fs.readFileSync(abs, 'utf8');
    if (!code.includes('catch') && !code.includes('finally')) continue;
    try {
      const hits = findDirectSupabaseBuilderCatchCalls(code, rel);
      allViolations.push(...hits);
    } catch (err) {
      parseErrors.push(`${rel}: ${err.message}`);
    }
  }

  assert.deepEqual(parseErrors, [], `Parse failures during Supabase builder scan:\n${parseErrors.join('\n')}`);
  assert.deepEqual(
    allViolations,
    [],
    `Found direct .catch()/.finally() chained onto Supabase Postgrest query builder(s) ` +
      `(PostgrestBuilder only implements .then(), so .catch()/.finally() throws TypeError at runtime).\n` +
      `Replace with .then((r) => r, onReject), Promise.resolve(...).catch(...), or try { await ... } catch {}:\n` +
      allViolations.map((v) => `  - ${v.file}:${v.line} (.${v.terminator}): ${v.snippet}`).join('\n')
  );
});
