// A STALLED STEP ENDS BY ITSELF, AND ITS NAME SAYS WHAT STALLED (2026-12-26).
//
// Only the code download had a limit of its own. An install, a restore, a build
// or a browser suite that stopped answering ran until its whole job was ended:
// 20 minutes in most, and 6 hours in the four jobs that had no limit at all.
// Then "the job timed out" named nothing.
//
// So in every job behind a required check the job has a limit, and so has each
// step that downloads, installs, builds or runs a long suite: about three times
// its slowest normal run (95th of 100), and never under half as long again as
// the slowest run seen. A limit is for a stall. Do not lower one to catch
// something slow, and do not raise one to hide something slow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { load } from 'js-yaml';

const DIR = new URL('../.github/workflows/', import.meta.url);
const REQUIRED = ['No Conflict Markers', 'No New Undefined Identifiers', 'Audit-marker registry vs. tree', 'U4.2: No phantom tables', 'U4.3: Scheduled jobs actually succeed',
    'U4.4: Policy functions are executable', 'TypeScript Check', 'Pre-Deploy Safety Checks', 'Top bars own their safe-area inset', 'Required browser gates'];

/** Can this step stall for minutes? */
export const canStall = (step) =>
    /^actions\/(checkout|setup-|cache|upload-artifact|download-artifact)/.test(step.uses ?? '') ||
    /\bnpm (ci|install)\b|apt-get|pip install|playwright (install|test)|docker run|scripts\/qualification\/|browser-race-proof\/run|run-build-half|browser-build-archive|run-pg17-suites|--test-shard|run-unlisted-tests|\btsc\b|gitleaks-pr-scan/.test(step.run ?? '');

const jobs = [];
for (const file of readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name))) {
    const all = load(readFileSync(new URL(file, DIR), 'utf8'))?.jobs ?? {};
    for (const job of Object.values(all).filter((job) => REQUIRED.includes(job.name))) {
        for (const one of [job, ...[job.needs ?? []].flat().map((key) => all[key])]) jobs.push({ file, job: one });
    }
}
const steps = jobs.flatMap(({ file, job }) => job.steps.map((step) => ({ where: `${file} / ${job.name} / ${step.name ?? step.uses}`, job, step })));

test('every job behind a required check has a limit', () => {
    assert.ok(jobs.length >= 28, `only ${jobs.length} jobs were read`);
    assert.deepEqual(jobs.filter(({ job }) => !(job['timeout-minutes'] <= 25)).map(({ job }) => job.name), []);
});

test('every step that can stall ends before its job does', () => {
    const able = steps.filter(({ step }) => canStall(step));
    assert.ok(able.length > 150, `only ${able.length} steps were read`);
    assert.deepEqual(able.filter(({ step }) => !step['timeout-minutes']).map(({ where }) => where), [], 'give it about three times its slowest normal run');
    assert.deepEqual(able.filter(({ step, job }) => step['timeout-minutes'] >= job['timeout-minutes']).map(({ where }) => where), []);
});

// The slowest of 30 to 675 passing runs on December 26 and 27, in seconds.
const SLOWEST = { 'Build production application': 485, 'Verify footer position contract': 360, 'CHECK 8:': 351, 'Every Test No Workflow Lists': 324, 'Verify Poker Near Me': 309,
    'Verify Phase 3 mobile World menu behavior': 278, 'Verify Home Games live seats': 256, 'Verify footer routes and geometry': 234, 'Verify World Hub order': 225, 'Verify premium World menu': 222,
    'Verify Personal Assistant': 194, 'Run every test the build command runs': 192, 'PokerAtlas Persistence': 190, 'OWASP ZAP': 189, 'Run PostgreSQL 17 Qualification Suites': 183, 'Verify Bankroll and Toke': 181,
    'Trivia Phase 11': 178, 'Install Chromium and WebKit': 137, 'Mobile performance budget (': 134, 'First sign-in order': 115, 'CHECK 28B:': 109, 'CHECK 24:': 103, 'Verify Stable Admin': 79, 'Verify Preflop Charts': 76,
    'Verify Video Library personal': 73, 'Verify crash-log access': 65, 'Check for new undefined identifiers': 62, 'CHECK: TypeScript compilation': 54, 'Install PostgreSQL 17': 45 };

test('no limit is close to a time these steps really take', () => {
    for (const [name, seconds] of Object.entries(SLOWEST)) {
        const found = steps.filter(({ step }) => step.name?.startsWith(name));
        assert.ok(found.length, `${name} is gone: remove its line`);
        for (const { where, step } of found) assert.ok(step['timeout-minutes'] * 60 >= seconds * 1.5, `${where}: ${step['timeout-minutes']} minutes against ${seconds} seconds seen`);
    }
});
