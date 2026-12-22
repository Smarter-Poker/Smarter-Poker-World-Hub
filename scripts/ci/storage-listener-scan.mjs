#!/usr/bin/env node
// STORAGE-LISTENERS-NAME-THEIR-KEYS-1 (2026-12-22)
//
// Finds page code that asks the server again on every `storage` event.
//
// Why: rule 11 of docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md. A
// browser sends `storage` to every OTHER open document of the site each time
// ANY localStorage key changes. A table, a trainer or the messenger saves its
// own state a few times a second, so a listener that asks the server without
// first looking at which key changed asks a few times a second in every other
// tab. On 2026-12-21 one such listener (KingsClubOfferBanner, on every page)
// produced 594 refusals of /api/club-arena/my-pending-chip-offer in one
// morning, from /hub/user/..., /hub/magazine/..., /hub/messenger and
// /hub/social-media: pages that have nothing to do with chips. The rule was
// written down that day; nothing checked it. This does.
//
// A listener passes when its handler looks at the key (`event.key`, a
// destructured `key`, isSignInStorageEvent) before anything else can run, or
// when nothing it can reach in its own file asks the server.
//
// It is a static reader. It never runs code. What it cannot see is listed in
// BLIND_SPOTS. Used by __tests__/storage-listeners-name-their-keys.law.test.mjs.
// By hand: node scripts/ci/storage-listener-scan.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BLIND_SPOTS = Object.freeze([
    'a handler that only sets state, where an effect elsewhere asks the server when that state changes',
    'a request made by a function imported from another file (only names that look like a request are caught)',
    'a handler passed through a variable or built by a factory in another file (reported as unresolved, never passed silently)',
]);

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', '__tests__', '.next', 'vendor']);

const LISTENER = /addEventListener\(\s*(['"])storage\1\s*,\s*/g;
const IDENT = /^[A-Za-z_$][\w$]*/;

// A call that leaves the browser. `Array.from(` is not one: a table name must follow.
const ASKS_THE_SERVER = /\b\w*[Ff]etch\w*\s*\(|\.rpc\s*\(|\.from\s*\(\s*['"`]|\baxios\b|\bmutate\s*\(|\.invoke\s*\(|\bsendBeacon\s*\(|new\s+XMLHttpRequest/;
// The handler looks at which key changed.
const NAMES_ITS_KEYS = /\.key\b|isSignInStorageEvent|\bstorageKey\b/;

/**
 * Files that match and are right as they are. Each entry names why. An entry
 * whose file no longer matches FAILS the law: delete it in the same change.
 */
export const ALLOWLIST = Object.freeze({
});

/** Index just past the bracket that closes the one at `open` (strings, templates and comments skipped). */
export function closeOf(source, open) {
    const pairs = { '(': ')', '{': '}', '[': ']' };
    const stack = [];
    for (let i = open; i < source.length; i += 1) {
        const c = source[i];
        const next = source[i + 1];
        if (c === '/' && next === '/') { const end = source.indexOf('\n', i); i = end < 0 ? source.length : end; continue; }
        if (c === '/' && next === '*') { const end = source.indexOf('*/', i + 2); i = end < 0 ? source.length : end + 1; continue; }
        if (c === '"' || c === "'" || c === '`') {
            for (i += 1; i < source.length && source[i] !== c; i += 1) if (source[i] === '\\') i += 1;
            continue;
        }
        if (pairs[c]) stack.push(pairs[c]);
        else if (c === ')' || c === '}' || c === ']') {
            if (stack.pop() !== c) return -1;
            if (stack.length === 0) return i + 1;
        }
    }
    return -1;
}

/** Where a function value starts at `from`, as { params, body } indexes, or null when what is there is not a function. */
function functionShapeAt(source, from) {
    let at = from;
    const skip = (pattern) => { const m = pattern.exec(source.slice(at, at + 80)); if (m && m.index === 0) at += m[0].length; return Boolean(m && m.index === 0); };
    skip(/\s+/);
    skip(/(?:React\.)?use(?:Callback|Memo)\(\s*/);
    skip(/async\s+/);
    if (skip(/function\b[^(]*/)) {
        const afterParams = source[at] === '(' ? closeOf(source, at) : -1;
        const open = afterParams < 0 ? -1 : source.indexOf('{', afterParams);
        return open < 0 ? null : { params: at, body: open };
    }
    const params = at;
    if (source[at] === '(') {
        at = closeOf(source, at);
        if (at < 0) return null;
    } else if (!skip(/[A-Za-z_$][\w$]*/)) {
        return null;
    }
    skip(/\s+/);
    if (source.slice(at, at + 2) !== '=>') return null;
    at += 2;
    while (/\s/.test(source[at] || '')) at += 1;
    return { params, body: at };
}

/** The text of the function value at `from` (parameters and whole body), or null. */
function functionTextAt(source, from) {
    const shape = functionShapeAt(source, from);
    if (!shape) return null;
    if (source[shape.body] === '{') {
        const end = closeOf(source, shape.body);
        return end < 0 ? null : source.slice(shape.params, end);
    }
    // An arrow with an expression body: up to the end of the statement.
    let end = shape.body;
    let depth = 0;
    for (; end < source.length; end += 1) {
        const c = source[end];
        if (c === '(' || c === '[' || c === '{') depth += 1;
        else if (c === ')' || c === ']' || c === '}') { if (depth === 0) break; depth -= 1; }
        else if ((c === ';' || c === '\n') && depth === 0) break;
    }
    return source.slice(shape.params, end);
}

/**
 * The text of the function declared under `name` in this file, or null. With
 * several of that name, the nearest one above `before` (a handler is declared
 * just above the line that registers it), else the first.
 */
export function declarationOf(source, name, before = Infinity) {
    const safe = name.replace(/[$]/g, '\\$&');
    const pattern = new RegExp(`\\b(?:const|let|var)\\s+${safe}\\s*=|\\bfunction\\s+${safe}\\s*\\(`, 'g');
    let best = null;
    for (const found of source.matchAll(pattern)) {
        const isStatement = found[0].startsWith('function');
        const text = functionTextAt(source, isStatement ? found.index : found.index + found[0].length);
        if (!text) continue;
        if (found.index < before) best = text;
        else { best = best || text; break; }
    }
    return best;
}

/** Everything the handler can run in its own file: its text plus the same-file functions it calls. */
export function reachOf(source, handlerText, depth = 4, before = Infinity) {
    const seen = new Set();
    let reach = handlerText;
    let frontier = [handlerText];
    for (let level = 0; level < depth && frontier.length; level += 1) {
        const next = [];
        for (const text of frontier) {
            for (const call of text.matchAll(/\b([A-Za-z_$][\w$]*)\s*(?:\(|\)|,|;|$)/gm)) {
                const name = call[1];
                if (seen.has(name)) continue;
                seen.add(name);
                const body = declarationOf(source, name, before);
                if (body && !reach.includes(body)) { reach += `\n${body}`; next.push(body); }
            }
        }
        frontier = next;
    }
    return reach;
}

/** Every `storage` listener of one source: { line, handler, resolved, namesKeys, asksServer }. */
export function storageListeners(source) {
    const out = [];
    for (const match of source.matchAll(LISTENER)) {
        const at = match.index + match[0].length;
        const line = source.slice(0, match.index).split('\n').length;
        const name = IDENT.exec(source.slice(at));
        const afterName = name ? source.slice(at + name[0].length).trimStart()[0] : '';
        let handlerText = null;
        let handler = 'inline';
        if (name && (afterName === ')' || afterName === ',')) {
            handler = name[0];
            handlerText = declarationOf(source, handler, match.index);
        } else {
            handlerText = functionTextAt(source, at);
        }
        if (!handlerText) { out.push({ line, handler, resolved: false, namesKeys: false, asksServer: false }); continue; }
        const namesKeys = NAMES_ITS_KEYS.test(handlerText) || /^[^{]*\{[^}]*\bkey\b[^}]*\}[^{]*=>/.test(handlerText);
        const asksServer = ASKS_THE_SERVER.test(reachOf(source, handlerText, 4, match.index));
        out.push({ line, handler, resolved: true, namesKeys, asksServer });
    }
    return out;
}

/** True when a listener of this source must be fixed: unresolved, or asks the server without naming its keys. */
export function listenerProblems(source) {
    return storageListeners(source)
        .filter((l) => !l.resolved || (l.asksServer && !l.namesKeys))
        .map((l) => `${l.resolved ? 'asks the server on every storage event' : 'handler could not be read'} (line ${l.line}, ${l.handler})`);
}

function walk(dir, root, out) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(root, full).split(path.sep).join('/');
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name) || rel === 'pages/api') continue;
            walk(full, root, out);
        } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
            out.push(rel);
        }
    }
    return out;
}

export function scan(root) {
    const files = [...walk(path.join(root, 'src'), root, []), ...walk(path.join(root, 'pages'), root, [])].sort();
    const offenders = [];
    const allowed = [];
    let listeners = 0;
    for (const rel of files) {
        const source = fs.readFileSync(path.join(root, rel), 'utf8');
        if (!source.includes('storage')) continue;
        listeners += storageListeners(source).length;
        const problems = listenerProblems(source);
        if (problems.length === 0) continue;
        if (ALLOWLIST[rel]) allowed.push(rel);
        else offenders.push(...problems.map((problem) => `${rel}: ${problem}`));
    }
    const stale = Object.keys(ALLOWLIST).filter((rel) => !allowed.includes(rel));
    return { offenders, allowed, stale, listeners };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const { offenders, stale, listeners } = scan(root);
    for (const line of offenders) console.log(line);
    for (const rel of stale) console.log(`allowlist entry no longer needed: ${rel}`);
    console.log(`${listeners} storage listeners read. blind spots: ${BLIND_SPOTS.join('; ')}`);
    process.exitCode = offenders.length || stale.length ? 1 : 0;
}
