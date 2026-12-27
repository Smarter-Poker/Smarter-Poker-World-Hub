#!/usr/bin/env node
/**
 * Judges a pull request on the problems it ADDS (2026-12-24).
 *
 *   node scripts/ci/only-new-problems.mjs <check.mjs> [args]
 *
 * The checks this wraps compare the code with the live database. When somebody
 * installs a database change before the code that matches it has merged, the
 * two disagree on main, and every open pull request failed for it: 29 runs in
 * three days on the reward catalog alone, none of them caused by the change
 * they stopped.
 *
 * So: the check runs on this change. If it passes, done. If it fails, the same
 * check runs on main as it was before this change. Every line this change
 * prints that main does not is a problem it adds, and fails it. When main says
 * exactly the same, the problem is production's: it is printed, the pull
 * request passes, and live-drift.yml raises it where its owner looks.
 *
 * It only ever excuses an identical finding. If main cannot be checked, if main
 * passes, or if the check died without naming a problem, the failure stands.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
if (!args.length) {
    console.error('usage: only-new-problems.mjs <check.mjs> [args]');
    process.exit(2);
}
const run = (cwd) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, env: process.env });
// Node prints these on stderr with a process id and an absolute path. The
// comparison copy of main lives in another directory, so the same warning is
// never the same line. On 2026-12-27 that made an inherited catalog drift look
// like a problem the pull request added.
const nodeNoise = (line) => /^\(node:\d+\)/.test(line)
    || line.startsWith('Reparsing as ES module')
    || line.startsWith('To eliminate this warning')
    || line.startsWith('(Use `node --trace-warnings');
// The catalog check appends how long ago a row changed. Two runs a minute apart
// can print "less than an hour ago" and "1 hour ago" for the same row.
const stableFinding = (line) => line.replace(/ \((?:less than an hour ago|\d+ hours? ago|\d+ days? ago)\)$/, '');
const lines = ({ stdout, stderr }) => `${stdout}\n${stderr}`.split('\n').map((line) => line.trim()).filter(Boolean).filter((line) => !nodeNoise(line)).map(stableFinding);

const change = run(process.cwd());
process.stdout.write(change.stdout ?? '');
process.stderr.write(change.stderr ?? '');
if (change.status === 0) process.exit(0);

const stand = (why) => {
    console.error(`::error::${args[0]} failed on this change (${why}).`);
    process.exit(change.status || 1);
};
// 1 is "I found problems". Anything else is a crash, a timeout or "could not tell".
if (change.status !== 1) stand(`exit ${change.signal ?? change.status}, which names no problem`);

const root = mkdtempSync(join(tmpdir(), 'before-this-change-'));
const main = join(root, 'main');
let before;
try {
    // The checkout is the pull request merged into main; its first parent is main.
    execFileSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD^2'], { stdio: 'ignore' });
    execFileSync('git', ['worktree', 'add', '--detach', '--force', main, 'HEAD^1'], { stdio: 'ignore' });
    const modules = resolve('node_modules');
    if (existsSync(modules)) symlinkSync(modules, join(main, 'node_modules'));
    before = run(main);
} catch {
    before = null;
} finally {
    spawnSync('git', ['worktree', 'remove', '--force', main], { stdio: 'ignore' });
    rmSync(root, { recursive: true, force: true });
}

if (!before) stand('main could not be checked for comparison');
if (before.status === 0) stand('main passes, so this change adds it');
if (before.status !== 1) stand('main could not be checked for comparison');

const known = new Set(lines(before));
const added = lines(change).filter((line) => !known.has(line));
if (added.length) {
    console.error('\nMain already fails this check, and this change adds:');
    for (const line of added) console.error(`  ${line}`);
    stand('it adds the lines above');
}
console.log(`\n::warning::${args[0]} fails on main exactly as it does here, so this change did not cause it and is not held for it. The Live Drift alarm carries it.`);
