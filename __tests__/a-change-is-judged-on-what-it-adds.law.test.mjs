// LAW (2026-12-24): a pull request is held for the problems it adds, never for
// one production already has, and a required check can fail.
//
// Why it broke:
//   - The comparison treated Node's module warning as a finding. The warning
//     carries a process id and the checkout path, and main is checked in a
//     temporary worktree, so an inherited catalog drift failed the pull request
//     (2026-12-27, micro_task_streak_day installed by another change).
//     Findings are now CHECK_FINDINGS_JSON on stdout. stderr is never compared.
//   - CHECK 9 compared the code with the live reward catalog and failed every
//     open pull request whenever a row was installed before its code merged: 29
//     runs in three days, none caused by the change they stopped.
//   - The required U4.2 and U4.3 carried continue-on-error "until the findings
//     are cleared". They were cleared; the flag stayed; neither could fail.
//   - So the phantom-table check was added a second time where it could.
//
// The wrapper is run for real, in a throwaway repository shaped like a pull
// request merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LIVE_CHECKS, decide, verdict } from '../scripts/ci/live-drift.mjs';
import { isSecondTryOf } from './checkout-twice.mjs';

const { load } = createRequire(import.meta.url)('js-yaml');
const WRAPPER = resolve('scripts/ci/only-new-problems.mjs');
const workflow = (name) => readFileSync(`.github/workflows/${name}`, 'utf8');

/** main and change: the problems the check finds on each side, or an exit code to crash with. */
function judge(main, change, { merge = true } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'judge-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    const put = (state) => writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
    try {
        git('init', '-q', '-b', 'main');
        writeFileSync(join(dir, 'check.mjs'), `import { readFileSync } from 'node:fs';
const s = JSON.parse(readFileSync('state.json', 'utf8'));
if (typeof s === 'number') process.exit(s);
if (s.length) {
  console.error('CATALOG DRIFT');
  for (const p of s) console.error('  ' + p);
  console.log('CHECK_FINDINGS_JSON:' + JSON.stringify({ check: 'fixture', findings: s }));
  process.exit(1);
}
console.log('OK');
console.log('CHECK_FINDINGS_JSON:' + JSON.stringify({ check: 'fixture', findings: [] }));`);
        put(main); git('add', '-A'); git('commit', '-qm', 'main');
        git('checkout', '-qb', 'change'); put(change); writeFileSync(join(dir, 'x'), 'x'); git('add', '-A'); git('commit', '-qm', 'change');
        if (merge) { git('checkout', '-q', 'main'); git('merge', '-q', '--no-ff', '--no-edit', 'change'); }
        const env = { ...process.env };
        for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
        const out = spawnSync(process.execPath, [WRAPPER, 'check.mjs'], { cwd: dir, encoding: 'utf8', env });
        const left = execFileSync('git', ['worktree', 'list'], { cwd: dir, encoding: 'utf8' }).trim().split('\n').length;
        assert.equal(left, 1, 'the comparison copy is always removed');
        return { status: out.status, text: out.stdout + out.stderr };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

test('a change is held only for what it adds', () => {
    assert.equal(judge([], []).status, 0);
    const inherited = judge(['streak_3: missing from the config'], ['streak_3: missing from the config']);
    assert.equal(inherited.status, 0);
    assert.match(inherited.text, /::warning::.*did not cause it/);
    assert.match(inherited.text, /streak_3/, 'it still says what is wrong');
    assert.equal(judge(['streak_3: missing'], []).status, 0, 'the change that fixes it passes');
    assert.equal(judge([], ['streak_3: missing']).status, 1, 'a new problem is held');
    const both = judge(['a: db=5 config=10'], ['a: db=5 config=10', 'b: missing']);
    assert.equal(both.status, 1);
    assert.match(both.text, /this change adds:\n\s+b: missing/);
    assert.equal(judge(['a: db=5 config=10'], ['a: db=5 config=12']).status, 1, 'a different wrong value is a new problem');
});

test('a Node warning on stderr is not a new problem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'judge-noise-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    try {
        git('init', '-q', '-b', 'main');
        writeFileSync(join(dir, 'check.mjs'), `console.error('(node:' + process.pid + ') [MODULE_TYPELESS_PACKAGE_JSON] Warning: ' + import.meta.url);
console.error('Reparsing as ES module because module syntax was detected.');
console.error('ExperimentalWarning: Importing JSON modules is experimental');
console.error('CATALOG DRIFT');
console.error('  micro_task_streak_day: in diamond_reward_catalog, MISSING from the config');
console.log('CHECK_FINDINGS_JSON:' + JSON.stringify({
  check: 'reward-catalog-drift',
  findings: ['micro_task_streak_day: in diamond_reward_catalog, MISSING from the config'],
}));
process.exit(1);`);
        git('add', '-A'); git('commit', '-qm', 'main');
        git('checkout', '-qb', 'change'); writeFileSync(join(dir, 'x'), 'x'); git('add', '-A'); git('commit', '-qm', 'change');
        git('checkout', '-q', 'main'); git('merge', '-q', '--no-ff', '--no-edit', 'change');
        const env = { ...process.env };
        for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
        const out = spawnSync(process.execPath, [WRAPPER, 'check.mjs'], { cwd: dir, encoding: 'utf8', env });
        assert.equal(out.status, 0, out.stdout + out.stderr);
        assert.match(out.stdout + out.stderr, /did not cause it/);
        assert.doesNotMatch(out.stdout + out.stderr, /this change adds:[\s\S]*MODULE_TYPELESS_PACKAGE_JSON/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('--json stdout stays parseable JSON', () => {
    const columns = readFileSync('scripts/ci/check-phantom-columns.mjs', 'utf8');
    const tables = readFileSync('scripts/ci/check-phantom-tables.mjs', 'utf8');
    const rpcs = readFileSync('scripts/ci/check-phantom-rpcs.mjs', 'utf8');
    const cron = readFileSync('scripts/ci/check-cron-liveness.mjs', 'utf8');
    for (const source of [columns, tables, rpcs, cron]) {
        assert.match(source, /jsonMode: AS_JSON/);
    }
});

test('a failing check that names no structured findings is not excused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'judge-unstructured-'));
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
    try {
        git('init', '-q', '-b', 'main');
        writeFileSync(join(dir, 'check.mjs'), `console.error('CATALOG DRIFT');
console.error('  micro_task_streak_day: missing');
process.exit(1);`);
        git('add', '-A'); git('commit', '-qm', 'main');
        git('checkout', '-qb', 'change'); writeFileSync(join(dir, 'x'), 'x'); git('add', '-A'); git('commit', '-qm', 'change');
        git('checkout', '-q', 'main'); git('merge', '-q', '--no-ff', '--no-edit', 'change');
        const env = { ...process.env };
        for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
        const out = spawnSync(process.execPath, [WRAPPER, 'check.mjs'], { cwd: dir, encoding: 'utf8', env });
        assert.equal(out.status, 1, out.stdout + out.stderr);
        assert.match(out.stdout + out.stderr, /named no structured findings/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('anything it cannot compare stands as a failure', () => {
    assert.equal(judge(3, ['a']).status, 1, 'main crashed');
    assert.equal(judge(['a'], 3).status, 3, 'the change crashed: no problem was named');
    assert.equal(judge(3, 3).status, 3, 'two crashes are not "the same problem"');
    assert.equal(judge(['a'], ['a'], { merge: false }).status, 1, 'no merge to compare with');
});

test('every check that can fail for production is wrapped, and every wrapped check has the alarm', () => {
    const text = readdirSync('.github/workflows').filter((f) => f !== 'live-drift.yml').map(workflow).join('\n');
    const wrapped = [...text.matchAll(/only-new-problems\.mjs (scripts\/\S+\.mjs)/g)].map((m) => m[1]);
    assert.ok(wrapped.length >= 5);
    for (const check of wrapped) assert.ok(LIVE_CHECKS.includes(check), `${check} is excused on pull requests, so live-drift must run it in full`);
    for (const check of LIVE_CHECKS) {
        const bare = text.split('\n').filter((line) => !/^\s*#/.test(line) && new RegExp(`node ${check.replaceAll('.', '\\.')}\\b`).test(line));
        assert.deepEqual(bare, [], `${check} would hold every pull request for production's problem`);
        const source = readFileSync(check, 'utf8');
        assert.match(source, /emitCheckFindings/, `${check} must emit CHECK_FINDINGS_JSON`);
    }
    const drift = load(workflow('live-drift.yml'));
    assert.deepEqual((drift.on ?? drift[true]).push.branches, ['main']);
    assert.equal((drift.on ?? drift[true]).schedule, undefined, 'after every merge, never a timer');
    assert.ok(!('pull_request' in (drift.on ?? drift[true])));
});

test('no required check may ignore its own failure', () => {
    const required = JSON.parse(readFileSync(new URL('../scripts/ci/required-checks.json', import.meta.url), 'utf8'));
    const seen = new Set();
    for (const file of readdirSync('.github/workflows').filter((f) => /\.ya?ml$/.test(f))) {
        const { jobs = {} } = load(workflow(file)) ?? {};
        for (const job of Object.values(jobs)) {
            if (!required.includes(job.name)) continue;
            seen.add(job.name);
            for (const part of [job, ...[job.needs ?? []].flat().map((key) => jobs[key])]) {
                assert.ok(!part['continue-on-error'], `${job.name} cannot fail`);
                for (const [index, step] of part.steps.entries()) {
                    // A cache that cannot be read only costs time.
                    if (step.uses?.startsWith('actions/cache')) continue;
                    // A download that did not finish is asked for again by the very next
                    // step, and that one may not ignore anything.
                    if (isSecondTryOf(step, part.steps[index + 1])) continue;
                    assert.ok(!step['continue-on-error'] || /advisory|warning/i.test(step.name ?? ''), `${job.name}: "${step.name}" ignores its failure`);
                }
            }
        }
    }
    assert.deepEqual([...seen].sort(), [...required].sort());
});

test('the alarm opens once, stays while anything is wrong, and closes itself', () => {
    const results = (bad = {}) => LIVE_CHECKS.map((check) => ({ check, output: bad[check] ? 'x: missing' : 'OK', verdict: bad[check] ?? 'ok' }));
    assert.equal(decide(results(), undefined).action, 'none');
    assert.equal(decide(results(), 7).action, 'close');
    assert.equal(decide(results({ [LIVE_CHECKS[0]]: 'failing' }), undefined).action, 'open');
    const update = decide(results({ [LIVE_CHECKS[1]]: 'unknown' }), 7);
    assert.equal(update.action, 'update');
    assert.match(update.body, /Could not tell/);
    assert.throws(() => decide([], undefined), /did not run/);
    assert.equal(verdict({ status: 0, output: 'OK' }), 'ok');
    assert.equal(verdict({ status: 1, output: 'x' }), 'failing');
    assert.equal(verdict({ status: null, output: '' }), 'unknown');
    assert.equal(verdict({ status: 0, output: 'SKIPPED — SUPABASE_SERVICE_ROLE_KEY not set.' }), 'unknown', 'a skip is not a pass');
    assert.equal(verdict({
        status: 1,
        output: '(node:1) [MODULE_TYPELESS_PACKAGE_JSON] Warning: other path\nCHECK_FINDINGS_JSON:{"check":"reward-catalog-drift","findings":["micro_task_streak_day: missing"]}',
        stdout: 'CHECK_FINDINGS_JSON:{"check":"reward-catalog-drift","findings":["micro_task_streak_day: missing"]}',
    }), 'failing');
});

test('each of these runs in one required place only', () => {
    const gate = workflow('build-safety-gate.yml');
    assert.doesNotMatch(gate, /node scripts\/ci\/(only-new-problems\.mjs scripts\/ci\/)?check-phantom-tables\.mjs/, 'the required U4.2 runs it');
    assert.doesNotMatch(gate, /name: "CHECK 4: No merge conflict markers"/, 'the required No Conflict Markers runs it');
    assert.match(workflow('no-conflict-markers.yml'), /src\/ pages\/ data\/; then/);
    assert.match(gate, /node scripts\/ci\/check-reward-catalog-source\.mjs/);
    assert.match(gate, /node scripts\/ci\/only-new-problems\.mjs scripts\/check-reward-catalog-drift\.mjs/);
    assert.match(gate, /__tests__\/a-change-is-judged-on-what-it-adds\.law\.test\.mjs/);
    assert.match(gate, /node --test __tests__\/reward-catalog-source-matches-config\.law\.test\.mjs/);
    assert.match(gate, /__tests__\/the-training-review-ledger-is-not-parsed-by-webpack\.law\.test\.mjs/);
});

// Two gate checks asked for a push inside a job that only runs on pull requests.
// They read as protection for months and never ran (2026-12-24).
test('no step waits for an event its job never runs on', () => {
    const events = (condition) => [...String(condition ?? '').matchAll(/github\.event_name == '(\w+)'/g)].map((match) => match[1]);
    const dead = [];
    for (const file of readdirSync('.github/workflows').filter((f) => /\.ya?ml$/.test(f))) {
        for (const [key, job] of Object.entries(load(workflow(file))?.jobs ?? {})) {
            const ran = events(job.if);
            if (!ran.length) continue;
            for (const step of job.steps ?? []) {
                const wanted = events(step.if);
                // A step that also names another reason to run is not judged here.
                if (wanted.length && !/!=|\|\| (?!github\.event_name)/.test(step.if) && !wanted.some((event) => ran.includes(event))) dead.push(`${file} ${key}: ${step.name}`);
            }
        }
    }
    assert.deepEqual(dead, []);
});
