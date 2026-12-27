/**
 * rpc-contract.mjs - what each `.rpc()` call in the World Hub sends, read from
 * the syntax tree (CHECK 26b, Club Arena issue #13720).
 *
 * PostgREST finds a function by the NAMES of the parameters it is sent, so one
 * wrong name is a 404 on every call. Club Arena's audit-second-writer.mjs reads
 * those names with a text pattern and cannot see a payload held in a variable,
 * built by a helper or absent altogether. This reads the same calls from the
 * TypeScript syntax tree and follows all three.
 *
 * It never guesses. A payload it cannot follow comes back with `variants: null`
 * and the check counts it out loud as unreadable.
 *
 * One call can send different names on different runs (`...(x ? { p_x } : {})`,
 * `if (x) args.p_x = x`), so a payload is a list of VARIANTS, each a sorted list
 * of names, and every variant must fit an overload.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const MAX_VARIANTS = 32;
const MAX_DEPTH = 8;

const unique = (variants) => {
  const seen = new Map();
  for (const v of variants) {
    const keys = [...new Set(v)].sort();
    seen.set(keys.join(','), keys);
  }
  return seen.size > MAX_VARIANTS ? null : [...seen.values()];
};
const cross = (a, b) => (a && b ? unique(a.flatMap((x) => b.map((y) => [...x, ...y]))) : null);
const either = (a, b) => (a && b ? unique([...a, ...b]) : null);

const bare = (node) => {
  let n = node;
  while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)
    || ts.isAwaitExpression(n) || ts.isSatisfiesExpression?.(n) || ts.isTypeAssertionExpression?.(n))) n = n.expression;
  return n;
};
const isFn = (n) => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
const isEmpty = (n) => !n || n.kind === ts.SyntaxKind.NullKeyword || n.kind === ts.SyntaxKind.FalseKeyword
  || (ts.isIdentifier(n) && n.text === 'undefined');

const EXTENSIONS = ['', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '/index.js', '/index.mjs', '/index.ts'];
const parsed = new Map();

export function parse(text, file) {
  const kind = /\.ts$/.test(file) ? ts.ScriptKind.TS : /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  if (source.parseDiagnostics?.length) throw new Error(`${file} does not parse: ${ts.flattenDiagnosticMessageText(source.parseDiagnostics[0].messageText, ' ')}`);
  return source;
}
export function load(file) {
  if (!parsed.has(file)) parsed.set(file, parse(fs.readFileSync(file, 'utf8'), file));
  return parsed.get(file);
}

/** The file a relative (or `@/`) import names, or null for a package. */
function moduleFile(from, source) {
  const base = from.startsWith('.') ? path.resolve(path.dirname(source.fileName), from)
    : from.startsWith('@/') ? path.resolve('src', from.slice(2)) : null;
  if (!base) return null;
  return EXTENSIONS.map((e) => base + e).find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) ?? null;
}

/** A name exported by a module: its variable or function, following one more re-export. */
function exportedFrom(file, name, hops = 0) {
  if (!file || hops > 3) return null;
  const source = load(file);
  for (const s of source.statements) {
    if (ts.isFunctionDeclaration(s) && s.name?.text === name) return { kind: 'function', fn: s, source };
    if (ts.isVariableStatement(s)) {
      const d = s.declarationList.declarations.find((x) => ts.isIdentifier(x.name) && x.name.text === name);
      if (d) return { kind: 'variable', node: d, scope: source, source };
    }
    if (ts.isExportDeclaration(s) && s.moduleSpecifier && s.exportClause && ts.isNamedExports(s.exportClause)) {
      const e = s.exportClause.elements.find((x) => x.name.text === name);
      if (e) return exportedFrom(moduleFile(s.moduleSpecifier.text, source), (e.propertyName ?? e.name).text, hops + 1);
    }
  }
  return null;
}

/** The declaration an identifier refers to; an import is followed into its module. */
function resolve(id, source) {
  const d = declarationOf(id);
  if (d?.kind !== 'import') return d && { ...d, source };
  return exportedFrom(moduleFile(d.from, source), d.name, 0) ?? { ...d, source };
}

/** The declaration an identifier refers to, by walking out through its scopes. */
function declarationOf(id) {
  for (let scope = id.parent; scope; scope = scope.parent) {
    if (isFn(scope)) {
      const index = scope.parameters.findIndex((p) => ts.isIdentifier(p.name) && p.name.text === id.text);
      if (index !== -1) return { kind: 'parameter', fn: scope, index, node: scope.parameters[index] };
    }
    const statements = ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isCaseClause(scope) ? scope.statements : [];
    for (const s of statements) {
      if (ts.isFunctionDeclaration(s) && s.name?.text === id.text) return { kind: 'function', fn: s };
      if (ts.isImportDeclaration(s)) {
        const named = s.importClause?.namedBindings;
        const hit = named && ts.isNamedImports(named) ? named.elements.find((e) => e.name.text === id.text) : null;
        if (hit) return { kind: 'import', from: s.moduleSpecifier.text, name: (hit.propertyName ?? hit.name).text };
        if (s.importClause?.name?.text === id.text) return { kind: 'import', from: s.moduleSpecifier.text, name: 'default' };
      }
      if (!ts.isVariableStatement(s)) continue;
      for (const d of s.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === id.text) return { kind: 'variable', node: d, scope };
      }
    }
    if ((ts.isForOfStatement(scope) || ts.isForStatement(scope)) && scope.initializer && ts.isVariableDeclarationList(scope.initializer)) {
      const d = scope.initializer.declarations.find((x) => ts.isIdentifier(x.name) && x.name.text === id.text);
      if (d) return { kind: ts.isForOfStatement(scope) ? 'each' : 'variable', node: d, scope, over: scope.expression };
    }
  }
  return null;
}

const each = (root, visit) => { visit(root); ts.forEachChild(root, (c) => each(c, visit)); };

/** The name a function is called by in its own file, or null. */
function nameOf(fn) {
  if (fn.name && ts.isIdentifier(fn.name)) return fn.name;
  let p = fn.parent;
  while (p && (ts.isCallExpression(p) || ts.isParenthesizedExpression(p))) p = p.parent; // useCallback(...)
  return p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) ? p.name : null;
}
const exported = (fn) => {
  let n = fn;
  while (n && !ts.isSourceFile(n.parent)) {
    n = n.parent;
    if (isFn(n)) return false; // declared inside a function: only that function can reach it
  }
  return Boolean(n && ts.canHaveModifiers(n) && ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
};

/** Every call of `fn` in its own file; null when it can also be called from elsewhere or handed on. */
function callersOf(fn, source) {
  const name = nameOf(fn);
  if (!name || exported(fn)) return null;
  const calls = [];
  let escapes = false;
  each(source, (n) => {
    if (!ts.isIdentifier(n) || n.text !== name.text || n === name) return;
    if (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) return;
    if (ts.isPropertyAssignment(n.parent) && n.parent.name === n) return;
    if (ts.isExportSpecifier(n.parent)) { escapes = true; return; }
    const d = declarationOf(n);
    if (!d || (d.fn !== fn && d.node?.name !== name)) return;
    if (ts.isCallExpression(n.parent) && n.parent.expression === n) calls.push(n.parent);
    else escapes = true;
  });
  return escapes || !calls.length ? null : calls;
}

/** Whether `node` runs every time `scope` does. */
function always(node, scope) {
  for (let n = node.parent; n && n !== scope; n = n.parent) {
    if (ts.isIfStatement(n) || ts.isConditionalExpression(n) || ts.isIterationStatement(n, false) || ts.isCaseClause(n)
      || ts.isDefaultClause(n) || ts.isCatchClause(n) || isFn(n)
      || (ts.isBinaryExpression(n) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind))) return false;
  }
  return true;
}

/** `if (!x) return` stands beside `const x = ...`, so an empty x is never sent. */
const refusedWhenEmpty = (d) => (d.scope.statements ?? []).some((s) => ts.isIfStatement(s)
  && s.expression.getText() === `!${d.node.name.text}` && /^\{?\s*(return|throw)\b/.test(s.thenStatement.getText()));

/** Whether `node` runs only when a test matching `pattern` holds. */
function under(node, pattern, scope) {
  for (let n = node; n && n !== scope; n = n.parent) {
    if (ts.isIfStatement(n.parent) && n.parent.thenStatement === n && pattern.test(n.parent.expression.getText())) return true;
  }
  return false;
}

/** Names added to a variable after it was declared and before it is sent. */
function laterNames(variants, decl, use, source, depth, not = null) {
  let out = variants;
  each(decl.scope, (n) => {
    if (!out || n.pos >= use.pos || (not && under(n, not, decl.scope))) return;
    if (ts.isCallExpression(n) && n.expression.getText(source) === 'Object.assign' && ts.isIdentifier(n.arguments[0] ?? source)
      && n.arguments[0].text === decl.node.name.text) { out = null; return; }
    if (ts.isDeleteExpression(n) && n.expression.expression && ts.isIdentifier(n.expression.expression)
      && n.expression.expression.text === decl.node.name.text) { out = null; return; }
    if (!ts.isBinaryExpression(n) || n.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return;
    const { left, right } = n;
    if (ts.isIdentifier(left) && left.text === decl.node.name.text && declarationOf(left)?.node === decl.node) {
      const next = payloadOf(right, source, depth + 1);
      out = always(n, decl.scope) ? next : either(out, next);
      return;
    }
    const base = (ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) ? left.expression : null;
    if (!base || !ts.isIdentifier(base) || base.text !== decl.node.name.text || declarationOf(base)?.node !== decl.node) return;
    const key = ts.isPropertyAccessExpression(left) ? left.name.text
      : ts.isStringLiteralLike(left.argumentExpression) ? left.argumentExpression.text : null;
    if (!key) { out = null; return; }
    const added = cross(out, [[key]]);
    out = always(n, decl.scope) ? added : either(out, added);
  });
  return out;
}

/** The one object literal an expression always is, or null. */
function objectOf(expr, source, depth = 0) {
  const n = bare(expr);
  if (!n || depth > MAX_DEPTH) return null;
  if (ts.isObjectLiteralExpression(n)) return { node: n, source };
  const id = ts.isIdentifier(n) ? n : ts.isCallExpression(n) && ts.isIdentifier(n.expression) ? n.expression : null;
  const d = id && resolve(id, source);
  if (id === n) return d?.kind === 'variable' && d.node.parent.flags & ts.NodeFlags.Const ? objectOf(d.node.initializer, d.source, depth + 1) : null;
  if (d?.kind !== 'function' || !d.fn.body) return null;
  const returns = [];
  const visit = (c) => { if (isFn(c)) return; if (ts.isReturnStatement(c)) returns.push(c); ts.forEachChild(c, visit); };
  ts.forEachChild(d.fn.body, visit);
  return returns.length === 1 ? objectOf(returns[0].expression, d.source, depth + 1) : null;
}

/** The possible lists of names an expression sends, or null when it cannot be read. */
export function payloadOf(expr, source, depth = 0) {
  const n = bare(expr);
  if (depth > MAX_DEPTH) return null;
  if (isEmpty(n)) return [[]];
  if (ts.isObjectLiteralExpression(n)) {
    let out = [[]];
    for (const p of n.properties) {
      if (ts.isSpreadAssignment(p)) out = cross(out, payloadOf(p.expression, source, depth + 1));
      else if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name))) out = cross(out, [[p.name.text]]);
      else return null;
      if (!out) return null;
    }
    return out;
  }
  if (ts.isConditionalExpression(n)) return either(payloadOf(n.whenTrue, source, depth + 1), payloadOf(n.whenFalse, source, depth + 1));
  if (ts.isBinaryExpression(n)) {
    const op = n.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return either([[]], payloadOf(n.right, source, depth + 1));
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
      return either(payloadOf(n.left, source, depth + 1), payloadOf(n.right, source, depth + 1));
    }
    return null;
  }
  if (ts.isIdentifier(n)) {
    const d = resolve(n, source);
    if (d?.kind === 'variable' && !d.node.initializer) return null;
    if (d?.kind === 'variable' && d.source !== source) return payloadOf(d.node.initializer, d.source, depth + 1);
    if (d?.kind === 'variable') {
      const held = payloadOf(d.node.initializer, source, depth + 1);
      return laterNames(held?.length > 1 && refusedWhenEmpty(d) ? held.filter((v) => v.length) : held, d, n, source, depth);
    }
    if (d?.kind === 'parameter' && !d.node.dotDotDotToken) return argumentsAt(d, source, depth, (a) => payloadOf(a, source, depth + 1));
    return null;
  }
  if (ts.isPropertyAccessExpression(n)) { // base.context, where base = { context: { p_a } } or a function that returns it
    const object = objectOf(n.expression, source);
    const p = object?.node.properties.find((x) => x.name?.getText(object.source) === n.name.text);
    return p && ts.isPropertyAssignment(p) ? payloadOf(p.initializer, object.source, depth + 1) : null;
  }
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    const d = resolve(n.expression, source);
    const init = d?.kind === 'variable' ? bare(d.node.initializer) : null;
    const fn = d?.kind === 'function' ? d.fn : init && isFn(init) ? init : null;
    if (!fn?.body) return null;
    if (!ts.isBlock(fn.body)) return payloadOf(fn.body, d.source, depth + 1);
    let out = [];
    const visit = (c) => {
      if (isFn(c)) return;
      if (ts.isReturnStatement(c)) out = c.expression && out ? either(out, payloadOf(c.expression, d.source, depth + 1)) : null;
      ts.forEachChild(c, visit);
    };
    ts.forEachChild(fn.body, visit);
    return out?.length ? out : null;
  }
  return null;
}

function argumentsAt(d, source, depth, read) {
  const calls = callersOf(d.fn, source);
  if (!calls) return null;
  let out = [];
  for (const c of calls) {
    if (c.arguments.some(ts.isSpreadElement)) return null;
    out = either(out, read(c.arguments[d.index] ?? d.node.initializer));
    if (!out) return null;
  }
  return out;
}

/** The literal names a `.rpc(name)` argument can hold, or null. */
function namesOf(expr, source, depth = 0) {
  const n = bare(expr);
  if (!n || depth > MAX_DEPTH) return null;
  if (ts.isStringLiteralLike(n)) return [n.text];
  if (ts.isConditionalExpression(n)) {
    const [a, b] = [namesOf(n.whenTrue, source, depth + 1), namesOf(n.whenFalse, source, depth + 1)];
    return a && b ? [...a, ...b] : null;
  }
  if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) { // NAMES.health
    const { table, source: from } = literalTable(n.expression, source);
    const hit = table?.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(from) === n.name.text);
    return hit ? namesOf(hit.initializer, from, depth + 1) : null;
  }
  const table = tableOf(n, source); // NAMES[section]: any of them
  if (table) return table.names.map(([, fn]) => fn);
  if (!ts.isIdentifier(n)) return null;
  const d = resolve(n, source);
  if (d?.kind === 'variable' && d.node.parent.flags & ts.NodeFlags.Const) return namesOf(d.node.initializer, d.source, depth + 1);
  return null;
}

/** `a ? x : b ? y : z` as its tests and values; the last test is null. */
function branches(expr) {
  const n = bare(expr);
  if (!n || !ts.isConditionalExpression(n)) return [{ when: null, value: n }];
  return [{ when: n.condition.getText(), value: n.whenTrue }, ...branches(n.whenFalse)];
}

/** `NAMES[action]` where every value of NAMES is a literal. */
function tableOf(expr, source) {
  const n = bare(expr);
  if (!n || !ts.isElementAccessExpression(n) || !ts.isIdentifier(n.expression) || !ts.isIdentifier(n.argumentExpression)) return null;
  const { table, source: from } = literalTable(n.expression, source);
  const names = (table?.properties ?? []).map((p) => [p.name && (p.name.text ?? p.name.getText(from)), ts.isPropertyAssignment(p) ? namesOf(p.initializer, from)?.[0] : null]);
  if (!names.length || !names.every(([k, v]) => k && v)) return null;
  const key = n.argumentExpression.text;
  const gone = new Set(); // `if (section === 'health') return` came first
  for (let at = n; at; at = at.parent) {
    for (const s of ts.isBlock(at) ? at.statements : []) {
      const m = ts.isIfStatement(s) && s.pos < n.pos && /^\{?\s*(return|throw)\b/.test(s.thenStatement.getText())
        ? new RegExp(`^${key}\\s*===\\s*['"]([^'"]+)['"]$`).exec(s.expression.getText()) : null;
      if (m) gone.add(m[1]);
    }
  }
  return { key, names: names.filter(([k]) => !gone.has(k)) };
}

/** The object literal a constant holds, frozen or not. */
function literalTable(id, source) {
  const d = resolve(id, source);
  const init = d?.kind === 'variable' ? bare(d.node.initializer) : null;
  const table = init && ts.isCallExpression(init) && init.expression.getText(d.source) === 'Object.freeze' ? bare(init.arguments[0]) : init;
  return table && ts.isObjectLiteralExpression(table) ? { table, source: d.source } : {};
}

/**
 * `fn = 'x'; args = { p_a };` in one branch and another pair in the next: each
 * name is read with the payload assigned beside it. Null when any name has none.
 */
function assignedPairs(nameId, payloadId, source) {
  const [name, payload] = [declarationOf(nameId), declarationOf(payloadId)];
  if (name?.kind !== 'variable' || payload?.kind !== 'variable') return null;
  const table = tableOf(name.node.initializer, source);
  if (table) { // fn = NAMES[action]; args = action === 'a' ? { p_a } : { p_b }
    const rest = new Map(table.names);
    const out = [];
    for (const { when, value } of branches(payload.node.initializer)) {
      const key = when === null ? null : new RegExp(`^${table.key}\\s*===\\s*['"]([^'"]+)['"]$`).exec(when)?.[1];
      if (when !== null && !rest.has(key)) return null;
      for (const k of when === null ? [...rest.keys()] : [key]) {
        const others = new RegExp(`\\b${table.key}\\s*===\\s*['"](?!${k}['"])`);
        out.push({ fn: rest.get(k), variants: laterNames(payloadOf(value, source), payload, payloadId, source, 0, others) });
        rest.delete(k);
      }
    }
    return out;
  }
  const writes = (d) => {
    const found = d.node.initializer && !isEmpty(d.node.initializer) ? [{ at: d.node.parent.parent, value: d.node.initializer }] : [];
    each(d.scope, (n) => {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(n.left)
        && n.left.text === d.node.name.text && declarationOf(n.left)?.node === d.node) found.push({ at: n.parent, value: n.right });
    });
    return found;
  };
  const [names, payloads] = [writes(name), writes(payload)];
  const out = [];
  for (const w of names) {
    const literal = namesOf(w.value, source);
    const beside = payloads.filter((p) => p.at.parent === w.at.parent);
    if (!literal || beside.length !== 1) return null;
    for (const fn of literal) out.push({ fn, variants: payloadOf(beside[0].value, source) });
  }
  return out.length ? out : null;
}

/** The source text that builds a client: its call, the keys it names and the functions it goes through. */
function evidence(node, source, depth = 0, seen = new Set()) {
  if (!node || depth > MAX_DEPTH || seen.has(node)) return '';
  seen.add(node);
  let text = node.getText(source);
  each(node, (n) => {
    if (!ts.isIdentifier(n) || n === node.name) return;
    if (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) return;
    if (ts.isPropertyAssignment(n.parent) && n.parent.name === n) return;
    const d = resolve(n, source);
    if (n.text === 'createClient') return; // the shared factory names every key; the arguments say which one this is
    if (d?.kind === 'variable') {
      if (d.node.initializer) text += `\n${evidence(d.node.initializer, d.source, depth + 1, seen)}`;
      each(d.scope, (w) => {
        if (ts.isBinaryExpression(w) && w.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(w.left) && w.left.text === n.text
          && declarationOf(w.left)?.node === d.node) text += `\n${evidence(w.right, d.source, depth + 1, seen)}`;
      });
    }
    else if (d?.kind === 'function') text += `\n${evidence(d.fn, d.source, depth + 1, seen)}`;
  });
  return text;
}

/**
 * Which role a call runs as: 'service_role', 'authenticated', or null when the
 * source does not say. A client that names only the service key is
 * service_role; one that names only the public key is the player.
 */
export function roleOf(receiver, source, depth = 0) {
  const n = bare(receiver);
  if (!n || depth > MAX_DEPTH) return null;
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n);
    if (d?.kind === 'parameter') {
      const calls = callersOf(d.fn, source);
      const roles = new Set((calls ?? []).map((c) => (c.arguments[d.index] ? roleOf(c.arguments[d.index], source, depth + 1) : null)));
      return roles.size === 1 ? [...roles][0] : null;
    }
  }
  const text = evidence(n, source);
  // The service key with the caller's own token in front of it still runs as the caller.
  if (/\bAuthorization\b\s*:(?![^\n]*(service|SERVICE|\$\{key\}))/.test(text)) return 'authenticated';
  const [service, player] = [/SERVICE_ROLE|supabaseAdmin/.test(text), /ANON_KEY|PUBLISHABLE_KEY/.test(text)];
  if (service && !player) return 'service_role';
  if (player && !service) return 'authenticated';
  return null;
}

/** `sent.rpc, sent.args`: the pair was built as an object literal, and is read where it was built. */
const builtElsewhere = (name, payload, source) => Boolean(name && payload
  && ts.isPropertyAccessExpression(name) && name.name.text === 'rpc' && ts.isPropertyAccessExpression(payload)
  && payload.name.text === 'args' && payload.expression.getText(source) === name.expression.getText(source));

/**
 * Several names with several payloads: which goes with which is decided at run
 * time, so each name must fit at least one of them (`anyOf`) rather than all.
 */
const pair = (names, variants) => (names ?? [null]).map((fn) => (names?.length > 1 && variants?.length > 1
  ? { fn, variants, anyOf: true } : { fn, variants }));

/** The function a REST address names: its text, or the expression that supplies it. */
function restUrl(arg) {
  let n = bare(arg);
  if (n && ts.isIdentifier(n)) {
    const d = declarationOf(n);
    n = d?.kind === 'variable' ? bare(d.node.initializer) : null;
  }
  const at = /\/rest\/v1\/rpc\/([A-Za-z_]\w*)?$/;
  if (!n) return null;
  if (ts.isStringLiteralLike(n)) { const m = at.exec(n.text); return m?.[1] ? { text: m[1] } : null; }
  if (!ts.isTemplateExpression(n)) return null;
  const spans = n.templateSpans;
  const last = at.exec(spans.at(-1).literal.text);
  if (last?.[1]) return { text: last[1] };
  const before = spans.length > 1 ? spans.at(-2).literal.text : n.head.text;
  return spans.at(-1).literal.text === '' && at.test(before) ? { expression: spans.at(-1).expression } : null;
}

/** fetch(`${url}/rest/v1/rpc/fn_x`, { body: JSON.stringify({ p_a }) }): the same door without the client library. */
function restCall(n, source) {
  const url = restUrl(n.arguments[0]);
  if (!url) return null;
  const options = n.arguments[1] ? objectOf(n.arguments[1], source)?.node : null;
  const prop = options?.properties.find((p) => p.name?.getText(source) === 'body');
  let body = prop && ts.isPropertyAssignment(prop) ? bare(prop.initializer) : null;
  if (body && ts.isIdentifier(body)) body = bare(declarationOf(body)?.node?.initializer);
  const sent = body && ts.isCallExpression(body) && body.expression.getText(source) === 'JSON.stringify' ? body.arguments[0] : null;
  return { url, sent };
}

const lineOf = (n, source) => source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;

/** The parameter an argument is, directly or as `const x = param || {}`. */
function parameterOf(expr) {
  const n = bare(expr);
  if (!n || !ts.isIdentifier(n)) return null;
  const d = declarationOf(n);
  if (d?.kind === 'parameter') return d;
  const init = d?.kind === 'variable' ? bare(d.node.initializer) : null;
  const left = init && ts.isBinaryExpression(init) && payloadOf(init.right, init.getSourceFile())?.every((v) => !v.length) ? bare(init.left) : null;
  return left && ts.isIdentifier(left) && declarationOf(left)?.kind === 'parameter' ? declarationOf(left) : null;
}

/** An exported `helper(client, name, args) => client.rpc(name, args)`, so its callers can be read instead. */
export function rpcWrappers(source) {
  const out = new Map();
  each(source, (n) => {
    if (!ts.isCallExpression(n) || n.arguments.length < 1) return;
    const rest = restCall(n, source);
    if (!rest && n.expression.name?.text !== 'rpc') return;
    const [nameArg, payloadArg] = rest ? [rest.url.expression, rest.sent] : n.arguments;
    const [name, payload] = [nameArg, payloadArg].map(parameterOf);
    const { fn } = name ?? payload ?? {};
    if (!fn || !exported(fn) || !nameOf(fn) || (payloadArg && payload?.fn !== fn)) return;
    const fixed = name ? null : rest ? (rest.url.text ? [rest.url.text] : null) : namesOf(nameArg, source);
    if (!name && !fixed) return;
    out.set(nameOf(fn).text, { name: name?.index ?? null, fixed, payload: payload?.index ?? null });
  });
  return out;
}

/**
 * Every `.rpc()` call in one file. `fn: null` means its name is not a literal
 * anywhere this can follow; `variants: null` means its payload is not.
 * @returns {Array<{line:number, fn:string|null, variants:string[][]|null, anyOf?:boolean, role:string|null, exempt:string|null}>}
 */
export function rpcContractCalls(source) {
  const rows = source.text.split('\n');
  const out = [];
  const add = (n, call) => {
    const line = lineOf(n, source);
    // The mark Club Arena's audit already honours, on the call or the line above.
    const exempt = /second-writer-exempt:\s*([^\n*]+)/.exec(rows.slice(Math.max(0, line - 2), line).join('\n'))?.[1].trim() ?? null;
    out.push({ line, exempt, ...call });
  };
  const throughHelper = (c, nameIndex, payloadIndex, role, fixed = null, sent = undefined) => {
    if (builtElsewhere(c.arguments[nameIndex], c.arguments[payloadIndex], source)) return;
    const spread = c.arguments.some(ts.isSpreadElement);
    const variants = spread ? null : sent !== undefined ? sent : payloadIndex === null ? [[]] : payloadOf(c.arguments[payloadIndex], source);
    const names = fixed ?? (!spread && c.arguments[nameIndex] ? namesOf(c.arguments[nameIndex], source) : null);
    for (const p of pair(names, variants)) add(c, { ...p, role });
  };
  const rest = (n) => {
    const call = restCall(n, source);
    if (!call) return false;
    const { url, sent } = call;
    const [name, payload] = [parameterOf(url.expression), parameterOf(sent)];
    if (name && own.has(nameOf(name.fn)?.text)) return true; // read at each caller
    const calls = name ? callersOf(name.fn, source) : null;
    if (calls) {
      const variants = payload?.fn === name.fn ? undefined : payloadOf(sent, source);
      for (const c of calls) throughHelper(c, name.index, payload?.index ?? null, null, null, variants);
      return true;
    }
    for (const p of pair(url.text ? [url.text] : namesOf(url.expression, source), sent ? payloadOf(sent, source) : null)) add(n, { ...p, role: null });
    return true;
  };
  const own = rpcWrappers(source);
  each(source, (n) => {
    // { rpc: 'fn_x', args: { p_a } }: a request built in one place and sent in another.
    if (ts.isObjectLiteralExpression(n)) {
      const prop = (name) => n.properties.find((p) => p.name && p.name.getText(source) === name);
      const [rpc, args] = [prop('rpc'), prop('args')];
      const fns = rpc && args && ts.isPropertyAssignment(rpc) ? namesOf(rpc.initializer, source) : null;
      for (const fn of fns ?? []) {
        add(n, { fn, role: null, variants: ts.isPropertyAssignment(args) ? payloadOf(args.initializer, source) : payloadOf(args.name, source) });
      }
      return;
    }
    if (!ts.isCallExpression(n)) return;
    if (ts.isIdentifier(n.expression)) {
      if (rest(n)) return;
      const d = declarationOf(n.expression);
      const wrapper = d?.kind === 'import' ? wrappersIn(moduleFile(d.from, source)).get(d.name)
        : own.has(n.expression.text) && ['function', 'variable'].includes(d?.kind) ? own.get(n.expression.text) : null;
      if (wrapper) throughHelper(n, wrapper.name, wrapper.payload, null, wrapper.fixed);
      return;
    }
    if (rest(n)) return;
    if (!ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== 'rpc' || !n.arguments.length) return;
    const [nameArg, payload] = [bare(n.arguments[0]), bare(n.arguments[1])];
    const site = n.expression.name;
    const role = roleOf(n.expression.expression, source);

    // Sent for whoever built the request: read there, by the object rule above.
    if (builtElsewhere(nameArg, payload, source)) return;

    const d = ts.isIdentifier(nameArg) ? declarationOf(nameArg) : null;
    const through = parameterOf(nameArg) ?? parameterOf(n.arguments[1]);
    if (through && own.has(nameOf(through.fn)?.text)) return; // read at each caller
    if (d?.kind === 'parameter') {
      const p = payload && ts.isIdentifier(payload) ? declarationOf(payload) : null;
      const calls = callersOf(d.fn, source);
      if (calls && (!payload || (p?.kind === 'parameter' && p.fn === d.fn))) {
        for (const c of calls) throughHelper(c, d.index, payload ? p.index : null, role);
        return;
      }
    }
    const names = namesOf(nameArg, source);
    const pairs = names?.length !== 1 && ts.isIdentifier(nameArg) && payload && ts.isIdentifier(payload)
      ? assignedPairs(nameArg, payload, source) : null;
    for (const p of pairs ?? pair(names, payloadOf(payload, source))) add(site, { ...p, role });
  });
  return out;
}

const wrappers = new Map();
function wrappersIn(file) {
  if (!file) return new Map();
  if (!wrappers.has(file)) wrappers.set(file, /[./]rpc\b/.test(fs.readFileSync(file, 'utf8')) ? rpcWrappers(load(file)) : new Map());
  return wrappers.get(file);
}
