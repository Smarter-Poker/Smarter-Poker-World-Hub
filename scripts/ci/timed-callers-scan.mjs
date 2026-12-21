#!/usr/bin/env node
// TIMED-CALLERS-USE-A-BUDGETED-ROUTE-1
//
// Finds page code that calls an /api/ route on a timer, per keystroke or once
// per item, and reports the ones whose route still uses a generic cap
// (LIMITS.write 30, LIMITS.read 120, ...) or a bare literal instead of a named
// budget that the page and the route both read.
//
// Why: docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md. Every "Too many
// requests" row there has one cause: the page's pace lived in a component, the
// cap lived in the route, and nothing compared them. This reads both sides.
//
// It is a static reader. It never runs page code and never calls a route.
// What it cannot see is listed in BLIND_SPOTS and printed with every report.
//
// Used by __tests__/timed-callers-use-a-budgeted-route.law.test.mjs.
// By hand: node scripts/ci/timed-callers-scan.mjs [--json]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const BLIND_SPOTS = Object.freeze([
    'a path built at run time (a variable, a helper such as apiUrl(), or a base joined to a path): only text that starts with /api/ is read',
    'a timer, loop or handler in one file that calls a function imported from another file: calls are followed inside one file only, three levels deep',
    'an input whose handler only sets state, with the request made by an effect that depends on that state (no debounce in between)',
    'requests caused by a realtime push, a scroll or an IntersectionObserver',
    'a loop whose item count is fixed and small: it is reported like any other loop and is settled in the allowlist',
    'a retry loop (`for (let attempt = 0; ...)`): it repeats one request and is left to the retry rule (wait for the time the server names)',
    'a route that applies its limiter only to some methods is not reported for the other methods (GET on a route that limits writes only has no cap to exceed)',
    'a route whose limiter is applied by a wrapper or middleware more than one import away from the route file',
    'callers outside this repository (Club Arena, Commander and the native shells call these routes too)',
    'requests sent through the Supabase client rather than an /api/ route',
]);

const SOURCE_EXTENSIONS = ['.js', '.jsx', '.mjs', '.ts', '.tsx'];
const POLL_OPTION_NAMES = new Set(['refreshInterval', 'pollInterval', 'refetchInterval', 'pollingInterval']);
const POLL_HOOK_NAME = /^use(Interval|Polling|Poll|Poller)\w*$/;
const DEBOUNCE_NAME = /debounce|throttle/i;
const ITERATION_METHODS = new Set(['forEach', 'map', 'flatMap']);
// onKeyDown and onKeyUp are left out: in this codebase they are Enter-to-submit handlers.
const KEYSTROKE_ATTRIBUTES = new Set(['onChange', 'onInput']);
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'file', 'range', 'date', 'color', 'time', 'datetime-local', 'month', 'week', 'button', 'submit']);
const NAVIGATION_ATTRIBUTES = new Set(['href', 'src', 'action', 'poster', 'srcSet', 'as']);
const NAVIGATION_CALLEES = /(^|\.)(push|replace|prefetch|open|assign|EventSource|WebSocket|URL)$/;
const WRAPPING_HOOKS = new Set(['useCallback', 'useMemo', 'useRef', 'useEvent', 'useEffectEvent']);
const MAX_CALL_DEPTH = 3;

function scriptKind(file) {
    if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
    if (file.endsWith('.ts')) return ts.ScriptKind.TS;
    return ts.ScriptKind.JSX;
}

function parse(file, text) {
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
}

function lineOf(sf, node) {
    return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function isFunctionNode(node) {
    return ts.isArrowFunction(node) || ts.isFunctionExpression(node)
        || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node);
}

function calleeText(call) {
    const e = call.expression;
    if (ts.isIdentifier(e)) return e.text;
    if (ts.isPropertyAccessExpression(e)) {
        const left = ts.isIdentifier(e.expression) ? e.expression.text
            : ts.isPropertyAccessExpression(e.expression) ? e.expression.name.text
                : e.expression.kind === ts.SyntaxKind.ThisKeyword ? 'this' : '';
        return `${left}.${e.name.text}`;
    }
    return '';
}

function calleeName(call) {
    const text = calleeText(call);
    return text.includes('.') ? text.slice(text.lastIndexOf('.') + 1) : text;
}

// ── what an /api/ string says ──────────────────────────────────────────────

// Returns the path as segments; a segment that is entirely an inserted value
// is '*'. A value inserted at the end of a segment that already has text is a
// query string (`/api/feed${qs}`), so the text before it is the segment.
export function apiPathSegments(node) {
    let raw = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        raw = node.text;
    } else if (ts.isTemplateExpression(node)) {
        raw = node.head.text + node.templateSpans.map((span) => `\u0000${span.literal.text}`).join('');
    }
    if (raw === null || !raw.startsWith('/api/')) return null;
    const beforeQuery = raw.split('?')[0].split('#')[0];
    const segments = beforeQuery.split('/').filter((s) => s !== '').map((segment) => {
        if (segment === '\u0000') return '*';
        if (!segment.includes('\u0000')) return segment;
        const head = segment.split('\u0000')[0];
        return head === '' ? '*' : head;
    });
    return segments.length > 1 ? segments : null;
}

// The HTTP method of the call an /api/ string sits in: the `method` of the
// options object beside it, GET when there is none, null when it cannot be read
// (the path is kept in a variable, or the method is not a plain string).
export function requestMethod(node) {
    let current = node;
    let parent = node.parent;
    while (parent && (ts.isParenthesizedExpression(parent) || ts.isTemplateSpan(parent) || ts.isTemplateExpression(parent)
        || (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken)
        || ts.isConditionalExpression(parent))) {
        current = parent;
        parent = parent.parent;
    }
    if (parent && ts.isVariableDeclaration(parent) && parent.initializer === current && ts.isIdentifier(parent.name)) {
        return { heldIn: parent.name.text };
    }
    if (!parent || !ts.isCallExpression(parent) || parent.arguments[0] !== current) return null;
    return methodOfCall(parent);
}

function methodOfCall(parent) {
    const options = parent.arguments.slice(1).find((arg) => ts.isObjectLiteralExpression(arg));
    if (!options) return parent.arguments.length > 1 && !/fetch|swr/i.test(calleeText(parent)) ? null : (parent.arguments.length > 1 ? null : 'GET');
    const method = options.properties.find((p) => p.name && p.name.getText() === 'method');
    if (!method) return options.properties.some((p) => ts.isSpreadAssignment(p)) ? null : 'GET';
    if (ts.isPropertyAssignment(method) && ts.isStringLiteral(method.initializer)) return method.initializer.text.toUpperCase();
    return null;
}

function isNavigationUse(node) {
    let current = node;
    let parent = node.parent;
    while (parent && (ts.isParenthesizedExpression(parent) || ts.isBinaryExpression(parent)
        || ts.isConditionalExpression(parent) || ts.isTemplateSpan(parent) || ts.isTemplateExpression(parent))) {
        if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) break;
        current = parent;
        parent = parent.parent;
    }
    if (!parent) return false;
    if (ts.isJsxExpression(parent) && parent.parent && ts.isJsxAttribute(parent.parent)) {
        return NAVIGATION_ATTRIBUTES.has(parent.parent.name.getText());
    }
    if (ts.isJsxAttribute(parent)) return NAVIGATION_ATTRIBUTES.has(parent.name.getText());
    if (ts.isBinaryExpression(parent) && parent.right === current && ts.isPropertyAccessExpression(parent.left)) {
        return NAVIGATION_ATTRIBUTES.has(parent.left.name.text);
    }
    if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.arguments?.includes(current)) {
        const text = ts.isNewExpression(parent) ? parent.expression.getText() : calleeText(parent);
        return NAVIGATION_CALLEES.test(text);
    }
    if (ts.isPropertyAssignment(parent)) return NAVIGATION_ATTRIBUTES.has(parent.name.getText());
    return false;
}

// ── one client file ────────────────────────────────────────────────────────

function unwrapFunction(expr) {
    let e = expr;
    for (let i = 0; e && i < 4; i += 1) {
        if (ts.isParenthesizedExpression(e) || ts.isAsExpression?.(e)) { e = e.expression; continue; }
        if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return e;
        if (ts.isCallExpression(e) && e.arguments.length
            && (WRAPPING_HOOKS.has(calleeName(e)) || DEBOUNCE_NAME.test(calleeName(e)))) {
            e = e.arguments[0];
            continue;
        }
        return null;
    }
    return null;
}

function collectFile(sf) {
    const functions = new Map(); // name -> [function node]
    const variables = new Map(); // name -> [initializer]
    const debounced = new Set(); // names holding a debounced value
    const apiStrings = [];
    const calls = [];
    const jsxAttributes = [];
    const loops = [];
    const named = (name, fn) => {
        if (!name || !fn) return;
        if (!functions.has(name)) functions.set(name, []);
        functions.get(name).push(fn);
        fn.__name = fn.__name || name;
    };
    const visit = (node) => {
        if (ts.isFunctionDeclaration(node) && node.name) named(node.name.text, node);
        else if (ts.isMethodDeclaration(node) && node.name) named(node.name.getText(sf), node);
        else if (ts.isVariableDeclaration(node) && node.initializer) {
            if (ts.isIdentifier(node.name)) {
                named(node.name.text, unwrapFunction(node.initializer));
                if (!variables.has(node.name.text)) variables.set(node.name.text, []);
                variables.get(node.name.text).push(node.initializer);
                if (ts.isCallExpression(node.initializer) && /debounce/i.test(calleeName(node.initializer))
                    && !unwrapFunction(node.initializer)) debounced.add(node.name.text);
                if (/debounced/i.test(node.name.text) && !unwrapFunction(node.initializer)) debounced.add(node.name.text);
            } else if (ts.isArrayBindingPattern(node.name) && ts.isCallExpression(node.initializer)
                && /debounce/i.test(calleeName(node.initializer))) {
                const first = node.name.elements[0];
                if (first && ts.isBindingElement(first) && ts.isIdentifier(first.name)) debounced.add(first.name.text);
            }
        } else if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
            named(node.name.text, unwrapFunction(node.initializer));
        } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
            && ts.isPropertyAccessExpression(node.left)) {
            named(node.left.name.text, unwrapFunction(node.right));
        }
        if (ts.isCallExpression(node)) calls.push(node);
        if (ts.isJsxAttribute(node)) jsxAttributes.push(node);
        if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)
            || ts.isWhileStatement(node) || ts.isDoStatement(node)) loops.push(node);
        if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node))
            && !ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) {
            const segments = apiPathSegments(node);
            if (segments && !isNavigationUse(node)) apiStrings.push({ node, segments, method: requestMethod(node) });
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    // A path kept in a variable: read the method from the calls that send that variable.
    for (const api of apiStrings) {
        if (!api.method || typeof api.method === 'string') continue;
        const methods = new Set(calls.filter((call) => call.arguments[0] && ts.isIdentifier(call.arguments[0])
            && call.arguments[0].text === api.method.heldIn).map((call) => methodOfCall(call)));
        api.method = methods.size === 1 ? [...methods][0] : null;
    }
    return { functions, variables, debounced, apiStrings, calls, jsxAttributes, loops };
}

// A function met while walking down a region is walked into only when the
// region itself causes it to run: it is an argument of a call (a callback, a
// promise step) or it is called on the spot. A handler handed to JSX or to
// addEventListener runs on a click, not once per tick or per item.
function runsWithItsParent(fn) {
    let parent = fn.parent;
    while (parent && ts.isParenthesizedExpression(parent)) parent = parent.parent;
    if (!parent) return false;
    if (ts.isCallExpression(parent)) {
        if (parent.expression === fn || (ts.isParenthesizedExpression(parent.expression) && unwrapFunction(parent.expression) === fn)) return true; // called on the spot
        const name = calleeName(parent);
        if (name === 'addEventListener' || name === 'on' || name === 'subscribe') return false;
        if (WRAPPING_HOOKS.has(name) || name === 'useEffect' || name === 'useLayoutEffect') return false;
        return parent.arguments.includes(fn);
    }
    if (ts.isNewExpression(parent)) return parent.expression.getText() === 'Promise';
    return false;
}

function walkRegion(root, onNode) {
    const visit = (node) => {
        if (node !== root && isFunctionNode(node) && !runsWithItsParent(node)) return;
        onNode(node);
        ts.forEachChild(node, visit);
    };
    visit(root);
}

const argText = (arg) => (arg ? arg.getText().replace(/\s+/g, ' ').slice(0, 60) : 'no delay');

function containsJsx(node) {
    let found = false;
    const visit = (n) => {
        if (found) return;
        if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) { found = true; return; }
        ts.forEachChild(n, visit);
    };
    visit(node);
    return found;
}

function effectDeps(call) {
    const deps = call.arguments[1];
    return deps && ts.isArrayLiteralExpression(deps) ? deps.elements : null;
}

function enclosingFunction(node) {
    let p = node.parent;
    while (p && !isFunctionNode(p)) p = p.parent;
    return p || null;
}

// The variable or ref a setTimeout result is stored in: `t = setTimeout(...)`,
// `ref.current = setTimeout(...)`, `const t = setTimeout(...)`.
function timerHolder(call) {
    const parent = call.parent;
    if (parent && ts.isBinaryExpression(parent) && parent.right === call && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        return parent.left.getText().replace(/\?\./g, '.');
    }
    if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
    return null;
}

function contains(outer, inner) {
    return inner.pos >= outer.pos && inner.end <= outer.end;
}

function findRegions(sf, info) {
    const regions = []; // { node, reason }
    const add = (node, reason) => { if (node) regions.push({ node, reason }); };
    const resolve = (expr) => {
        if (!expr) return [];
        const fn = unwrapFunction(expr);
        if (fn) return [fn];
        if (ts.isIdentifier(expr)) return info.functions.get(expr.text) || [];
        if (ts.isPropertyAccessExpression(expr)) return info.functions.get(expr.name.text) || [];
        return [];
    };

    for (const call of info.calls) {
        const name = calleeName(call);
        const line = lineOf(sf, call);

        if (name === 'setInterval') {
            for (const fn of resolve(call.arguments[0])) add(fn, `setInterval every ${argText(call.arguments[1])} at line ${line}`);
        } else if (POLL_HOOK_NAME.test(name)) {
            for (const arg of call.arguments) for (const fn of resolve(arg)) add(fn, `${name} at line ${line}`);
        } else if (name === 'setTimeout') {
            // (a) a function that sets a timeout to run itself again
            const first = call.arguments[0];
            let host = enclosingFunction(call);
            while (host) {
                const hostName = host.__name;
                if (hostName && first) {
                    let reschedules = ts.isIdentifier(first) && first.text === hostName;
                    const callback = unwrapFunction(first);
                    if (!reschedules && callback) {
                        walkRegion(callback, (n) => {
                            if (ts.isCallExpression(n) && calleeName(n) === hostName) reschedules = true;
                        });
                    }
                    if (reschedules) { add(host, `setTimeout of ${argText(call.arguments[1])} that runs ${hostName} again, line ${line}`); break; }
                }
                host = enclosingFunction(host);
            }
            // (b) a debounce: the same timer is cleared and then set again in one
            // function, or an effect that reruns on a value sets a timer and
            // clears it in its cleanup.
            const owner = enclosingFunction(call);
            if (owner) {
                const holder = timerHolder(call);
                let clearsSameTimer = false;
                let clearsAny = false;
                const scan = (n) => {
                    if (ts.isCallExpression(n) && calleeName(n) === 'clearTimeout') {
                        clearsAny = true;
                        const cleared = n.arguments[0] ? n.arguments[0].getText(sf).replace(/\?\./g, '.') : '';
                        if (holder && cleared === holder && n.pos < call.pos && enclosingFunction(n) === owner) clearsSameTimer = true;
                    }
                    ts.forEachChild(n, scan);
                };
                scan(owner);
                let rerunEffect = false;
                if (owner.parent && ts.isCallExpression(owner.parent) && /^use(Layout)?Effect$/.test(calleeName(owner.parent))) {
                    const deps = effectDeps(owner.parent);
                    rerunEffect = Boolean(clearsAny && deps && deps.length > 0);
                }
                if (clearsSameTimer || rerunEffect) {
                    for (const fn of resolve(first)) add(fn, `debounce of ${argText(call.arguments[1])} (clearTimeout + setTimeout) at line ${line}`);
                }
            }
        } else if (name === 'pacedTimeout') {
            for (const fn of resolve(call.arguments[1])) add(fn, `paced timer (${argText(call.arguments[0])}) at line ${line}`);
        } else if (DEBOUNCE_NAME.test(name) && !/^use(Layout)?Effect$/.test(name)) {
            for (const arg of call.arguments) for (const fn of resolve(arg)) add(fn, `${name} at line ${line}`);
        } else if (/^use(Layout)?Effect$/.test(name)) {
            const deps = effectDeps(call) || [];
            const debouncedDep = deps.find((d) => ts.isIdentifier(d) && info.debounced.has(d.text));
            if (debouncedDep) {
                for (const fn of resolve(call.arguments[0])) add(fn, `effect on debounced value ${debouncedDep.text}, line ${line}`);
            }
        }

        if (ts.isPropertyAccessExpression(call.expression) && ITERATION_METHODS.has(call.expression.name.text)
            && !ts.isArrayLiteralExpression(call.expression.expression)) {
            // a .map that returns JSX draws a list; it does not send requests
            for (const fn of resolve(call.arguments[0])) if (!containsJsx(fn)) add(fn, `one request per item (.${call.expression.name.text}) at line ${line}`);
        }

        const options = call.arguments.find((arg) => ts.isObjectLiteralExpression(arg)
            && arg.properties.some((p) => p.name && POLL_OPTION_NAMES.has(p.name.getText(sf))));
        if (options) {
            const every = argText(options.properties.find((p) => p.name && POLL_OPTION_NAMES.has(p.name.getText(sf)))?.initializer);
            add(call, `${name || 'call'} refreshing every ${every} at line ${line}`);
            for (const arg of call.arguments) {
                if (ts.isIdentifier(arg)) for (const init of info.variables.get(arg.text) || []) add(init, `${name} refreshing every ${every} at line ${line} (key ${arg.text})`);
            }
        }
    }

    for (const loop of info.loops) {
        // `for (let attempt = 0; ...)` is a bounded retry of one request, not one request per item
        const counter = ts.isForStatement(loop) && loop.initializer ? loop.initializer.getText(sf) : '';
        if (/\b(attempt|retry|retries|tries|tryCount)\w*\s*=/.test(counter)) continue;
        add(loop.statement, `one request per item (loop) at line ${lineOf(sf, loop)}`);
    }

    for (const attribute of info.jsxAttributes) {
        const attributeName = attribute.name.getText(sf);
        if (!KEYSTROKE_ATTRIBUTES.has(attributeName)) continue;
        const element = attribute.parent?.parent;
        const tag = element?.tagName?.getText(sf);
        if (tag !== 'input' && tag !== 'textarea') continue;
        const typeAttribute = element.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === 'type');
        const typeValue = typeAttribute?.initializer && ts.isStringLiteral(typeAttribute.initializer) ? typeAttribute.initializer.text : null;
        if (typeValue && NON_TEXT_INPUT_TYPES.has(typeValue)) continue;
        const expr = attribute.initializer && ts.isJsxExpression(attribute.initializer) ? attribute.initializer.expression : null;
        for (const fn of resolve(expr)) add(fn, `per keystroke (${attributeName}) at line ${lineOf(sf, attribute)}`);
    }
    return regions;
}

export function scanClientSource(file, text) {
    if (!text.includes('/api/')) return [];
    const sf = parse(file, text);
    const info = collectFile(sf);
    if (!info.apiStrings.length) return [];
    const hits = new Map();
    const seenRegions = new Set();
    const queue = findRegions(sf, info).map((region) => ({ ...region, depth: 0 }));
    while (queue.length) {
        const region = queue.shift();
        const key = `${region.node.pos}:${region.node.end}`;
        if (seenRegions.has(key)) continue;
        seenRegions.add(key);
        walkRegion(region.node, (node) => {
            if (ts.isCallExpression(node) && region.depth < MAX_CALL_DEPTH) {
                const e = node.expression;
                const name = ts.isIdentifier(e) ? e.text
                    : ts.isPropertyAccessExpression(e) && e.name.text === 'current' && ts.isIdentifier(e.expression) ? e.expression.text
                        : null;
                for (const fn of (name && info.functions.get(name)) || []) {
                    if (contains(fn, region.node)) continue; // a function calling itself
                    queue.push({ node: fn, reason: region.reason.includes(' via ') ? region.reason : `${region.reason} via ${name}()`, depth: region.depth + 1 });
                }
            }
        });
        for (const api of info.apiStrings) {
            if (!contains(region.node, api.node)) continue;
            // reached without crossing a function that the region does not run
            let reached = true;
            let p = api.node.parent;
            while (p && p !== region.node) {
                if (isFunctionNode(p) && !runsWithItsParent(p)) { reached = false; break; }
                p = p.parent;
            }
            if (!reached) continue;
            const line = lineOf(sf, api.node);
            const hitKey = `${line}:${api.segments.join('/')}`;
            if (!hits.has(hitKey)) hits.set(hitKey, { file, line, segments: api.segments, method: api.method, reason: region.reason });
        }
    }
    return [...hits.values()].sort((a, b) => a.line - b.line);
}

// ── the route side ─────────────────────────────────────────────────────────

// routeFiles: repository paths under pages/api. Static names win over [id],
// which wins over [...rest].
export function resolveRoute(segments, routeFiles) {
    const wanted = segments.slice(1); // drop 'api'
    let best = null;
    for (const file of routeFiles) {
        const relative = file.replace(/^pages\/api\//, '').replace(/\.(js|jsx|mjs|ts|tsx)$/, '');
        let parts = relative.split('/');
        if (parts[parts.length - 1] === 'index') parts = parts.slice(0, -1);
        let score = 0;
        let ok = true;
        let i = 0;
        for (; i < parts.length; i += 1) {
            const part = parts[i];
            if (part.startsWith('[...') || part.startsWith('[[...')) { score += 1; i = wanted.length; break; }
            if (i >= wanted.length) { ok = false; break; }
            if (part.startsWith('[')) { score += 10; continue; }
            if (wanted[i] === '*') { ok = false; break; }
            if (part !== wanted[i]) { ok = false; break; }
            score += 100;
        }
        if (!ok || i < wanted.length) continue;
        if (!best || score > best.score) best = { file, score };
    }
    return best ? best.file : null;
}

const isBudgetModule = (specifier, budgetModules) => /budget/i.test(specifier)
    || budgetModules.some((m) => specifier.replace(/\.(mjs|js|ts)$/, '').endsWith(m.replace(/^src\//, '').replace(/\.(mjs|js|ts)$/, '')));

// How a route names its cap. kind: 'budget' | 'generic' | 'literal' | 'default' | 'named' | 'unknown',
// or 'scope' for the poker-engine limiter, which takes a name and looks the cap up in its own table.
export function classifyRouteSource(file, text, { budgetModules = [] } = {}) {
    const sf = parse(file, text);
    const imports = new Map();
    const locals = new Map();
    const limiterCalls = [];
    const relativeImports = [];
    const visit = (node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            const specifier = node.moduleSpecifier.text;
            if (specifier.startsWith('.')) relativeImports.push(specifier);
            const clause = node.importClause;
            if (clause?.name) imports.set(clause.name.text, specifier);
            if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
                for (const el of clause.namedBindings.elements) imports.set(el.name.text, specifier);
            }
            if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) imports.set(clause.namedBindings.name.text, specifier);
        }
        if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
            && node.moduleSpecifier.text.startsWith('.')) relativeImports.push(node.moduleSpecifier.text);
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) locals.set(node.name.text, node.initializer);
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
            if (node.expression.text === 'applyRateLimit') limiterCalls.push({ node, arg: node.arguments[2] });
            else if (node.expression.text === 'rateLimit') limiterCalls.push({ node, arg: node.arguments[1] });
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);

    const rank = { none: -1, budget: 0, scope: 1, named: 1, unknown: 2, default: 3, literal: 4, generic: 5 };
    const worst = (a, b) => (rank[a.kind] >= rank[b.kind] ? a : b);
    const textOf = (expr) => expr.getText(sf).replace(/\s+/g, ' ').slice(0, 90);
    const result = (kind, expr) => ({ kind, text: expr ? textOf(expr) : '(no cap given: 60 a minute)' });

    // Does a condition on req.method hold for this method? true, false, or null (cannot tell).
    const methodTest = (cond, method) => {
        if (!method) return null;
        if (ts.isParenthesizedExpression(cond)) return methodTest(cond.expression, method);
        if (ts.isPrefixUnaryExpression(cond) && cond.operator === ts.SyntaxKind.ExclamationToken) {
            const inner = methodTest(cond.operand, method);
            return inner === null ? null : !inner;
        }
        const isMethod = (e) => /^(req|request)\.method$/.test(e.getText(sf)) || (ts.isIdentifier(e) && e.text === 'method');
        if (ts.isBinaryExpression(cond)) {
            const op = cond.operatorToken.kind;
            if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken
                || op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) {
                const literal = ts.isStringLiteral(cond.right) && isMethod(cond.left) ? cond.right
                    : ts.isStringLiteral(cond.left) && isMethod(cond.right) ? cond.left : null;
                if (!literal) return null;
                const equal = literal.text.toUpperCase() === method;
                return op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken ? equal : !equal;
            }
            if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.AmpersandAmpersandToken) {
                const l = methodTest(cond.left, method);
                const r = methodTest(cond.right, method);
                if (op === ts.SyntaxKind.BarBarToken) return l === true || r === true ? true : (l === false && r === false ? false : null);
                return l === false || r === false ? false : (l === true && r === true ? true : null);
            }
            return null;
        }
        if (ts.isCallExpression(cond) && ts.isPropertyAccessExpression(cond.expression) && cond.expression.name.text === 'includes'
            && ts.isArrayLiteralExpression(cond.expression.expression) && cond.arguments[0] && isMethod(cond.arguments[0])
            && cond.expression.expression.elements.every((el) => ts.isStringLiteral(el))) {
            return cond.expression.expression.elements.some((el) => el.text.toUpperCase() === method);
        }
        return null;
    };

    const classifyName = (name, seen, method, at) => {
        if (name === 'LIMITS') return result('generic', at);
        if (imports.has(name)) return result(isBudgetModule(imports.get(name), budgetModules) ? 'budget' : 'named', at);
        if (locals.has(name) && !seen.has(name)) return classify(locals.get(name), new Set([...seen, name]), method);
        return result('unknown', at);
    };
    const classify = (expr, seen, method) => {
        if (!expr) return result('default', null);
        if (ts.isParenthesizedExpression(expr)) return classify(expr.expression, seen, method);
        if (ts.isObjectLiteralExpression(expr)) {
            const spreads = expr.properties.filter((p) => ts.isSpreadAssignment(p));
            const hasMax = expr.properties.some((p) => p.name && p.name.getText(sf) === 'max');
            if (spreads.length && !hasMax) return spreads.map((s) => classify(s.expression, seen, method)).reduce(worst);
            return result('literal', expr);
        }
        if (ts.isStringLiteral(expr)) return { ...result('scope', expr), scopeName: expr.text };
        if (ts.isIdentifier(expr)) return classifyName(expr.text, seen, method, expr);
        if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
            let root = expr;
            while (ts.isPropertyAccessExpression(root) || ts.isElementAccessExpression(root)) root = root.expression;
            return ts.isIdentifier(root) ? classifyName(root.text, seen, method, expr) : result('unknown', expr);
        }
        if (ts.isConditionalExpression(expr)) {
            const holds = methodTest(expr.condition, method);
            if (holds === true) return classify(expr.whenTrue, seen, method);
            if (holds === false) return classify(expr.whenFalse, seen, method);
            return { ...worst(classify(expr.whenTrue, seen, method), classify(expr.whenFalse, seen, method)), text: textOf(expr) };
        }
        if (ts.isBinaryExpression(expr)) {
            // `LIMITS.read || { max: 120 }`: the left side is what runs
            const op = expr.operatorToken.kind;
            if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return classify(expr.left, seen, method);
            return worst(classify(expr.left, seen, method), classify(expr.right, seen, method));
        }
        if (ts.isCallExpression(expr)) {
            let root = expr.expression;
            while (ts.isPropertyAccessExpression(root)) root = root.expression;
            return ts.isIdentifier(root) ? classifyName(root.text, seen, method, expr) : result('unknown', expr);
        }
        return result('unknown', expr);
    };

    // Is this limiter call reached for the method? It is skipped when an
    // enclosing `if` on req.method is false for it.
    const reachedFor = (node, method) => {
        if (!method) return true;
        let child = node;
        let parent = node.parent;
        while (parent) {
            if (ts.isIfStatement(parent) && parent.expression !== child) {
                const holds = methodTest(parent.expression, method);
                if (holds !== null) {
                    if (child === parent.thenStatement && holds === false) return false;
                    if (child === parent.elseStatement && holds === true) return false;
                }
            }
            if (ts.isCaseClause(parent) && ts.isStringLiteral(parent.expression) && parent.parent?.parent
                && ts.isSwitchStatement(parent.parent.parent) && /method$/.test(parent.parent.parent.expression.getText(sf))
                && parent.expression.text.toUpperCase() !== method) return false;
            child = parent;
            parent = parent.parent;
        }
        return true;
    };

    const capsFor = (method) => limiterCalls.filter(({ node }) => reachedFor(node, method)).map(({ node, arg }) => ({
        line: lineOf(sf, node),
        ...classify(arg, new Set(), method),
    }));
    return { capsFor, hasLimiter: limiterCalls.length > 0, relativeImports };
}

// ── the repository ─────────────────────────────────────────────────────────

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

function resolveRelative(root, fromFile, specifier) {
    const base = path.posix.join(path.posix.dirname(fromFile), specifier);
    const candidates = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext), ...SOURCE_EXTENSIONS.map((ext) => `${base}/index${ext}`)];
    return candidates.find((c) => { try { return fs.statSync(path.join(root, c)).isFile(); } catch { return false; } }) || null;
}

export function scanRepository(root, { budgetModules = [] } = {}) {
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
    const routeFiles = listFiles(root, 'pages/api');
    const clientFiles = [...listFiles(root, 'src'), ...listFiles(root, 'pages').filter((f) => !f.startsWith('pages/api/'))];
    // src/lib/poker-engine/RateLimiter.js takes a scope name. A name typed into
    // its table with a number is a literal cap; a name that comes from the
    // spread-in table budget is budgeted; a name in neither gets its default.
    let scopeTable = '';
    try { scopeTable = read('src/lib/poker-engine/RateLimiter.js'); } catch { /* not in this tree */ }
    const settleScope = (cap) => {
        if (cap.kind !== 'scope') return cap;
        const typed = scopeTable.match(new RegExp(`'${cap.scopeName.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}'\\s*:\\s*(\\d+)`));
        if (typed) return { ...cap, kind: 'literal', text: `'${cap.scopeName}': ${typed[1]} in RateLimiter.js` };
        let budgetText = '';
        try { budgetText = read('src/lib/poker-engine/tableRequestBudget.mjs'); } catch { /* not in this tree */ }
        if (budgetText.includes(`'${cap.scopeName}'`)) return { ...cap, kind: 'budget' };
        return { ...cap, kind: 'default', text: `'${cap.scopeName}': not in RateLimiter.js, 60 a minute` };
    };
    const routeCache = new Map();
    const routeCaps = (routeFile, segments, method) => {
        const cacheKey = `${routeFile}|${method}|${routeFile.includes('[...') || routeFile.includes('[[...') ? segments.join('/') : ''}`;
        if (routeCache.has(cacheKey)) return routeCache.get(cacheKey);
        const own = classifyRouteSource(routeFile, read(routeFile), { budgetModules });
        let caps = own.capsFor(method).map((cap) => ({ ...cap, file: routeFile }));
        let limited = own.hasLimiter;
        if (!own.hasLimiter) {
            // A thin route that hands the request to a handler one import away.
            // A catch-all that dispatches by name is read through the import
            // whose file is named like the path (sandbox/[...path] -> _routes/<name>).
            const targets = own.relativeImports.map((specifier) => resolveRelative(root, routeFile, specifier)).filter(Boolean);
            const byName = targets.filter((target) => segments.includes(path.posix.basename(target).replace(/\.[a-z]+$/, '')));
            for (const target of byName.length ? byName : targets) {
                if (/apiRateLimit/.test(target)) continue;
                const text = read(target);
                if (!/\b(applyRateLimit|rateLimit)\(/.test(text)) continue;
                limited = true;
                caps = caps.concat(classifyRouteSource(target, text, { budgetModules }).capsFor(method).map((cap) => ({ ...cap, file: target })));
            }
        }
        const answer = { caps: caps.map(settleScope), limited };
        routeCache.set(cacheKey, answer);
        return answer;
    };

    const violations = [];
    const budgeted = [];
    const unresolved = [];
    const unlimited = [];
    for (const file of clientFiles) {
        let text;
        try { text = read(file); } catch { continue; }
        for (const hit of scanClientSource(file, text)) {
            const apiPath = `/${hit.segments.join('/')}`;
            const routeFile = resolveRoute(hit.segments, routeFiles);
            if (!routeFile) { unresolved.push({ ...hit, apiPath }); continue; }
            let { caps, limited } = routeCaps(routeFile, hit.segments, hit.method);
            // A page on a paced timer whose method could not be read (the call
            // goes through a helper): it is budgeted when the route carries a
            // budget for any method, because the timer is the page half of it.
            if (!hit.method && /^paced timer/.test(hit.reason)) {
                const anyMethod = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].flatMap((m) => routeCaps(routeFile, hit.segments, m).caps);
                if (anyMethod.some((cap) => cap.kind === 'budget')) caps = anyMethod.filter((cap) => cap.kind === 'budget').slice(0, 1);
            }
            if (!caps.length) { unlimited.push({ ...hit, apiPath, routeFile, limiterSkipsThisMethod: limited }); continue; }
            const bad = caps.filter((cap) => cap.kind !== 'budget');
            const record = { clientFile: file, clientLine: hit.line, apiPath, method: hit.method, reason: hit.reason, routeFile, caps: bad.length ? bad : caps };
            (bad.length ? violations : budgeted).push(record);
        }
    }
    return { violations, budgeted, unresolved, unlimited, clientFileCount: clientFiles.length, routeFileCount: routeFiles.length };
}

export const violationKey = (v) => `${v.clientFile} -> ${v.routeFile}`;

export function formatViolation(v) {
    const caps = v.caps.map((cap) => `${cap.file}:${cap.line} (${cap.text})`).join('; ');
    return `${v.clientFile}:${v.clientLine} -> ${caps}   [${v.method || 'method not read'} ${v.apiPath}; ${v.reason}]`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const result = scanRepository(root);
    if (process.argv.includes('--json')) {
        console.log(JSON.stringify(result, null, 1));
    } else {
        console.log(`${result.clientFileCount} page files, ${result.routeFileCount} route files`);
        console.log(`\n${result.violations.length} timed or per-item calls to a route with a generic or literal cap:`);
        for (const v of result.violations) console.log(`  ${formatViolation(v)}`);
        console.log(`\n${result.budgeted.length} timed or per-item calls to a budgeted route`);
        console.log(`${result.unlimited.length} to a route with no limiter this reader can see`);
        console.log(`${result.unresolved.length} to a path with no route file`);
        for (const u of result.unresolved) console.log(`  ${u.file}:${u.line} ${u.apiPath}`);
        console.log('\nNot seen by this reader:');
        for (const spot of BLIND_SPOTS) console.log(`  - ${spot}`);
    }
}
