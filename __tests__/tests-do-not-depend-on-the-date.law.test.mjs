/**
 * LAW: A TEST THAT PASSES TODAY STILL PASSES WHEN THE DATE CHANGES
 * (TEST-HYGIENE-DATE-1, 2026-12-21)
 *
 * What people saw: every branch went red at 00:00 UTC on 2026-12-21 with no
 * change to any of them.
 *
 * Cause: `smarter-poker-magazine.law.test.mjs` built a manifest without passing
 * a draft date, the code read the wall clock, and a fixture series ended
 * 2026-12-20.
 *
 * How it got in: a dated fixture and a wall-clock read look fine on the day
 * they are written; nothing ran the tests against a later date.
 *
 * The guard is scripts/ci/check-tests-under-shifted-clock.mjs. This file drives
 * its judgement with stand-in runs, then proves the real mechanism: a test file
 * with a date in it that passes today is caught when the clock is moved, in the
 * main context and inside a node:vm context.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
    DEFAULT_FILES, OUTCOME, ROOT, exitCodeFor, goesOffOn, judgeFile, main, parseArgs, runAtShift,
} from '../scripts/ci/check-tests-under-shifted-clock.mjs';

const runner = table => (file, days) => ({ passed: table[file]?.[days] ?? true, output: `not ok 1 - ${file} at ${days}` });

test('a file that passes at every shift is PASS and is not run unshifted', () => {
    const calls = [];
    const run = (file, days) => { calls.push(days); return { passed: true }; };
    assert.deepEqual(judgeFile('a.test.mjs', [30, 400], run), { file: 'a.test.mjs', outcome: OUTCOME.PASS });
    assert.deepEqual(calls, [30, 400]);
});

test('a file that passes today and fails shifted is a TIME-BOMB at the first failing shift', () => {
    const verdict = judgeFile('a.test.mjs', [30, 90, 400], runner({ 'a.test.mjs': { 90: false, 400: false } }));
    assert.equal(verdict.outcome, OUTCOME.TIME_BOMB);
    assert.equal(verdict.days, 90);
});

test('a file that fails with no shift is FAILS-TODAY, never a time-bomb and never a pass', () => {
    const verdict = judgeFile('a.test.mjs', [400], runner({ 'a.test.mjs': { 0: false, 400: false } }));
    assert.equal(verdict.outcome, OUTCOME.FAILS_TODAY);
});

test('exit codes: 0 all pass, 1 a time-bomb, 3 could not judge; 3 is never 0', () => {
    const pass = { outcome: OUTCOME.PASS };
    assert.equal(exitCodeFor([pass, pass]), 0);
    assert.equal(exitCodeFor([pass, { outcome: OUTCOME.TIME_BOMB }]), 1);
    assert.equal(exitCodeFor([{ outcome: OUTCOME.FAILS_TODAY }, { outcome: OUTCOME.TIME_BOMB }]), 1);
    assert.equal(exitCodeFor([pass, { outcome: OUTCOME.FAILS_TODAY }]), 3);
    assert.equal(exitCodeFor([pass, { outcome: OUTCOME.MISSING }]), 3);
});

test('arguments: default list and +400 days; --days takes a list; a bad value is refused', () => {
    assert.deepEqual(parseArgs([]), { files: [...DEFAULT_FILES], days: [400] });
    assert.deepEqual(parseArgs(['--days', '400,30,90', 'x.test.mjs']), { files: ['x.test.mjs'], days: [30, 90, 400] });
    assert.throws(() => parseArgs(['--days', 'soon']), /--days/);
    assert.throws(() => parseArgs(['--days', '0']), /--days/);
    assert.throws(() => parseArgs(['--bogus']), /unknown option/);
});

test('main prints one line per file, names the date a time-bomb goes off, and returns the exit code', () => {
    const lines = [];
    const now = Date.UTC(2026, 11, 20, 12);
    const code = main(['--days', '30', '__tests__/smarter-poker-magazine.law.test.mjs', '__tests__/no-such-file.test.mjs'], {
        run: runner({ '__tests__/smarter-poker-magazine.law.test.mjs': { 30: false } }),
        log: line => lines.push(line),
        now,
    });
    assert.equal(code, 1);
    assert.match(lines[0], /^TIME-BOMB\s+__tests__\/smarter-poker-magazine\.law\.test\.mjs passes today and fails at \+30 days \(on or before 2027-01-19\)/);
    assert.match(lines[1], /^MISSING\s+__tests__\/no-such-file\.test\.mjs/);
    assert.equal(goesOffOn(1, now), '2026-12-21');
});

test('every file on the default list exists', () => {
    assert.ok(DEFAULT_FILES.length >= 2);
    for (const file of DEFAULT_FILES) assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is on the default list but is gone`);
    assert.ok(DEFAULT_FILES.includes('__tests__/smarter-poker-magazine.law.test.mjs'));
});

test('the real run catches a dated fixture read against the wall clock, in the main context and in a vm context', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shifted-clock-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    // The fixture date is written relative to the moment this test runs, so
    // this test itself gives the same answer on any date.
    const inTenDays = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const write = (name, body) => {
        const file = path.join(dir, name);
        fs.writeFileSync(file, `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport vm from 'node:vm';\n${body}\n`);
        return file;
    };
    const bomb = write('bomb.test.mjs', `test('series is still upcoming', () => { assert.ok(Date.parse('${inTenDays}') > Date.now()); assert.ok(new Date('${inTenDays}') > new Date()); });`);
    const vmBomb = write('vm-bomb.test.mjs', `test('handler in a vm context', () => { assert.ok(vm.runInContext('Date.now()', vm.createContext({})) < Date.parse('${inTenDays}')); });`);
    const safe = write('safe.test.mjs', `test('the date is passed in', () => { const now = Date.parse('2026-12-01T00:00:00Z'); assert.ok(Date.parse('2026-12-20T00:00:00Z') > now); assert.equal(new Date(2026, 0, 1).getFullYear(), 2026); assert.equal(new Date(0).getTime(), 0); });`);

    for (const file of [bomb, vmBomb]) {
        assert.equal(runAtShift(file, 0).passed, true, `${path.basename(file)} passes today`);
        assert.equal(runAtShift(file, 30).passed, false, `${path.basename(file)} fails 30 days on`);
        assert.equal(judgeFile(file, [30], runAtShift).outcome, OUTCOME.TIME_BOMB);
    }
    assert.equal(judgeFile(safe, [30, 400], runAtShift).outcome, OUTCOME.PASS);
});
