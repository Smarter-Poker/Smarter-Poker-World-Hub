// LIMITS-STATE-WHO-THEY-ARE-SIZED-FOR-1
//
// Every cap on the shared request limiter says who it is sized for.
//
// Why: every row of docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md had
// one cause. A route got a cap (LIMITS.write 30, LIMITS.read 120, a typed
// number) without anyone writing down whose pace it was meant to hold, so
// nobody could compare it with the page that calls it on a timer, per answer
// or per item. The timed-callers law catches the callers this repository can
// see; this law makes the other half impossible to skip: the cap itself.
//
// The rule. A call of applyRateLimit, rateLimit, applyDurableRateLimit or
// durableRateLimitAllows passes when its cap
//   - is imported from a module other than the limiter (a budget file such as
//     src/lib/requestPace/pacedRouteBudget.mjs, or a ceiling computed from
//     one), where the number lives beside the caller it is sized for; or
//   - has an entry in docs/rate-limits/limit-sizing.json, keyed by file and by
//     the cap as written, that starts "Sized for <who>, doing what".
// A generic LIMITS key, a typed number or no cap with no entry fails. An entry
// that no longer matches a call fails too, so the table cannot rot.
//
// Adding a route: import the cap from a budget module, or add one line to the
// table. Changing a cap: rewrite its line (the old one goes stale and fails).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanLimiterCalls, scanRepository } from '../scripts/ci/limit-sizing-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLE_FILE = 'docs/rate-limits/limit-sizing.json';
const readTable = () => JSON.parse(fs.readFileSync(path.join(ROOT, TABLE_FILE), 'utf8'));
const kinds = (src) => scanLimiterCalls('pages/api/x.js', src).map((c) => c.kind);

test('the reader tells a stated cap from an unstated one', () => {
    const head = "import { applyRateLimit, rateLimit, LIMITS, applyDurableRateLimit } from '../../src/lib/apiRateLimit';\n";
    assert.deepEqual(kinds(`${head}applyRateLimit(req, res, LIMITS.write);`), ['generic']);
    assert.deepEqual(kinds(`${head}applyRateLimit(req, res, { max: 30, windowMs: 60_000 });`), ['literal']);
    assert.deepEqual(kinds(`${head}const CAP = { max: 5, windowMs: 1000 };\napplyRateLimit(req, res, CAP);`), ['literal']);
    assert.deepEqual(kinds(`${head}applyRateLimit(req, res);`), ['default']);
    assert.deepEqual(kinds(`${head}applyRateLimit(req, res, LIMITS.read || { max: 120, windowMs: 60_000 });`), ['generic']);
    assert.deepEqual(kinds(`${head}applyRateLimit(req, res, { ...LIMITS.read, scope: 'x' });`), ['generic']);
    assert.deepEqual(kinds(`${head}applyDurableRateLimit(db, res, { key: \`k:\${id}\`, max: 3, windowSeconds: 60 });`), ['literal']);
    // Imported from a budget module, directly or through a computed local.
    const budget = "import { TRIVIA_LIMIT } from '../../src/lib/trivia/requestBudget.mjs';\nimport { mostCallsInWindow } from '../../src/lib/requestPace/windowCeiling.mjs';\n";
    assert.deepEqual(kinds(`${head}${budget}applyRateLimit(req, res, TRIVIA_LIMIT);`), ['module']);
    assert.deepEqual(kinds(`${head}${budget}const CAP = { max: mostCallsInWindow(500, 60_000) + 4, windowMs: 60_000 };\napplyRateLimit(req, res, CAP);`), ['module']);
    assert.deepEqual(kinds(`${head}${budget}applyRateLimit(req, res, req.method === 'GET' ? TRIVIA_LIMIT : LIMITS.write);`), ['generic'],
        'a choice is stated only when every branch is');
    // Loaded at run time: destructured, or through a namespace held in a promise.
    assert.deepEqual(kinds("async function f() { const { applyRateLimit, LIMITS } = await import('../../src/lib/apiRateLimit.js');\n return applyRateLimit(req, res, LIMITS.read); }"), ['generic']);
    assert.deepEqual(kinds("let p = null;\nasync function f() { if (!p) p = import('../../src/lib/apiRateLimit').catch(() => null);\n const mod = await p;\n return mod.applyRateLimit(req, res, { max: 9 }); }"), ['literal']);
    // A same-named function from somewhere else is not the shared limiter.
    assert.deepEqual(kinds("import { rateLimit } from './other';\nrateLimit(req, { max: 1 });"), []);
});

test('every call of the shared limiter states who its cap is sized for', () => {
    const table = readTable().sites;
    const sites = scanRepository(ROOT);
    assert.ok(sites.length > 500, `expected the whole route tree, read ${sites.length} calls`);
    const missing = sites.filter((s) => s.kind !== 'module' && !table[s.file]?.[s.cap]);
    assert.deepEqual(missing.map((s) => `${s.file}:${s.line} ${s.fn}(${s.cap}) [${s.kind}]`), [],
        `These caps do not say who they are sized for. Import the cap from a budget module the caller also reads, or add a "Sized for <who>, doing what" line under the file in ${TABLE_FILE}.`);
});

test('every sizing line is a sentence about a caller, and none is stale', () => {
    const table = readTable().sites;
    const live = new Map();
    for (const s of scanRepository(ROOT)) {
        if (s.kind === 'module') continue;
        live.set(`${s.file}\u0000${s.cap}`, s);
    }
    const stale = [];
    const vague = [];
    for (const [file, caps] of Object.entries(table)) {
        for (const [cap, reason] of Object.entries(caps)) {
            if (!live.has(`${file}\u0000${cap}`)) stale.push(`${file}: ${cap}`);
            if (typeof reason !== 'string' || !/^Sized for \S/.test(reason) || reason.length < 40 || /\b(TODO|TBD|FIXME)\b/.test(reason)) vague.push(`${file}: ${cap}`);
        }
    }
    assert.deepEqual(stale, [], `These entries match no call any more (the cap changed, moved to a budget module, or the call was removed). Delete or rewrite them in ${TABLE_FILE}.`);
    assert.deepEqual(vague, [], 'A sizing line starts "Sized for", names who and doing what, and is not a placeholder.');
});
