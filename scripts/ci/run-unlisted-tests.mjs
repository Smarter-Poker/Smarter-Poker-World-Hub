/**
 * Runs every test of this repository that no pull request would otherwise run.
 *
 * On 2026-12-22, 932 of this repository's test files were run by nothing. The
 * gate lists its tests by hand, so a law could be written, merged with its fix
 * and never run again; the referral bug that placed agents' players under the
 * club owner was pinned by one of them. A test nobody runs protects nothing.
 *
 * The set is what is left over, so a new test cannot be forgotten: list it in a
 * workflow, or it runs here.
 *
 * NAMED IS NOT RUN (2026-12-28, issue 1312). A test counted as listed when any
 * workflow or npm script named it, also one that starts by hand or never, and
 * what the shared run and the build command start was not counted at all: a
 * thousand files ran there and again here, five minutes of every deciding pull
 * request. A test is listed now when a step that every such pull request runs
 * starts it. The tests beside the code in src and scripts and the Python ones
 * are in the set; two of the Python ones had failed unseen since December 26.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yaml from 'js-yaml';
import { referralSignupTests } from './run-referral-signup-tests.mjs';
import { buildHalves } from './run-build-half.mjs';
import { sharedRunSpecifiers } from '../../__tests__/helpers/shared-run-loader.mjs';
import { testFiles } from './test-files.mjs';

const ROOT = new URL('../../', import.meta.url);
const CWD = fileURLToPath(ROOT);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

/** Run by something else, or by nobody for the reason given. */
const NOT_HERE = new Map([
    ['tests/orb4-concurrency.test.js', 'attacks a running server named by TEST_URL'],
    ['tests/orb4-red-team.test.js', 'attacks a running server named by TEST_URL'],
    ['tests/orb7_red_team.test.mjs', 'attacks a running server named by TEST_URL'],
    ['scripts/nash-pushfold/', 'solver research: numpy and an equity table made on a solver PC'],
    ['scripts/horse-solver-v31/context-repair/', 'solver research: numpy, joblib and fitted models of a solver PC'],
    ['scripts/test_home_games_membership_migration.py', 'its PostgreSQL case is home-games-owner-consistency-postgres'],
]);
const notHere = (path) => [...NOT_HERE.keys()].some((key) => (key.endsWith('/') ? path.startsWith(key) : path === key));

/** Starts its own PostgreSQL 17, which only the PostgreSQL job has. */
const needsPostgres = (source) => /\binitdb\b|\bPG17_BIN\b|\bPG_BIN\b/.test(source);

const startsOnEveryPullRequest = ({ on }) => {
    if (typeof on === 'string' || Array.isArray(on)) return [on].flat().includes('pull_request');
    // With a paths filter it runs for some changes only, and a test can read a file the filter does not name.
    return Object.hasOwn(on ?? {}, 'pull_request') && !on.pull_request?.paths;
};
/** `github.event_name == 'workflow_dispatch' && ...` and its like never meet a pull request. */
const neverMeetsOne = (condition) => /^(?:\$\{\{ *)?github\.event_name == '(?!pull_request)/.test(String(condition ?? '')) && !condition.includes("'pull_request'");

/** Everything a pull request that decides something runs, with what npm, the build and the shared run start written out. */
export function pullRequestCommands(workflows, scripts) {
    const written = new Set();
    const withScripts = (text) => [text, ...[...text.matchAll(/npm run (?:-s |--silent )?([\w:.-]+)/g)]
        .flatMap(([, name]) => [`pre${name}`, name, `post${name}`])
        .filter((name) => scripts[name] && !written.has(name) && written.add(name)).map((name) => withScripts(scripts[name]))].join('\n');
    const steps = workflows.map((text) => yaml.load(text)).filter(startsOnEveryPullRequest)
        .flatMap(({ jobs }) => Object.values(jobs)).filter((job) => !neverMeetsOne(job.if))
        .flatMap((job) => job.steps ?? []).filter((step) => !neverMeetsOne(step.if))
        .map((step) => step.run ?? '').join('\n').replace(/^\s*#.*$/gm, '');
    return withScripts([
        steps,
        ...(steps.includes('run-build-half.mjs contracts') ? buildHalves(scripts).contracts : []),
        ...(steps.includes('_test-guards-exist.test.mjs') ? sharedRunSpecifiers() : []),
        ...(steps.includes('run-referral-signup-tests.mjs') ? referralSignupTests() : []),
    ].join('\n'));
}

const workflowTexts = () => readdirSync(new URL('.github/workflows/', ROOT)).filter((f) => /\.ya?ml$/.test(f)).map((f) => read(`.github/workflows/${f}`));
const pythonTests = () => spawnSync('git', ['ls-files', '__tests__/test_*.py', 'tests/test_*.py', 'scripts/test_*.py', 'scripts/**/test_*.py'], { cwd: CWD, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);

export function unlistedTests(commands = pullRequestCommands(workflowTexts(), JSON.parse(read('package.json')).scripts)) {
    const names = new Set(commands.match(/[\w.-]+\.test\.m?js/g));
    const globs = [...commands.matchAll(/\b((?:__tests__|tests)\/[\w./-]*\*[\w.*/-]*)/g)]
        .map((m) => new RegExp(`^${m[1].replace(/\./g, '\\.').replace(/\*+/g, '.*')}$`));
    const files = testFiles(CWD);
    const left = files.filter((f) => !notHere(f) && !names.has(f.split('/').pop()) && !globs.some((g) => g.test(f)));
    const postgres = left.filter((f) => needsPostgres(read(f)));
    // A Python test may be started by a step, or by a test here that starts Python.
    const said = [commands, ...files.map(read).filter((source) => /python3|PYTHON/.test(source))].join('\n');
    const python = pythonTests().filter((f) => !notHere(f) && !new RegExp(`\\b${f.split('/').pop().slice(0, -3)}\\b`).test(said));
    return { run: left.filter((f) => !postgres.includes(f)), postgres, python };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const { run, postgres, python } = unlistedTests();
    if (process.argv.includes('--list')) {
        console.log([...run, ...python].join('\n'));
        console.log(`# ${run.length + python.length} run here, ${postgres.length} need PostgreSQL 17:\n# ${postgres.join('\n# ')}`);
    } else {
        console.log(`Running ${run.length + python.length} test files that no other step runs${postgres.length ? ` (${postgres.length} need PostgreSQL 17 and are not run here)` : ''}`);
        const node = spawnSync(process.execPath, ['--experimental-vm-modules', '--experimental-test-module-mocks', '--test',
            '--test-reporter=dot', '--test-reporter-destination=stdout',
            '--test-reporter=./scripts/ci/name-the-failing-test.mjs', '--test-reporter-destination=stdout',
            `--test-concurrency=${availableParallelism()}`, ...run],
        { stdio: 'inherit', cwd: CWD, env: { ...process.env, PROMO_SIGNUP_SECRET: 'test-only' } });
        let failed = node.status !== 0;
        for (const file of python) {
            const at = file.lastIndexOf('/');
            const done = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', file.slice(0, at), '-p', file.slice(at + 1)], { stdio: 'inherit', cwd: CWD });
            if (done.status !== 0) {
                failed = true;
                console.log(`::error file=${file}::This Python test failed. Its output is above.`);
            }
        }
        process.exitCode = failed ? 1 : 0;
    }
}
