/**
 * LAW: A TEST FILE NEVER CHANGES PROCESS-WIDE STATE WHILE IT IS BEING IMPORTED
 * (TEST-HYGIENE-LEAK-1, 2026-12-21)
 *
 * What people saw: `auth-network-deadline.test.mjs` failed with "MockTimers is
 * already enabled" on a branch that had not touched it.
 *
 * Cause: `__tests__/_test-guards-exist.test.mjs` imports hundreds of test files
 * into ONE process. A paced-send law switched a fake clock on at module top
 * level, so the clock was still on when the next file's tests ran.
 *
 * How it got in: each file passes when run alone, which is how every author
 * runs it. Nothing looked at what a file leaves behind for the next one.
 *
 * The rule: at module top level (outside every function body) a test file may
 * not switch on fake timers, replace fetch / Date / Date.now, or register a
 * before / after / beforeEach / afterEach hook from node:test (a root hook in a
 * shared process attaches to every other file's tests). Top-level process.env
 * writes are the same fault; the files that already had one are listed below
 * by name with their count, and that list may only shrink.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { findTopLevelLeaks, LEAK_KINDS } from '../scripts/ci/test-process-state-leaks.mjs';

const TESTS_DIR = fileURLToPath(new URL('.', import.meta.url));

/**
 * Files that wrote process.env at top level before this law existed, with the
 * number of such writes. Do not add a file and do not raise a number. When a
 * file is fixed (set the variable inside the test that needs it and restore it
 * afterwards), delete its line: a line that no longer matches fails this law.
 */
const TOP_LEVEL_ENV_WRITES_ALLOWED = Object.freeze({
    'alertmanager-page.test.mjs': 4,
    'cinematic-intro-playback.test.mjs': 1,
    'cron-health-failure-alert-wiring.test.mjs': 2,
    'deploy-monitor-inbox.test.mjs': 3,
    'diamond-store-phase-14.test.mjs': 1,
    'engine-alert-receipts.test.mjs': 3,
    'horses-scraper-permission.test.mjs': 1,
    'operational-alert-inbox.test.mjs': 4,
    'players-share-sports-reels.test.mjs': 1,
    'reels-learning-diversity.test.mjs': 1,
    'reels-mixed-category-contract.test.mjs': 1,
    'reels-social-endless-continuation.test.mjs': 1,
    'render-hand-clips-cron.test.mjs': 1,
    'user-reel-publication-recovery.test.mjs': 1,
    'video-reels-integrity-phase-1.test.mjs': 1,
    'yt-transcode-worker-rights-guard.test.mjs': 3,
});
const TOP_LEVEL_ENV_WRITES_CEILING = 29;

/**
 * The one root hook left: this file starts a stand-in database server while it
 * is imported (it is on the list above for the same reason) and its root
 * after() only closes that server. Fix both together; do not add a file.
 */
const ROOT_HOOKS_ALLOWED = Object.freeze({
    'cron-health-failure-alert-wiring.test.mjs': 1,
});

const kinds = source => findTopLevelLeaks(source).map(hit => hit.kind);

test('the scanner reports each kind of top-level leak', () => {
    assert.deepEqual(kinds(`import { mock } from 'node:test';\nmock.timers.enable({ apis: ['Date'] });`), [LEAK_KINDS.FAKE_TIMERS]);
    assert.deepEqual(kinds(`import test from 'node:test';\ntest.mock.timers.enable();`), [LEAK_KINDS.FAKE_TIMERS]);
    assert.deepEqual(kinds(`globalThis.fetch = async () => ({});`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`global.fetch = stub;`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`globalThis.Date = FakeDate;`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`Date.now = () => 1;`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`import { mock } from 'node:test';\nmock.method(globalThis, 'fetch', stub);`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`Object.defineProperty(globalThis, 'fetch', { value: stub });`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`process.env.CRON_SECRET = 'x';`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`process.env['CRON_SECRET'] ||= 'x';`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`delete process.env.CRON_SECRET;`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`Object.assign(process.env, { A: '1' });`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`import test, { after } from 'node:test';\nafter(() => {});`), [LEAK_KINDS.ROOT_HOOK]);
    assert.deepEqual(kinds(`import { beforeEach as setup } from 'node:test';\nsetup(() => {});`), [LEAK_KINDS.ROOT_HOOK]);
    assert.deepEqual(kinds(`import test from 'node:test';\ntest.afterEach(() => {});`), [LEAK_KINDS.ROOT_HOOK]);
    assert.deepEqual(kinds(`import { describe } from 'node:test';\ndescribe.before(() => {});`), [LEAK_KINDS.ROOT_HOOK]);
});

test('a block, a loop, a condition or a function called on the spot is still top level', () => {
    assert.deepEqual(kinds(`if (true) { process.env.A = '1'; }`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`for (const k of ['A']) process.env[k] = '1';`), [LEAK_KINDS.ENV_WRITE]);
    assert.deepEqual(kinds(`(() => { globalThis.fetch = stub; })();`), [LEAK_KINDS.GLOBAL_REPLACED]);
    assert.deepEqual(kinds(`import test from 'node:test';\nawait (async function () { Date.now = () => 1; })();`), [LEAK_KINDS.GLOBAL_REPLACED]);
});

test('the same statements inside a test, a suite, a hook or a helper are not reported', () => {
    const scoped = `
        import test, { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test';
        test('a', async t => {
            mock.timers.enable({ apis: ['Date'] });
            globalThis.fetch = async () => ({});
            process.env.A = '1';
            Date.now = () => 1;
            t.after(() => { delete process.env.A; });
        });
        describe('suite', () => {
            before(() => { process.env.B = '1'; });
            beforeEach(() => { globalThis.fetch = stub; });
            afterEach(() => { mock.timers.reset(); });
            after(() => { delete process.env.B; });
            it('b', () => {});
        });
        function withClock(fn) { mock.timers.enable(); try { return fn(); } finally { mock.timers.reset(); } }
        const read = process.env.A;
        const same = process.env.A === '1';
        const after2 = 1; const before2 = after2;
    `;
    assert.deepEqual(findTopLevelLeaks(scoped), []);
});

test('a hook name that does not come from node:test is not a root hook', () => {
    assert.deepEqual(findTopLevelLeaks(`const after = fn => fn();\nafter(() => {});`), []);
});

test('a hit names its line and its text', () => {
    const [hit] = findTopLevelLeaks(`const a = 1;\n\nprocess.env.A = 'x';\n`);
    assert.equal(hit.line, 3);
    assert.equal(hit.text, `process.env.A = 'x'`);
});

test('no test file leaks process-wide state at import time', () => {
    const files = fs.readdirSync(TESTS_DIR).filter(name => name.endsWith('.test.mjs')).sort();
    assert.ok(files.length > 1000, `expected the whole suite, saw ${files.length} files`);

    const refused = [];
    const envWrites = {};
    const rootHooks = {};
    for (const name of files) {
        for (const hit of findTopLevelLeaks(fs.readFileSync(TESTS_DIR + name, 'utf8'), name)) {
            if (hit.kind === LEAK_KINDS.ENV_WRITE) envWrites[name] = (envWrites[name] || 0) + 1;
            else if (hit.kind === LEAK_KINDS.ROOT_HOOK && ROOT_HOOKS_ALLOWED[name]) rootHooks[name] = (rootHooks[name] || 0) + 1;
            else refused.push(`${name}:${hit.line} [${hit.kind}] ${hit.text}`);
        }
    }
    assert.deepEqual(refused, [],
        'Scope these to the file\'s own tests (wrap test() as share-and-invite-sends-are-paced.law.test.mjs does, '
        + 'or use t.after / t.mock inside the test):\n' + refused.join('\n'));

    assert.deepEqual(rootHooks, ROOT_HOOKS_ALLOWED, 'the allowed root hooks changed: fix the file or delete its line, never add one');
    assert.ok(Object.keys(ROOT_HOOKS_ALLOWED).length <= 1, 'the root-hook list had one file on 2026-12-21 and may only shrink');

    const problems = [];
    for (const [name, count] of Object.entries(envWrites)) {
        const allowed = TOP_LEVEL_ENV_WRITES_ALLOWED[name];
        if (allowed === undefined) problems.push(`${name}: ${count} top-level process.env write(s); set it inside the test and restore it`);
        else if (count > allowed) problems.push(`${name}: ${count} top-level process.env writes, ${allowed} allowed`);
        else if (count < allowed) problems.push(`${name}: now ${count}, lower its allowed number from ${allowed}`);
    }
    for (const name of Object.keys(TOP_LEVEL_ENV_WRITES_ALLOWED)) {
        if (!envWrites[name]) problems.push(`${name}: no longer writes process.env at top level, delete its line`);
    }
    assert.deepEqual(problems, []);

    const listed = Object.values(TOP_LEVEL_ENV_WRITES_ALLOWED).reduce((sum, n) => sum + n, 0);
    assert.equal(listed, TOP_LEVEL_ENV_WRITES_CEILING, 'lower the ceiling in the same change that shrinks the list');
    assert.ok(TOP_LEVEL_ENV_WRITES_CEILING <= 29, 'the ceiling was 29 on 2026-12-21 and may only shrink');
});
