#!/usr/bin/env node
// LIMITS-STATE-WHO-THEY-ARE-SIZED-FOR-1
//
// Lists every call of the shared request limiter (applyRateLimit, rateLimit,
// applyDurableRateLimit, durableRateLimitAllows from src/lib/apiRateLimit.js)
// in route code, and says for each one where its cap comes from:
//
//   'module'  the cap, or the number it is computed from, is imported from a
//             module other than the limiter: a budget file, a computed
//             ceiling (mostCallsInWindow, pacedCeiling), a shared room size.
//             The number and the reason for it live next to the code that
//             paces the caller, so the cap states its own sizing.
//   'generic' LIMITS.read / LIMITS.write / ... : one size for every route.
//   'literal' a number typed at the call or in a local constant.
//   'default' no cap given (the limiter's 60 a minute, or 30 for durable).
//   'unknown' an expression this reader cannot follow.
//
// Only 'module' states its sizing by itself. Every other call needs an entry
// in docs/rate-limits/limit-sizing.json saying who the number is sized for,
// doing what. __tests__/limits-state-who-they-are-sized-for.law.test.mjs
// holds both sides together.
//
// Root cause it answers: docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md.
// Every refusal row there was a cap typed without saying whose pace it was
// meant to hold. A cap that has to name its caller is a cap someone compared
// with that caller.
//
// Static reader: never runs a route. By hand: node scripts/ci/limit-sizing-scan.mjs [--json]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const LIMITER_FUNCTIONS = Object.freeze({
    applyRateLimit: 2, // (req, res, opts)
    rateLimit: 1, // (req, opts)
    applyDurableRateLimit: 2, // (supabase, res, { key, max, windowSeconds })
    durableRateLimitAllows: 1, // (supabase, { key, max, windowSeconds })
});

const SOURCE_EXTENSIONS = ['.js', '.jsx', '.mjs', '.ts', '.tsx'];
const isLimiterModule = (specifier) => /(^|\/)apiRateLimit(\.m?js)?$/.test(specifier);

function scriptKind(file) {
    if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
    if (file.endsWith('.ts')) return ts.ScriptKind.TS;
    return ts.ScriptKind.JSX;
}

// Every limiter call in one file: [{ fn, line, cap, kind, from }].
// `cap` is the argument as written (whitespace collapsed), the key the sizing
// table matches on, so a moved line does not need a new entry but a changed
// number does.
export function scanLimiterCalls(file, text) {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
    const imports = new Map(); // local name -> { specifier, imported }
    const locals = new Map(); // const name -> initializer
    const calls = [];
    // `const { applyRateLimit, LIMITS } = await import('.../apiRateLimit.js')`
    // and `const mod = await import(...)` (directly or through a variable that
    // holds the import's promise) count as imports of the limiter.
    const isLimiterImportCall = (e) => e && ts.isCallExpression(e) && e.expression.kind === ts.SyntaxKind.ImportKeyword
        && e.arguments[0] && ts.isStringLiteral(e.arguments[0]) && isLimiterModule(e.arguments[0].text.replace(/\.m?js$/, ''));
    const unwrap = (e) => {
        while (e && (ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e)
            || (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && /^(catch|then)$/.test(e.expression.name.text)))) {
            e = ts.isCallExpression(e) ? e.expression.expression : e.expression;
        }
        return e;
    };
    const promiseNames = new Set();
    const findPromises = (node) => {
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)
            && isLimiterImportCall(unwrap(node.right))) promiseNames.add(node.left.text);
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && isLimiterImportCall(unwrap(node.initializer))) promiseNames.add(node.name.text);
        ts.forEachChild(node, findPromises);
    };
    findPromises(sf);
    const fromLimiterImport = (init) => {
        const inner = unwrap(init);
        return isLimiterImportCall(inner) || (inner && ts.isIdentifier(inner) && promiseNames.has(inner.text));
    };
    const visit = (node) => {
        if (ts.isVariableDeclaration(node) && node.initializer && fromLimiterImport(node.initializer)) {
            if (ts.isIdentifier(node.name)) imports.set(node.name.text, { specifier: 'apiRateLimit', imported: '*' });
            if (ts.isObjectBindingPattern(node.name)) {
                for (const el of node.name.elements) {
                    if (ts.isIdentifier(el.name)) imports.set(el.name.text, { specifier: 'apiRateLimit', imported: (el.propertyName || el.name).getText(sf) });
                }
            }
        }
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            const specifier = node.moduleSpecifier.text;
            const clause = node.importClause;
            if (clause?.name) imports.set(clause.name.text, { specifier, imported: 'default' });
            if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
                for (const el of clause.namedBindings.elements) {
                    imports.set(el.name.text, { specifier, imported: (el.propertyName || el.name).text });
                }
            }
            if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
                imports.set(clause.namedBindings.name.text, { specifier, imported: '*' });
            }
        }
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) locals.set(node.name.text, node.initializer);
        if (ts.isCallExpression(node)) {
            let fn = null;
            const e = node.expression;
            if (ts.isIdentifier(e) && imports.get(e.text) && isLimiterModule(imports.get(e.text).specifier)
                && Object.hasOwn(LIMITER_FUNCTIONS, imports.get(e.text).imported)) fn = imports.get(e.text).imported;
            if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && imports.get(e.expression.text)?.imported === '*'
                && isLimiterModule(imports.get(e.expression.text).specifier) && Object.hasOwn(LIMITER_FUNCTIONS, e.name.text)) fn = e.name.text;
            if (fn) calls.push({ node, fn, arg: node.arguments[LIMITER_FUNCTIONS[fn]] });
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);

    const textOf = (expr) => expr.getText(sf).replace(/\s+/g, ' ');
    const rank = { module: 0, generic: 1, literal: 2, default: 3, unknown: 4 };
    // The kind of an expression: 'module' as soon as any name in it comes from
    // a module other than the limiter. Otherwise the least stated part wins.
    const kindOf = (expr, seen = new Set()) => {
        if (!expr) return 'default';
        if (ts.isParenthesizedExpression(expr) || ts.isAsExpression?.(expr) || ts.isNonNullExpression?.(expr)) return kindOf(expr.expression, seen);
        if (ts.isNumericLiteral(expr) || ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)
            || expr.kind === ts.SyntaxKind.TrueKeyword || expr.kind === ts.SyntaxKind.FalseKeyword) return 'literal';
        if (ts.isTemplateExpression(expr)) return 'literal'; // a key such as `promo:${id}` sizes nothing
        if (ts.isPrefixUnaryExpression(expr)) return kindOf(expr.operand, seen);
        if (ts.isIdentifier(expr)) {
            const name = expr.text;
            if (imports.has(name)) {
                const { specifier, imported } = imports.get(name);
                if (isLimiterModule(specifier) || /commander-shared\/lib\/apiRateLimit/.test(specifier)) return imported === 'LIMITS' ? 'generic' : 'unknown';
                return 'module';
            }
            if (locals.has(name) && !seen.has(name)) return kindOf(locals.get(name), new Set([...seen, name]));
            return 'unknown';
        }
        if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
            let root = expr;
            while (ts.isPropertyAccessExpression(root) || ts.isElementAccessExpression(root)) root = root.expression;
            // `mod.LIMITS.read` on a namespace of the limiter is the generic table.
            if (ts.isIdentifier(root) && imports.get(root.text)?.imported === '*' && isLimiterModule(imports.get(root.text).specifier)) {
                const names = [];
                for (let e = expr; ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e); e = e.expression) if (ts.isPropertyAccessExpression(e)) names.unshift(e.name.text);
                return names[0] === 'LIMITS' ? 'generic' : 'unknown';
            }
            return kindOf(root, seen);
        }
        if (ts.isObjectLiteralExpression(expr)) {
            // Only what sets the number matters: max (or maxRequests), and spreads.
            const parts = [];
            let hasMax = false;
            for (const p of expr.properties) {
                if (ts.isSpreadAssignment(p)) parts.push(kindOf(p.expression, seen));
                else if (p.name && /^(max|maxRequests)$/.test(p.name.getText(sf))) {
                    hasMax = true;
                    parts.push(ts.isShorthandPropertyAssignment(p) ? kindOf(p.name, seen) : kindOf(p.initializer, seen));
                }
            }
            if (!hasMax && !parts.length) return 'default';
            if (parts.includes('module')) return 'module';
            return parts.reduce((a, b) => (rank[a] >= rank[b] ? a : b));
        }
        if (ts.isConditionalExpression(expr)) return combine([kindOf(expr.whenTrue, seen), kindOf(expr.whenFalse, seen)], 'all');
        if (ts.isBinaryExpression(expr)) {
            const op = expr.operatorToken.kind;
            // `LIMITS.write || LIMITS.read`: the left side is what runs.
            if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return kindOf(expr.left, seen);
            return combine([kindOf(expr.left, seen), kindOf(expr.right, seen)], 'any');
        }
        if (ts.isCallExpression(expr)) {
            // A ceiling computed by an imported function is computed, wherever its arguments come from.
            let root = expr.expression;
            while (ts.isPropertyAccessExpression(root)) root = root.expression;
            if (ts.isIdentifier(root) && root.text === 'Object' && expr.arguments.length === 1) return kindOf(expr.arguments[0], seen);
            if (ts.isIdentifier(root) && (root.text === 'Math' || root.text === 'Number')) {
                return combine(expr.arguments.map((a) => kindOf(a, seen)), 'any');
            }
            return ts.isIdentifier(root) ? kindOf(root, seen) : 'unknown';
        }
        return 'unknown';
    };
    // 'any': arithmetic, stated when any operand comes from a module.
    // 'all': a choice, stated only when every branch is.
    const combine = (kinds, mode) => {
        if (mode === 'any' && kinds.includes('module')) return 'module';
        if (mode === 'all' && kinds.every((k) => k === 'module')) return 'module';
        const rest = kinds.filter((k) => k !== 'module');
        return rest.reduce((a, b) => (rank[a] >= rank[b] ? a : b), 'module');
    };

    return calls.map(({ node, fn, arg }) => ({
        fn,
        line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
        cap: arg ? textOf(arg) : '(none)',
        kind: kindOf(arg),
    }));
}

function listFiles(root, dir, out = []) {
    let entries;
    try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return out; }
    for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) listFiles(root, rel, out);
        else if (SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext)) && !/\.(test|spec|stories)\./.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(rel);
    }
    return out;
}

// Route code: everything under pages/api, and every file under src/ that calls
// the limiter itself (shared route cores such as src/lib/trivia/pvpApiHandler.js).
export function scanRepository(root) {
    const files = [...listFiles(root, 'pages/api'), ...listFiles(root, 'src')]
        .filter((f) => !/src\/lib\/apiRateLimit\.js$/.test(f));
    const sites = [];
    for (const file of files) {
        const text = fs.readFileSync(path.join(root, file), 'utf8');
        if (!/\b(applyRateLimit|rateLimit|applyDurableRateLimit|durableRateLimitAllows)\b/.test(text)) continue;
        for (const call of scanLimiterCalls(file, text)) sites.push({ file, ...call });
    }
    return sites;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const sites = scanRepository(root);
    if (process.argv.includes('--json')) {
        console.log(JSON.stringify(sites, null, 2));
    } else {
        const byKind = {};
        for (const s of sites) byKind[s.kind] = (byKind[s.kind] || 0) + 1;
        console.log(`${sites.length} limiter calls:`, byKind);
    }
}
