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

const SCAN_DIRS = [
  'pages',
  'src',
  'lib',
  'scripts',
  'app',
  'utils',
  'services',
  'worker',
  'vendor/commander-shared/src',
];
const SCAN_ROOT_FILES = ['middleware.ts', 'middleware.js', 'middleware.mjs', 'middleware.cjs'];
const SCAN_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const SKIP_DIRS = new Set(['node_modules', '.next', '.git']);

// Sound prefilters: every Postgrest builder starts at a `.from` / `.rpc` member access,
// and every direct violation calls `.catch` or `.finally` as a member property.
const MAY_HAVE_POSTGREST_CALL = /(?:\?\.|\.)\s*(?:from|rpc)\b|\[\s*['"](?:from|rpc)['"]\s*\]/;
const MAY_HAVE_TERMINATOR_CALL = /(?:\?\.|\.)\s*(?:catch|finally)\b|\[\s*['"](?:catch|finally)['"]\s*\]/;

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

const AST_SKIP_KEYS = new Set([
  'loc',
  'start',
  'end',
  'tokens',
  'comments',
  'extra',
  'typeAnnotation',
  'typeParameters',
  'returnType',
  'superTypeParameters',
  'superTypeArguments',
  'typeArguments',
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

export function collectScannedFiles(rootDir = ROOT) {
  const files = [];
  const seen = new Set();
  for (const rel of SCAN_ROOT_FILES) {
    const abs = path.join(rootDir, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && !seen.has(abs)) {
      seen.add(abs);
      files.push(abs);
    }
  }
  for (const dir of SCAN_DIRS) {
    for (const abs of walkFiles(path.join(rootDir, dir))) {
      if (!seen.has(abs)) {
        seen.add(abs);
        files.push(abs);
      }
    }
  }
  return files;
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

function isStorageAccess(node, code) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === 'MemberExpression' || expr.type === 'OptionalMemberExpression') {
    if (memberPropName(expr) === 'storage') return true;
  }
  if (typeof expr.start === 'number' && typeof expr.end === 'number') {
    const src = code.slice(expr.start, expr.end);
    return /(?:^|\.)storage\s*$/.test(src);
  }
  return false;
}

function createScope(parent = null, isFunctionScope = false) {
  return {
    parent,
    isFunctionScope,
    vars: new Map(), // name -> 'builder' | 'other'
    fns: new Map(), // name -> 'builder' | 'other'
  };
}

function nearestFunctionScope(scope) {
  let cur = scope;
  while (cur && !cur.isFunctionScope && cur.parent) {
    cur = cur.parent;
  }
  return cur;
}

function lookupVar(scope, name) {
  for (let cur = scope; cur; cur = cur.parent) {
    if (cur.vars.has(name)) return cur.vars.get(name);
  }
  return null;
}

function lookupFn(scope, name) {
  for (let cur = scope; cur; cur = cur.parent) {
    if (cur.fns.has(name)) return cur.fns.get(name);
    if (cur.vars.has(name)) return null;
  }
  return null;
}

function hasAnyBuilderInChain(scope) {
  for (let cur = scope; cur; cur = cur.parent) {
    for (const v of cur.vars.values()) {
      if (v === 'builder') return true;
    }
    for (const v of cur.fns.values()) {
      if (v === 'builder') return true;
    }
  }
  return false;
}

function setExistingOrLocalVar(scope, name, value) {
  for (let cur = scope; cur; cur = cur.parent) {
    if (cur.vars.has(name)) {
      cur.vars.set(name, value);
      return;
    }
  }
  scope.vars.set(name, value);
}

function setExistingOrLocalFn(scope, name, value) {
  for (let cur = scope; cur; cur = cur.parent) {
    if (cur.fns.has(name)) {
      cur.fns.set(name, value);
      return;
    }
  }
  scope.fns.set(name, value);
}

function snapshotChain(scope) {
  const snaps = [];
  for (let cur = scope; cur; cur = cur.parent) {
    snaps.push({
      scope: cur,
      vars: new Map(cur.vars),
      fns: new Map(cur.fns),
    });
  }
  return snaps;
}

function restoreChain(snaps) {
  for (const snap of snaps) {
    snap.scope.vars = new Map(snap.vars);
    snap.scope.fns = new Map(snap.fns);
  }
}

function joinChains(branchSnapshots) {
  if (branchSnapshots.length === 0) return;
  const depth = branchSnapshots[0].length;
  for (let i = 0; i < depth; i += 1) {
    const targetScope = branchSnapshots[0][i].scope;
    const varKeys = new Set();
    const fnKeys = new Set();
    for (const snap of branchSnapshots) {
      for (const k of snap[i].vars.keys()) varKeys.add(k);
      for (const k of snap[i].fns.keys()) fnKeys.add(k);
    }
    const mergedVars = new Map();
    for (const k of varKeys) {
      let isBuilder = false;
      for (const snap of branchSnapshots) {
        if (snap[i].vars.get(k) === 'builder') {
          isBuilder = true;
          break;
        }
      }
      mergedVars.set(k, isBuilder ? 'builder' : 'other');
    }
    const mergedFns = new Map();
    for (const k of fnKeys) {
      let isBuilder = false;
      for (const snap of branchSnapshots) {
        if (snap[i].fns.get(k) === 'builder') {
          isBuilder = true;
          break;
        }
      }
      mergedFns.set(k, isBuilder ? 'builder' : 'other');
    }
    targetScope.vars = mergedVars;
    targetScope.fns = mergedFns;
  }
}

function statementAlwaysExits(stmt) {
  if (!stmt) return false;
  if (stmt.type === 'ReturnStatement' || stmt.type === 'ThrowStatement') return true;
  if (stmt.type === 'BlockStatement' && Array.isArray(stmt.body)) {
    return stmt.body.some((s) => statementAlwaysExits(s));
  }
  if (stmt.type === 'IfStatement' && stmt.alternate) {
    return statementAlwaysExits(stmt.consequent) && statementAlwaysExits(stmt.alternate);
  }
  return false;
}

function collectPatternNames(pattern, out = []) {
  if (!pattern || typeof pattern !== 'object') return out;
  switch (pattern.type) {
    case 'Identifier':
      out.push(pattern.name);
      break;
    case 'AssignmentPattern':
      collectPatternNames(pattern.left, out);
      break;
    case 'RestElement':
      collectPatternNames(pattern.argument, out);
      break;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) {
        if (el) collectPatternNames(el, out);
      }
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (!prop) continue;
        if (prop.type === 'RestElement') collectPatternNames(prop.argument, out);
        else collectPatternNames(prop.value, out);
      }
      break;
    case 'TSParameterProperty':
      collectPatternNames(pattern.parameter, out);
      break;
    default:
      break;
  }
  return out;
}

function isPostgrestBuilderExpr(node, scope, code, activeFns) {
  const expr = unwrapExpr(node);
  if (!expr) return false;

  if (expr.type === 'Identifier') {
    return lookupVar(scope, expr.name) === 'builder';
  }

  if (expr.type === 'ConditionalExpression') {
    return (
      isPostgrestBuilderExpr(expr.consequent, scope, code, activeFns) ||
      isPostgrestBuilderExpr(expr.alternate, scope, code, activeFns)
    );
  }

  if (expr.type === 'LogicalExpression') {
    return (
      isPostgrestBuilderExpr(expr.left, scope, code, activeFns) ||
      isPostgrestBuilderExpr(expr.right, scope, code, activeFns)
    );
  }

  if (expr.type === 'SequenceExpression' && expr.expressions?.length > 0) {
    return isPostgrestBuilderExpr(
      expr.expressions[expr.expressions.length - 1],
      scope,
      code,
      activeFns
    );
  }

  if (expr.type === 'AssignmentExpression') {
    return isPostgrestBuilderExpr(expr.right, scope, code, activeFns);
  }

  if (expr.type === 'CallExpression' || expr.type === 'OptionalCallExpression') {
    const callee = unwrapExpr(expr.callee);
    if (!callee) return false;

    if (callee.type === 'Identifier') {
      return lookupFn(scope, callee.name) === 'builder';
    }

    if (
      (callee.type === 'ArrowFunctionExpression' || callee.type === 'FunctionExpression') &&
      !callee.async &&
      !callee.generator
    ) {
      return functionReturnsPostgrestBuilder(callee, scope, code, activeFns);
    }

    if (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression') {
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

    return isPostgrestBuilderExpr(receiver, scope, code, activeFns);
  }

  return false;
}

function isBuilderReturningFnExpr(node, scope, code, activeFns) {
  const expr = unwrapExpr(node);
  if (!expr) return false;
  if (expr.type === 'ArrowFunctionExpression' || expr.type === 'FunctionExpression') {
    return functionReturnsPostgrestBuilder(expr, scope, code, activeFns);
  }
  if (expr.type === 'Identifier') {
    return lookupFn(scope, expr.name) === 'builder';
  }
  if (expr.type === 'ConditionalExpression') {
    return (
      isBuilderReturningFnExpr(expr.consequent, scope, code, activeFns) ||
      isBuilderReturningFnExpr(expr.alternate, scope, code, activeFns)
    );
  }
  if (expr.type === 'LogicalExpression') {
    return (
      isBuilderReturningFnExpr(expr.left, scope, code, activeFns) ||
      isBuilderReturningFnExpr(expr.right, scope, code, activeFns)
    );
  }
  return false;
}

function functionReturnsPostgrestBuilder(fnNode, parentScope, code, activeFns) {
  if (!fnNode || fnNode.async || fnNode.generator) return false;
  if (activeFns.has(fnNode)) return false;

  // Quick source-slice skip: a block-bodied function with no `return` cannot return a builder,
  // and a function whose text neither mentions a Postgrest call nor can reach an outer builder
  // variable/helper cannot return a builder either.
  if (typeof fnNode.body?.start === 'number' && typeof fnNode.body?.end === 'number') {
    const bodySrc = code.slice(fnNode.body.start, fnNode.body.end);
    if (fnNode.body.type === 'BlockStatement' && !bodySrc.includes('return')) {
      return false;
    }
    if (!MAY_HAVE_POSTGREST_CALL.test(bodySrc) && !hasAnyBuilderInChain(parentScope)) {
      return false;
    }
  }

  activeFns.add(fnNode);
  try {
    const fnScope = createScope(parentScope, true);
    for (const param of fnNode.params || []) {
      for (const name of collectPatternNames(param)) {
        fnScope.vars.set(name, 'other');
        fnScope.fns.set(name, 'other');
      }
    }
    if (fnNode.body?.type !== 'BlockStatement') {
      return isPostgrestBuilderExpr(fnNode.body, fnScope, code, activeFns);
    }
    const returnTracker = { returnedBuilder: false };
    const dryCtx = {
      code,
      filename: '',
      violations: [],
      seenViolations: new Set(),
      recordViolations: false,
      returnTracker,
      activeFns,
    };
    visitStatementList(fnNode.body.body || [], fnScope, dryCtx);
    return returnTracker.returnedBuilder;
  } finally {
    activeFns.delete(fnNode);
  }
}

function unwrapStatementForPrepass(stmt) {
  if (!stmt) return null;
  if (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration') {
    return stmt.declaration || null;
  }
  return stmt;
}

function preregisterHoistedHelpers(statements, scope, ctx) {
  const candidates = [];
  for (const rawStmt of statements || []) {
    const stmt = unwrapStatementForPrepass(rawStmt);
    if (!stmt) continue;
    if (stmt.type === 'FunctionDeclaration' && stmt.id?.type === 'Identifier') {
      candidates.push({ name: stmt.id.name, expr: stmt, isFnDecl: true });
    } else if (stmt.type === 'VariableDeclaration' && stmt.kind === 'const') {
      for (const decl of stmt.declarations || []) {
        if (decl.id?.type === 'Identifier' && decl.init) {
          const init = unwrapExpr(decl.init);
          if (
            init &&
            (init.type === 'ArrowFunctionExpression' ||
              init.type === 'FunctionExpression' ||
              init.type === 'Identifier' ||
              init.type === 'ConditionalExpression' ||
              init.type === 'LogicalExpression')
          ) {
            candidates.push({ name: decl.id.name, expr: init, isFnDecl: false });
          }
        }
      }
    }
  }
  if (candidates.length === 0) return;

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const c of candidates) {
      if (scope.fns.get(c.name) === 'builder') continue;
      const returnsBuilder = c.isFnDecl
        ? functionReturnsPostgrestBuilder(c.expr, scope, ctx.code, ctx.activeFns)
        : isBuilderReturningFnExpr(c.expr, scope, ctx.code, ctx.activeFns);
      const next = returnsBuilder ? 'builder' : 'other';
      if (
        c.isFnDecl ||
        returnsBuilder ||
        c.expr.type === 'ArrowFunctionExpression' ||
        c.expr.type === 'FunctionExpression'
      ) {
        if (scope.fns.get(c.name) !== next) {
          scope.fns.set(c.name, next);
          if (returnsBuilder) changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

function visitPatternDefaults(pattern, scope, ctx) {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'AssignmentPattern':
      visitNode(pattern.right, scope, ctx);
      visitPatternDefaults(pattern.left, scope, ctx);
      break;
    case 'RestElement':
      visitPatternDefaults(pattern.argument, scope, ctx);
      break;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) {
        if (el) visitPatternDefaults(el, scope, ctx);
      }
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (!prop) continue;
        if (prop.type === 'RestElement') visitPatternDefaults(prop.argument, scope, ctx);
        else {
          if (prop.computed && prop.key) visitNode(prop.key, scope, ctx);
          visitPatternDefaults(prop.value, scope, ctx);
        }
      }
      break;
    case 'TSParameterProperty':
      visitPatternDefaults(pattern.parameter, scope, ctx);
      break;
    default:
      break;
  }
}

function visitFunctionBody(fnNode, parentScope, ctx) {
  // Dry-run return analysis for an outer helper never descends into nested functions.
  if (ctx.returnTracker) return;

  const fnScope = createScope(parentScope, true);
  if (fnNode.type === 'FunctionExpression' && fnNode.id?.type === 'Identifier') {
    const returnsBuilder = functionReturnsPostgrestBuilder(fnNode, parentScope, ctx.code, ctx.activeFns);
    fnScope.fns.set(fnNode.id.name, returnsBuilder ? 'builder' : 'other');
  }
  for (const param of fnNode.params || []) {
    visitPatternDefaults(param, fnScope, ctx);
    for (const name of collectPatternNames(param)) {
      fnScope.vars.set(name, 'other');
      fnScope.fns.set(name, 'other');
    }
  }
  if (fnNode.body?.type === 'BlockStatement') {
    visitStatementList(fnNode.body.body || [], fnScope, ctx);
  } else if (fnNode.body) {
    visitNode(fnNode.body, fnScope, ctx);
  }
}

function visitStatementList(statements, scope, ctx) {
  preregisterHoistedHelpers(statements, scope, ctx);
  for (const stmt of statements || []) {
    visitNode(stmt, scope, ctx);
    if (ctx.returnTracker?.returnedBuilder) return;
  }
}

function visitGenericChildren(node, scope, ctx) {
  for (const key of Object.keys(node)) {
    if (AST_SKIP_KEYS.has(key)) continue;
    const val = node[key];
    if (!val || typeof val !== 'object') continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === 'object' && typeof item.type === 'string') {
          visitNode(item, scope, ctx);
        }
      }
    } else if (typeof val.type === 'string') {
      visitNode(val, scope, ctx);
    }
  }
}

function visitNode(node, scope, ctx) {
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
  if (ctx.returnTracker?.returnedBuilder) return;

  switch (node.type) {
    case 'JSXElement':
    case 'JSXFragment':
      if (ctx.returnTracker) return;
      visitGenericChildren(node, scope, ctx);
      return;

    case 'Program':
      visitStatementList(node.body || [], scope, ctx);
      return;

    case 'BlockStatement': {
      const blockScope = createScope(scope, false);
      visitStatementList(node.body || [], blockScope, ctx);
      return;
    }

    case 'VariableDeclaration': {
      const targetScope = node.kind === 'var' ? nearestFunctionScope(scope) : scope;
      for (const decl of node.declarations || []) {
        if (decl.init) {
          visitNode(decl.init, scope, ctx);
        }
        if (decl.id?.type === 'Identifier') {
          const isBuilder = decl.init
            ? isPostgrestBuilderExpr(decl.init, scope, ctx.code, ctx.activeFns)
            : false;
          targetScope.vars.set(decl.id.name, isBuilder ? 'builder' : 'other');
          if (decl.init) {
            // `const` helpers were already analyzed in preregisterHoistedHelpers.
            const alreadyPreregistered =
              node.kind === 'const' && targetScope.fns.has(decl.id.name);
            if (!alreadyPreregistered) {
              const initExpr = unwrapExpr(decl.init);
              const isBuilderFn = isBuilderReturningFnExpr(initExpr, scope, ctx.code, ctx.activeFns);
              if (isBuilderFn) {
                targetScope.fns.set(decl.id.name, 'builder');
              } else if (
                initExpr &&
                (initExpr.type === 'ArrowFunctionExpression' ||
                  initExpr.type === 'FunctionExpression' ||
                  targetScope.fns.has(decl.id.name))
              ) {
                targetScope.fns.set(decl.id.name, 'other');
              }
            }
          } else if (targetScope.fns.has(decl.id.name)) {
            targetScope.fns.set(decl.id.name, 'other');
          }
        } else if (decl.id) {
          visitPatternDefaults(decl.id, scope, ctx);
          for (const name of collectPatternNames(decl.id)) {
            targetScope.vars.set(name, 'other');
            targetScope.fns.set(name, 'other');
          }
        }
      }
      return;
    }

    case 'FunctionDeclaration': {
      if (node.id?.type === 'Identifier' && !scope.fns.has(node.id.name)) {
        const returnsBuilder = functionReturnsPostgrestBuilder(node, scope, ctx.code, ctx.activeFns);
        scope.fns.set(node.id.name, returnsBuilder ? 'builder' : 'other');
      }
      visitFunctionBody(node, scope, ctx);
      return;
    }

    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
    case 'ObjectMethod':
    case 'ClassMethod':
    case 'ClassPrivateMethod':
      visitFunctionBody(node, scope, ctx);
      return;

    case 'AssignmentExpression': {
      visitNode(node.right, scope, ctx);
      if (node.left?.type === 'Identifier') {
        const isRightBuilder = isPostgrestBuilderExpr(node.right, scope, ctx.code, ctx.activeFns);
        const isRightBuilderFn = isBuilderReturningFnExpr(node.right, scope, ctx.code, ctx.activeFns);
        if (node.operator === '=') {
          setExistingOrLocalVar(scope, node.left.name, isRightBuilder ? 'builder' : 'other');
          if (isRightBuilderFn) {
            setExistingOrLocalFn(scope, node.left.name, 'builder');
          } else if (lookupFn(scope, node.left.name) !== null) {
            setExistingOrLocalFn(scope, node.left.name, 'other');
          }
        } else if (node.operator === '||=' || node.operator === '&&=' || node.operator === '??=') {
          if (isRightBuilder) {
            setExistingOrLocalVar(scope, node.left.name, 'builder');
          }
          if (isRightBuilderFn) {
            setExistingOrLocalFn(scope, node.left.name, 'builder');
          }
        } else {
          setExistingOrLocalVar(scope, node.left.name, 'other');
        }
      } else if (node.left) {
        visitNode(node.left, scope, ctx);
        for (const name of collectPatternNames(node.left)) {
          setExistingOrLocalVar(scope, name, 'other');
        }
      }
      return;
    }

    case 'IfStatement': {
      visitNode(node.test, scope, ctx);
      const before = snapshotChain(scope);
      visitNode(node.consequent, scope, ctx);
      const afterThen = snapshotChain(scope);
      const thenExits = statementAlwaysExits(node.consequent);
      restoreChain(before);
      if (node.alternate) {
        visitNode(node.alternate, scope, ctx);
        const afterElse = snapshotChain(scope);
        const elseExits = statementAlwaysExits(node.alternate);
        const live = [];
        if (!thenExits) live.push(afterThen);
        if (!elseExits) live.push(afterElse);
        if (live.length > 0) joinChains(live);
        else restoreChain(before);
      } else {
        joinChains(thenExits ? [before] : [afterThen, before]);
      }
      return;
    }

    case 'ConditionalExpression': {
      visitNode(node.test, scope, ctx);
      const before = snapshotChain(scope);
      visitNode(node.consequent, scope, ctx);
      const afterThen = snapshotChain(scope);
      restoreChain(before);
      visitNode(node.alternate, scope, ctx);
      const afterElse = snapshotChain(scope);
      joinChains([afterThen, afterElse]);
      return;
    }

    case 'LogicalExpression': {
      visitNode(node.left, scope, ctx);
      const beforeRight = snapshotChain(scope);
      visitNode(node.right, scope, ctx);
      const afterRight = snapshotChain(scope);
      joinChains([beforeRight, afterRight]);
      return;
    }

    case 'SwitchStatement': {
      visitNode(node.discriminant, scope, ctx);
      const before = snapshotChain(scope);
      const switchScope = createScope(scope, false);
      const branchSnaps = [];
      let hasDefault = false;
      for (const c of node.cases || []) {
        if (!c.test) hasDefault = true;
        else visitNode(c.test, switchScope, ctx);
        const caseStart = snapshotChain(scope);
        for (const stmt of c.consequent || []) {
          visitNode(stmt, switchScope, ctx);
        }
        branchSnaps.push(snapshotChain(scope));
        restoreChain(caseStart);
      }
      if (!hasDefault) branchSnaps.push(before);
      joinChains(branchSnaps);
      return;
    }

    case 'TryStatement': {
      const before = snapshotChain(scope);
      visitNode(node.block, scope, ctx);
      const afterTry = snapshotChain(scope);
      const tryExits = statementAlwaysExits(node.block);
      const outcomes = [];
      if (!tryExits) outcomes.push(afterTry);
      const finalizerInputs = [before, afterTry];

      if (node.handler) {
        joinChains([before, afterTry]);
        const catchScope = createScope(scope, false);
        if (node.handler.param) {
          visitPatternDefaults(node.handler.param, catchScope, ctx);
          for (const name of collectPatternNames(node.handler.param)) {
            catchScope.vars.set(name, 'other');
            catchScope.fns.set(name, 'other');
          }
        }
        visitStatementList(node.handler.body?.body || [], catchScope, ctx);
        const afterCatch = snapshotChain(scope);
        const catchExits = statementAlwaysExits(node.handler.body);
        if (!catchExits) outcomes.push(afterCatch);
        finalizerInputs.push(afterCatch);
      }

      if (node.finalizer) {
        joinChains(finalizerInputs);
        visitNode(node.finalizer, scope, ctx);
      } else if (outcomes.length > 0) {
        joinChains(outcomes);
      } else {
        restoreChain(before);
      }
      return;
    }

    case 'ForStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForInStatement':
    case 'ForOfStatement': {
      const loopScope = createScope(scope, false);
      if (node.type === 'ForStatement' && node.init) {
        visitNode(node.init, loopScope, ctx);
      } else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
        visitNode(node.right, loopScope, ctx);
        if (node.left?.type === 'VariableDeclaration') {
          visitNode(node.left, loopScope, ctx);
        } else if (node.left) {
          for (const name of collectPatternNames(node.left)) {
            setExistingOrLocalVar(loopScope, name, 'other');
          }
        }
      }
      const beforeLoop = snapshotChain(loopScope);
      // Up to two iterations capture loop-carried builder assignments while
      // `seenViolations` guarantees each call site is reported at most once.
      for (let iter = 0; iter < 2; iter += 1) {
        if (node.test) visitNode(node.test, loopScope, ctx);
        visitNode(node.body, loopScope, ctx);
        if (node.update) visitNode(node.update, loopScope, ctx);
        const afterIter = snapshotChain(loopScope);
        joinChains([beforeLoop, afterIter]);
        if (iter === 0 && !hasAnyBuilderInChain(loopScope)) break;
      }
      return;
    }

    case 'ReturnStatement': {
      if (node.argument) {
        visitNode(node.argument, scope, ctx);
        if (
          ctx.returnTracker &&
          isPostgrestBuilderExpr(node.argument, scope, ctx.code, ctx.activeFns)
        ) {
          ctx.returnTracker.returnedBuilder = true;
        }
      }
      return;
    }

    case 'CallExpression':
    case 'OptionalCallExpression': {
      const callee = unwrapExpr(node.callee);
      const isMemberCallee =
        callee &&
        (callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression');

      if (isMemberCallee) {
        visitNode(callee.object, scope, ctx);
        if (callee.computed && callee.property) {
          visitNode(callee.property, scope, ctx);
        }
        const terminator = memberPropName(callee);
        if (
          ctx.recordViolations &&
          (terminator === 'catch' || terminator === 'finally') &&
          isPostgrestBuilderExpr(callee.object, scope, ctx.code, ctx.activeFns)
        ) {
          const key = `${node.start}:${terminator}`;
          if (!ctx.seenViolations.has(key)) {
            ctx.seenViolations.add(key);
            const line = callee.property?.loc?.start?.line ?? node.loc?.start?.line ?? 0;
            const snippet = ctx.code
              .slice(node.start, Math.min(node.end, node.start + 160))
              .replace(/\s+/g, ' ');
            ctx.violations.push({
              file: ctx.filename,
              line,
              terminator,
              snippet,
            });
          }
        }
      } else if (callee) {
        visitNode(callee, scope, ctx);
      }

      for (const arg of node.arguments || []) {
        visitNode(arg, scope, ctx);
      }
      return;
    }

    default:
      visitGenericChildren(node, scope, ctx);
  }
}

export function findDirectSupabaseBuilderCatchCalls(code, filename = 'source.js') {
  if (!MAY_HAVE_TERMINATOR_CALL.test(code)) return [];
  if (!MAY_HAVE_POSTGREST_CALL.test(code)) return [];

  const ast = parseSource(code, filename);
  const rootScope = createScope(null, true);
  const ctx = {
    code,
    filename,
    violations: [],
    seenViolations: new Set(),
    recordViolations: true,
    returnTracker: null,
    activeFns: new Set(),
  };
  visitNode(ast.program, rootScope, ctx);
  return ctx.violations;
}

/**
 * Strict PromiseLike query builder matching @supabase/postgrest-js runtime shape:
 * implements ONLY `.then()` with `.catch` and `.finally` strictly undefined.
 */
function strictPromiseLike(factory) {
  const builder = Object.create(null);
  builder.then = (onFulfilled, onRejected) =>
    Promise.resolve().then(factory).then(onFulfilled, onRejected);
  return builder;
}

async function loadPremiumFeatureGateWithStrictSupabase(supabaseMock, busEvents = []) {
  const gatePath = path.join(ROOT, 'vendor/commander-shared/src/lib/gates/premiumFeatureGate.js');
  const raw = fs.readFileSync(gatePath, 'utf8');
  const key = `__sp_gate_test_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  globalThis[key] = {
    supabase: supabaseMock,
    busEmit: {
      diamondsSpent(amount, source) {
        busEvents.push({ amount, source });
      },
    },
    writeVipProof() {},
    readVipProof() {
      return false;
    },
    clearVipProof() {},
  };

  const rewritten = raw
    .replace(
      /import\s*\{\s*supabase\s*\}\s*from\s*['"]\.\.\/supabase['"];?/,
      `const { supabase } = globalThis[${JSON.stringify(key)}];`
    )
    .replace(
      /import\s*\{\s*busEmit\s*\}\s*from\s*['"]\.\.\/\.\.\/engine\/EventBus['"];?/,
      `const { busEmit } = globalThis[${JSON.stringify(key)}];`
    )
    .replace(
      /import\s*\{\s*writeVipProof,\s*readVipProof,\s*clearVipProof\s*\}\s*from\s*['"]\.\/vipCache['"];?/,
      `const { writeVipProof, readVipProof, clearVipProof } = globalThis[${JSON.stringify(key)}];`
    );

  try {
    const modUrl = `data:text/javascript;base64,${Buffer.from(rewritten, 'utf8').toString('base64')}`;
    return await import(modUrl);
  } finally {
    delete globalThis[key];
  }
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
    // LogicalExpression blind spot
    `async function f(ok) { await (ok && supabase.from('t').select('*')).catch(() => null); }`,
    `async function f(a) { await (a || supabase.rpc('x')).catch(() => null); }`,
    `async function f(a) { await (a ?? supabase.from('t').select('*')).finally(() => {}); }`,
    `async function f(ok) { const q = ok && supabase.from('t').select('*'); await q.catch(() => null); }`,
    // Non-async helper function returning a Postgrest builder
    `const mk = () => supabase.from('t').select('*'); async function f() { await mk().catch(() => null); }`,
    `function mk(id) { let q = supabase.from('t').select('*'); if (id) q = q.eq('id', id); return q; } async function f() { await mk(1).maybeSingle().finally(() => {}); }`,
    `async function f() { await mk().catch(() => null); } function mk() { return supabase.rpc('award_diamonds', {}); }`,
    `const mk1 = () => supabase.from('t').select('*'); const mk2 = () => mk1().eq('a', 1); mk2().catch(() => null);`,
    // Reassignment after violation must NOT erase the earlier violation
    `async function f() { let q = supabase.from('t').select('*'); q.catch(() => null); q = fetch('/api'); await q.catch(() => null); }`,
    `async function f() { let q = supabase.from('t').select('*'); q.finally(() => {}); q = Promise.resolve(q); await q.finally(() => {}); }`,
    // Conditional branch may still be a Postgrest builder
    `async function f(cond) { let q = fetch('/api'); if (cond) { q = supabase.from('t').select('*'); } await q.catch(() => null); }`,
  ];

  for (const sample of badSamples) {
    const hits = findDirectSupabaseBuilderCatchCalls(sample, 'sample.ts');
    assert.equal(hits.length, 1, `expected detector to flag exactly 1 violation in: ${sample}\ngot: ${JSON.stringify(hits)}`);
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
    // Safe LogicalExpression (already converted to real Promise or non-builder)
    `async function f(ok) { await (ok && fetch('/api/health')).catch(() => null); }`,
    `async function f(ok) { await (ok && Promise.resolve(supabase.from('t').select('*'))).catch(() => null); }`,
    `async function f(ok) { await (ok && supabase.from('t').select('*').then((r) => r)).catch(() => null); }`,
    // Async helper ALWAYS returns a native Promise (safe to .catch/.finally)
    `const mk = async () => supabase.from('t').select('*'); mk().catch(() => null);`,
    `async function mk() { return supabase.rpc('award_diamonds', {}); } mk().finally(() => {});`,
    // Helper whose nested arrow returns a builder, while helper itself returns fetch()
    `function mk() { const inner = () => supabase.from('t').select('*'); void inner; return fetch('/api'); } mk().catch(() => null);`,
    // Reassignment BEFORE .catch() converts variable to a real Promise
    `async function f() { let q = supabase.from('t').select('*'); q = Promise.resolve(q); await q.catch(() => null); }`,
    `async function f() { let q = supabase.from('t').select('*'); await q; q = fetch('/api'); await q.catch(() => null); }`,
    // Inner block or parameter shadowing an outer builder variable
    `async function f() { const q = supabase.from('t').select('*'); { const q = fetch('/api'); await q.catch(() => null); } await q; }`,
    `const q = supabase.from('t').select('*'); function g(q) { return q.catch(() => null); }`,
  ];

  for (const sample of goodSamples) {
    const hits = findDirectSupabaseBuilderCatchCalls(sample, 'safe.ts');
    assert.deepEqual(hits, [], `unexpected false positive on: ${sample}`);
  }
});

test('behavioral regression: premiumFeatureGate refund and vip_subscriptions upsert paths survive strict PromiseLike builders', async () => {
  // 1. purchaseFeatureAccess refund path when access insert fails + award_diamonds rejects
  {
    const rpcCalls = [];
    const strictSb = {
      rpc(fn, args) {
        rpcCalls.push({ fn, args });
        if (fn === 'get_my_full_profile') {
          return strictPromiseLike(() => ({ data: { id: 'u1', is_vip: false, diamonds: 100 }, error: null }));
        }
        if (fn === 'deduct_diamonds') {
          return strictPromiseLike(() => ({ data: { success: true, balance: 75 }, error: null }));
        }
        if (fn === 'award_diamonds') {
          return strictPromiseLike(() => {
            throw new Error('transient refund network error');
          });
        }
        return strictPromiseLike(() => ({ data: null, error: null }));
      },
      from(table) {
        if (table === 'premium_feature_access') {
          return {
            insert() {
              return strictPromiseLike(() => ({ error: { message: 'insert failed' } }));
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };
    const gate = await loadPremiumFeatureGateWithStrictSupabase(strictSb);
    const res = await gate.purchaseFeatureAccess('u1', 'bankroll_pro', 25, 24);
    assert.equal(res.success, false);
    assert.match(res.error, /Failed To Grant Access/i);
    assert.ok(
      rpcCalls.some((c) => c.fn === 'award_diamonds' && c.args.p_source === 'feature_unlock_refund' && c.args.p_amount === 25),
      'expected feature_unlock_refund via award_diamonds on access grant failure'
    );
  }

  // 2. purchaseVipWithDiamonds refund path + fallback to add_diamonds_to_balance when award_diamonds errors
  {
    const rpcCalls = [];
    const strictSb = {
      rpc(fn, args) {
        rpcCalls.push({ fn, args });
        if (fn === 'get_my_full_profile') {
          return strictPromiseLike(() => ({ data: { id: 'u2', is_vip: false, diamonds: 2500 }, error: null }));
        }
        if (fn === 'deduct_diamonds') {
          return strictPromiseLike(() => ({ data: { success: true, balance: 501 }, error: null }));
        }
        if (fn === 'award_diamonds') {
          return strictPromiseLike(() => ({ data: null, error: { message: 'award_diamonds unavailable' } }));
        }
        if (fn === 'add_diamonds_to_balance') {
          return strictPromiseLike(() => {
            throw new Error('fallback also threw');
          });
        }
        return strictPromiseLike(() => ({ data: null, error: null }));
      },
      from(table) {
        if (table === 'profiles') {
          return {
            update() {
              return {
                eq() {
                  return strictPromiseLike(() => ({ error: { message: 'vip update failed' } }));
                },
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };
    const gate = await loadPremiumFeatureGateWithStrictSupabase(strictSb);
    const res = await gate.purchaseVipWithDiamonds('u2');
    assert.equal(res.success, false);
    assert.match(res.error, /Failed To Activate VIP/i);
    assert.ok(
      rpcCalls.some((c) => c.fn === 'award_diamonds' && c.args.p_source === 'vip_membership_refund'),
      'expected primary vip_membership_refund via award_diamonds'
    );
    assert.ok(
      rpcCalls.some((c) => c.fn === 'add_diamonds_to_balance' && c.args.p_type === 'vip_membership_refund'),
      'expected fallback vip_membership_refund via add_diamonds_to_balance'
    );
  }

  // 3. purchaseVipWithDiamonds success path when non-critical vip_subscriptions.upsert rejects on strict PromiseLike
  {
    const upsertCalls = [];
    const busEvents = [];
    const stored = new Map();
    const dispatchedEvents = [];
    const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const prevStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        dispatchEvent(evt) {
          dispatchedEvents.push(evt);
        },
      },
    });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        setItem(k, v) {
          stored.set(String(k), String(v));
        },
        getItem(k) {
          return stored.has(String(k)) ? stored.get(String(k)) : null;
        },
        removeItem(k) {
          stored.delete(String(k));
        },
      },
    });
    try {
      const strictSb = {
        rpc(fn) {
          if (fn === 'get_my_full_profile') {
            return strictPromiseLike(() => ({ data: { id: 'u3', is_vip: false, diamonds: 2500 }, error: null }));
          }
          if (fn === 'deduct_diamonds') {
            return strictPromiseLike(() => ({ data: { success: true, balance: 501 }, error: null }));
          }
          return strictPromiseLike(() => ({ data: null, error: null }));
        },
        from(table) {
          if (table === 'profiles') {
            return {
              update() {
                return {
                  eq() {
                    return strictPromiseLike(() => ({ error: null }));
                  },
                };
              },
            };
          }
          if (table === 'vip_subscriptions') {
            return {
              upsert(row, opts) {
                upsertCalls.push({ row, opts });
                return strictPromiseLike(() => {
                  throw new Error('non-critical vip_subscriptions upsert failure');
                });
              },
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        },
      };
      const gate = await loadPremiumFeatureGateWithStrictSupabase(strictSb, busEvents);
      const res = await gate.purchaseVipWithDiamonds('u3');
      assert.equal(res.success, true);
      assert.equal(res.newBalance, 501);
      assert.equal(upsertCalls.length, 1);
      assert.equal(upsertCalls[0].row.user_id, 'u3');
      assert.deepEqual(upsertCalls[0].opts, { onConflict: 'user_id' });
      assert.equal(busEvents.length, 1);
      assert.equal(stored.get('sp-vip-tier'), 'monthly');
      assert.equal(dispatchedEvents.length, 1);
      assert.equal(dispatchedEvents[0].type, 'vip-status-changed');
    } finally {
      if (prevWindowDesc) Object.defineProperty(globalThis, 'window', prevWindowDesc);
      else delete globalThis.window;
      if (prevStorageDesc) Object.defineProperty(globalThis, 'localStorage', prevStorageDesc);
      else delete globalThis.localStorage;
    }
  }
});

test('scan coverage includes vendored commander-shared source and root middleware', () => {
  const scanned = new Set(collectScannedFiles(ROOT).map((abs) => path.relative(ROOT, abs)));
  assert.ok(
    scanned.has('vendor/commander-shared/src/lib/gates/premiumFeatureGate.js'),
    'expected vendor/commander-shared/src/lib/gates/premiumFeatureGate.js to be scanned'
  );
  assert.ok(
    scanned.has('middleware.ts'),
    'expected root middleware.ts to be scanned'
  );
});

test('World Hub source tree has zero direct .catch() or .finally() calls on Supabase Postgrest builders', () => {
  const files = collectScannedFiles(ROOT);
  assert.ok(files.length > 1000, `expected to scan World Hub source tree, found only ${files.length} files`);

  const allViolations = [];
  const parseErrors = [];

  for (const abs of files) {
    const rel = path.relative(ROOT, abs);
    const code = fs.readFileSync(abs, 'utf8');
    if (!MAY_HAVE_TERMINATOR_CALL.test(code)) continue;
    if (!MAY_HAVE_POSTGREST_CALL.test(code)) continue;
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
