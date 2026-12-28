// A CHECKOUT TAKES ONLY WHAT ITS JOB READS (2026-12-26).
//
// "U4.4: Policy functions are executable" took every commit of all 541 branches
// (3.6 GB, 78 seconds when it went well) to compare one change with main. On
// #4921 it hung past both of its limits, and since main did not require the
// check, the change merged without it. Its first two commits hold that answer.
//
// One required job does read history ("Safety: source and live contracts"). It
// takes every commit but not the old contents of every file (blob:none): 6
// seconds instead of 141 in a side by side test, and git asks for an old file
// only when a check reads one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const workflow = (name) => load(readFileSync(join(ROOT, '.github/workflows', name), 'utf8'));
const checkouts = (job) => job.steps.filter((step) => step.uses?.startsWith('actions/checkout@'));

test('no job behind a required check downloads the old contents of every file', () => {
    let read = 0;
    for (const file of ['audit-marker-guard.yml', 'build-safety-gate.yml', 'global-footer-e2e.yml', 'no-conflict-markers.yml', 'safe-area-top-guard.yml', 'supabase-invariants.yml', 'undefined-identifier-guard.yml']) {
        for (const [key, job] of Object.entries(workflow(file).jobs)) {
            for (const step of checkouts(job)) {
                read += 1;
                const depth = step.with?.['fetch-depth'] ?? 1;
                assert.ok((depth > 0 && depth <= 2) || step.with.filter === 'blob:none', `${file} ${key}: all history without filter: blob:none`);
            }
        }
    }
    assert.ok(read > 40, `only ${read} checkouts were read`);
});

const job = workflow('supabase-invariants.yml').jobs['policy-function-grants'];

test('U4.4 always reports, so main can require it', () => {
    assert.equal(job.name, 'U4.4: Policy functions are executable');
    // Only a simple change (change-tier.mjs) skips it, and GitHub counts a skipped job as passed.
    assert.equal(job.if, "always() && (github.event_name == 'pull_request' || github.event_name == 'merge_group') && needs.phantom-tables.outputs.tier != 'simple'");
    assert.equal(job.needs, 'phantom-tables');
    assert.equal(job['continue-on-error'], undefined);
    const on = workflow('supabase-invariants.yml').on;
    assert.deepEqual(Object.keys(on.pull_request), ['branches'], 'a filtered pull_request never reports on some changes');
});

test('two commits are enough to find the tables a change adds, and only those', () => {
    const base = job.steps.find((step) => step.env?.TABLE_ACCESS_BASE).env.TABLE_ACCESS_BASE;
    const dir = mkdtempSync(join(tmpdir(), 'two-commits-'));
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' };
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd: join(dir, 'full'), env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const migration = (name) => {
        writeFileSync(join(dir, 'full/supabase/migrations', `${name}.sql`), `CREATE TABLE public.${name} (id int);\n`);
        git('add', '-A');
        git('commit', '-qm', name);
    };
    try {
        mkdirSync(join(dir, 'full/supabase/migrations'), { recursive: true });
        git('init', '-q');
        migration('before_the_branch');
        git('checkout', '-qb', 'change');
        migration('added_here');
        git('checkout', '-q', 'main');
        migration('added_by_somebody_else');
        git('checkout', '-qb', 'merge');
        git('merge', '-q', '--no-ff', '-m', 'merge', 'change');
        for (const step of checkouts(job)) {
            const copy = join(dir, `copy-${checkouts(job).indexOf(step)}`);
            execFileSync('git', ['clone', '-q', '--depth', String(step.with['fetch-depth']), '--branch', 'merge', `file://${join(dir, 'full')}`, copy], { env });
            const result = spawnSync(process.execPath, [join(ROOT, 'scripts/ci/check-explicit-table-access.mjs')], { cwd: copy, env: { ...env, TABLE_ACCESS_BASE: base }, encoding: 'utf8' });
            assert.equal(result.status, 1, result.stderr);
            assert.match(result.stdout, /1 changed migration\(s\)/);
            assert.match(result.stderr, /added_here/);
            assert.doesNotMatch(result.stderr, /somebody_else|before_the_branch/);
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
