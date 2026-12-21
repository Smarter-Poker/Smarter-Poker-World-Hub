#!/usr/bin/env node
/**
 * Runs test files with the clock moved forward and fails when one that passes
 * today stops passing. The machine clock is not touched (see
 * shifted-clock-preload.mjs).
 *
 *   node scripts/ci/check-tests-under-shifted-clock.mjs                 the default list, +400 days
 *   node scripts/ci/check-tests-under-shifted-clock.mjs --days 30,90,400 __tests__/a.test.mjs ...
 *
 * Why: on 2026-12-21 at 00:00 UTC `__tests__/smarter-poker-magazine.law.test.mjs`
 * went red on every branch. It built a manifest without passing a draft date,
 * so the code read the wall clock, and a fixture series ended 2026-12-20.
 * Nothing was wrong with any branch. A test that depends on the date passes
 * the date in.
 *
 * Outcomes, one per file:
 *   PASS         passes at every shift
 *   TIME-BOMB    passes today, fails at a shift (the first failing shift is named)
 *   FAILS-TODAY  fails without any shift: not judged here, fix it first
 *
 * Exit code: 0 every file PASS; 1 at least one TIME-BOMB; 3 none of those but
 * a file could not be judged (FAILS-TODAY or missing). 3 is never 0.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const PRELOAD = path.join(HERE, 'shifted-clock-preload.mjs');
export const DEFAULT_DAYS = Object.freeze([400]);

/**
 * Files that were date time-bombs once, or whose code under test was given a
 * clock parameter because of one. Add a file here when you fix one.
 */
export const DEFAULT_FILES = Object.freeze([
    // Went off on 2026-12-21 (a series ending 2026-12-20); now passes its draft date.
    '__tests__/smarter-poker-magazine.law.test.mjs',
    // Went off on 2026-12-01 (a stop dated 2026-12-01 to 2026-12-10); now pins its clock.
    '__tests__/poker-near-me-tour-stop-scope.test.mjs',
]);

export const OUTCOME = Object.freeze({ PASS: 'PASS', TIME_BOMB: 'TIME-BOMB', FAILS_TODAY: 'FAILS-TODAY', MISSING: 'MISSING' });

export function parseArgs(argv) {
    const files = [];
    let days = [...DEFAULT_DAYS];
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--days') {
            const raw = String(argv[i + 1] ?? '');
            i += 1;
            days = raw.split(',').map(part => Number(part.trim()));
            if (!raw.trim() || days.some(d => !Number.isFinite(d) || d <= 0)) {
                throw new Error(`--days needs positive numbers separated by commas, got "${raw}"`);
            }
        } else if (arg.startsWith('--')) {
            throw new Error(`unknown option ${arg}`);
        } else {
            files.push(arg);
        }
    }
    return { files: files.length ? files : [...DEFAULT_FILES], days: [...new Set(days)].sort((a, b) => a - b) };
}

/** Runs one test file at one shift. True when it passed. */
export function runAtShift(file, days, { cwd = ROOT, timeoutMs = 600_000 } = {}) {
    const env = { ...process.env, CLOCK_SHIFT_DAYS: String(days), NODE_ENV: process.env.NODE_ENV || 'test' };
    // Set by a parent `node --test`; the child must report as a run of its own.
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, [
        '--import', pathToFileURL(PRELOAD).href,
        '--experimental-vm-modules', '--no-warnings', '--test', file,
    ], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 256 * 1024 * 1024,
    });
    return { passed: result.status === 0, output: `${result.stdout || ''}${result.stderr || ''}` };
}

/**
 * @param {(file: string, days: number) => {passed: boolean, output?: string}} run
 */
export function judgeFile(file, days, run, { exists = () => true } = {}) {
    if (!exists(file)) return { file, outcome: OUTCOME.MISSING };
    for (const shift of days) {
        const shifted = run(file, shift);
        if (shifted.passed) continue;
        const today = run(file, 0);
        if (!today.passed) return { file, outcome: OUTCOME.FAILS_TODAY, output: today.output };
        return { file, outcome: OUTCOME.TIME_BOMB, days: shift, output: shifted.output };
    }
    return { file, outcome: OUTCOME.PASS };
}

export function exitCodeFor(results) {
    if (results.some(r => r.outcome === OUTCOME.TIME_BOMB)) return 1;
    if (results.some(r => r.outcome !== OUTCOME.PASS)) return 3;
    return 0;
}

export function goesOffOn(days, now = Date.now()) {
    return new Date(now + days * 86_400_000).toISOString().slice(0, 10);
}

function failingLines(output = '') {
    return output.split('\n').filter(line => /^\s*not ok |^\s+error:/.test(line)).slice(0, 12).join('\n');
}

export function main(argv = process.argv.slice(2), { run = runAtShift, log = console.log, now = Date.now() } = {}) {
    const { files, days } = parseArgs(argv);
    const results = files.map(file => judgeFile(file, days, run, { exists: f => existsSync(path.resolve(ROOT, f)) }));
    for (const r of results) {
        if (r.outcome === OUTCOME.PASS) log(`PASS         ${r.file} (+${days.join(', +')} days)`);
        if (r.outcome === OUTCOME.MISSING) log(`MISSING      ${r.file}`);
        if (r.outcome === OUTCOME.FAILS_TODAY) log(`FAILS-TODAY  ${r.file} (fails with no shift; not judged)\n${failingLines(r.output)}`);
        if (r.outcome === OUTCOME.TIME_BOMB) {
            log(`TIME-BOMB    ${r.file} passes today and fails at +${r.days} days (on or before ${goesOffOn(r.days, now)}).\n`
                + `             Pass the date into the code under test; do not read the wall clock.\n${failingLines(r.output)}`);
        }
    }
    return exitCodeFor(results);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        process.exit(main());
    } catch (error) {
        console.error(String(error?.message || error));
        process.exit(3);
    }
}
