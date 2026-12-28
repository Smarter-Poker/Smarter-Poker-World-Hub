// LAW (2026-12-24): the required safety gate runs its checks in parallel parts,
// and it cannot pass unless every part passed.
//
// Why it broke: "Pre-Deploy Safety Checks" was one job, and every new check was
// appended to it. 7 minutes in November became 22 to 28 in December, on every
// pull request, while a runner was free within 2 seconds. Nothing measured the
// job, so nothing objected to the next step.
//
// Executes the real verdict script from the workflow against fake results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { requiredGate } from './helpers/required-gate.mjs';

const { workflow, required, parts } = requiredGate();
const partKeys = Object.keys(workflow.jobs).filter((key) => key.startsWith('safety-') && key !== 'safety-checks');
// Which parts are due is change-tier.mjs's answer; law: not-every-change-is-the-same.
const DUE = partKeys.filter((key) => key !== 'safety-simple');
const verdict = (results) => spawnSync('bash', ['-c', required.steps[0].run], {
    encoding: 'utf8',
    env: { ...process.env, PARTS: JSON.stringify({ change: { result: 'success', outputs: { parts: JSON.stringify(DUE) } }, ...Object.fromEntries(Object.entries(results).map(([k, result]) => [k, { result, outputs: {} }])) }) },
});
const allPassed = Object.fromEntries(partKeys.map((key) => [key, key === 'safety-simple' ? 'skipped' : 'success']));

test('the required name only adds up its parts, and names every part', () => {
    assert.equal(required.name, 'Pre-Deploy Safety Checks', 'the ruleset matches this exact name');
    assert.equal(required.steps.length, 1, 'a check goes in a part, never in the job that adds them up');
    assert.deepEqual([...required.needs].sort(), ['change', ...partKeys].sort(), 'a part missing from `needs` can fail without blocking a merge');
    assert.ok(partKeys.length >= 5, 'merging parts back together makes them wait for each other');
    assert.match(required.if, /^always\(\) && /, 'without always() a failed part skips this job, and a skipped required check counts as passed');
});

test('it passes only when every part succeeded', () => {
    assert.equal(verdict(allPassed).status, 0, verdict(allPassed).stderr);
    for (const key of DUE) {
        for (const result of ['failure', 'cancelled', 'skipped']) {
            assert.notEqual(verdict({ ...allPassed, [key]: result }).status, 0, `${key} ${result} must fail the gate`);
        }
        const missing = { ...allPassed };
        delete missing[key];
        assert.notEqual(verdict(missing).status, 0, `${key} missing must fail the gate`);
    }
    assert.notEqual(verdict({}).status, 0, 'no answer is not a pass');
});

test('no part waits for another, or may fail quietly', () => {
    for (const [key, job] of Object.entries(parts).filter(([name]) => name !== 'change')) {
        assert.equal(job.needs, 'change', `${key} waits only to hear whether it is due`);
        assert.equal(job.if, `(github.event_name == 'pull_request' || github.event_name == 'merge_group') && contains(fromJSON(needs.change.outputs.parts), '${key}')`, key);
        assert.equal(job['continue-on-error'], undefined, key);
        assert.ok(job['timeout-minutes'] <= 20, `${key} needs a limit`);
        if (job.strategy) assert.equal(job.strategy['fail-fast'], false, `${key}: one failure must not hide the others`);
    }
});

test('the slow checks stay apart, so none of them waits behind another', () => {
    const home = (name) => Object.entries(parts).filter(([, job]) => job.steps.some((s) => s.name?.startsWith(name))).map(([key]) => key);
    const slow = ['CHECK 8:', 'Run PostgreSQL 17 Qualification Suites', 'PokerAtlas Persistence', 'CHECK 28B:', 'CHECK 31a:'];
    const homes = slow.map((name) => {
        const found = home(name);
        assert.equal(found.length, 1, `${name} must run in exactly one part, found ${found.length}`);
        return found[0];
    });
    assert.equal(new Set(homes).size, slow.length, `two slow checks share a part: ${homes.join(', ')}`);
});

test('CHECK 8 is dealt out completely: every shard number runs', () => {
    const job = parts['safety-tests'];
    const shards = job.strategy.matrix.shard;
    const run = job.steps.find((s) => s.name?.startsWith('CHECK 8:')).run;
    assert.deepEqual(shards, shards.map((_, i) => i + 1));
    assert.ok(run.includes(`--test-shard="\${{ matrix.shard }}/${shards.length}"`), 'the shard total must equal the number of shards');
    for (const step of job.steps.filter((s) => s.if)) {
        if (step.if.includes('matrix.shard')) assert.equal(step.if, 'matrix.shard == 1', `${step.name} must still run in one shard`);
    }
});
