/**
 * Runs every test in __tests__ and tests that no workflow or npm script runs.
 *
 * On 2026-12-22, 932 of this repository's test files were run by nothing. The
 * gate lists its tests by hand, so a law could be written, merged with its fix
 * and never run again; the referral bug that placed agents' players under the
 * club owner was pinned by one of them. A test nobody runs protects nothing.
 *
 * The set is what is left over, so a new test cannot be forgotten: list it in a
 * workflow, or it runs here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { referralSignupTests } from './run-referral-signup-tests.mjs';

const ROOT = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

/** Attack a running server named by TEST_URL; they prove nothing without one. */
const NEEDS_SERVER = new Set(['tests/orb4-concurrency.test.js', 'tests/orb4-red-team.test.js', 'tests/orb7_red_team.test.mjs']);

/** Starts its own PostgreSQL 17, which this job does not have. */
const needsPostgres = (source) => /\binitdb\b|\bPG17_BIN\b|\bPG_BIN\b/.test(source);

export function unlistedTests() {
    const commands = [
        ...readdirSync(new URL('.github/workflows/', ROOT)).filter((f) => /\.ya?ml$/.test(f))
            .map((f) => read(`.github/workflows/${f}`)),
        JSON.stringify(JSON.parse(read('package.json')).scripts),
    ].join('\n').replace(/^\s*#.*$/gm, '');
    const globs = [...commands.matchAll(/\b((?:__tests__|tests)\/[\w./-]*\*[\w.*/-]*)/g)]
        .map((m) => new RegExp(`^${m[1].replace(/\./g, '\\.').replace(/\*+/g, '.*')}$`));
    const elsewhere = new Set([...NEEDS_SERVER, ...referralSignupTests().map((f) => `__tests__/${f}`)]);
    const left = ['__tests__', 'tests']
        .flatMap((dir) => readdirSync(new URL(`${dir}/`, ROOT)).sort().map((f) => `${dir}/${f}`))
        .filter((f) => /\.test\.m?js$/.test(f) && !elsewhere.has(f))
        .filter((f) => !commands.includes(f.split('/')[1]) && !globs.some((g) => g.test(f)));
    const postgres = left.filter((f) => needsPostgres(read(f)));
    return { run: left.filter((f) => !postgres.includes(f)), postgres };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const { run, postgres } = unlistedTests();
    if (process.argv.includes('--list')) {
        console.log(run.join('\n'));
        console.log(`# ${run.length} run here, ${postgres.length} need PostgreSQL 17:\n# ${postgres.join('\n# ')}`);
        process.exit(0);
    }
    console.log(`Running ${run.length} test files no workflow lists (${postgres.length} need PostgreSQL 17 and are not run here)`);
    const done = spawnSync(process.execPath, ['--experimental-vm-modules', '--experimental-test-module-mocks', '--test',
        '--test-reporter=dot', '--test-reporter-destination=stdout',
        '--test-reporter=./scripts/ci/name-the-failing-test.mjs', '--test-reporter-destination=stdout',
        `--test-concurrency=${availableParallelism()}`, ...run],
    { stdio: 'inherit', cwd: fileURLToPath(ROOT), env: { ...process.env, PROMO_SIGNUP_SECRET: 'test-only' } });
    process.exit(done.status ?? 1);
}
