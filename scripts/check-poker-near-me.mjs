/**
 * Everything a Poker Near Me change can fail in CI that this machine can find in two minutes.
 * On 2027-01-01 five pushes each lost twenty minutes to a rule that one command would have
 * found: an unimported name, Title Case, a guide review, a page budget, an unpinned function.
 *
 *   npm run check:pnm             everything, before a push
 *   npm run check:pnm -- --quick  while working: types, and the tests that name a file you changed
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const tests = fs.readdirSync('__tests__').filter((file) => file.endsWith('.test.mjs') && !/postgres|^_/.test(file)
  // Starts test runs of its own, and one holds itself to a clock: neither is fair in a crowd.
  && !/a-simple-change-runs-the-tests-it-can-break|check-vercelignore-parity-batch|playwright-hosted-dependencies/.test(file));
const text = Object.fromEntries(tests.map((file) => [file, fs.readFileSync(`__tests__/${file}`, 'utf8')]));
const ours = /poker-near-me|hub\/venues|daily-tournaments|live-tables|critical-pager|supabase\/migrations|guestOffers|businessHubGuide|package\.json|search-telemetry|venue_checkins|next\.config|browser-gates|\.github\/workflows/;
// A test that reads whole folders can refuse any change, whatever it is about.
const sweeps = /readdirSync\(|ls-files|globSync/;
const files = tests.filter((file) => /pnm|near-me/.test(file) || ours.test(text[file]) || (/law/.test(file) && sweeps.test(text[file]))).map((file) => `__tests__/${file}`);
const gate = fs.readFileSync('.github/workflows/build-safety-gate.yml', 'utf8');
// These need CI's own secrets or event, and say so; they are not skipped in CI.
const remote = /message-rpc-readiness|sensitive-paths-reviewed|react-hooks-rules|migrations-applied/;
const checks = [...new Set(gate.match(/node scripts\/ci\/check-[a-z0-9-]+\.mjs/g) || [])].filter((line) => !remote.test(line)).map((line) => line.split(' '));
const shards = Array.from({ length: 4 }, (_, n) => files.filter((_file, index) => index % 4 === n));
const jobs = [
  ['npx', 'tsc', '--noEmit', '-p', '.'], ...checks,
  // Every column the code names is in the list the release keeps. A new column stopped a release
  // on 2027-01-02 because nothing here looked.
  ['node', '--test', 'scripts/ci/test-world-hub-schema-contract.mjs'],
  ...shards.map((list) => ['node', '--experimental-vm-modules', '--test', ...list]),
  // The release runs its tests in shared processes, where one test's leftovers reach the next.
  // Three tests that passed alone stopped a release there on 2027-01-02.
  ...['_test-guards-exist.test.mjs', 'shared-run/part-2.mjs', 'shared-run/part-3.mjs', 'shared-run/part-4.mjs'].map((file) => ['node', '--experimental-vm-modules', '--test',
    // One needs Linux's libfaketime and one starts test runs of its own; the release runs both.
    '--test-skip-pattern=stays tonight at|a change that breaks a rule is refused', `__tests__/${file}`]),
];

const quick = process.argv.includes('--quick');
if (quick) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const changed = [...new Set([...git('diff', '--name-only', 'origin/main'), ...git('ls-files', '--others', '--exclude-standard')])];
  const names = changed.map((file) => file.split('/').pop().replace(/\.[a-z]+$/, '')).filter((name) => name.length > 4 && name !== 'index');
  const near = files.filter((file) => changed.includes(file) || names.some((name) => text[file.slice('__tests__/'.length)].includes(name)));
  jobs.splice(0, jobs.length, ['npx', 'tsc', '--noEmit', '-p', '.'], ...Array.from({ length: 3 }, (_, n) => near.filter((_file, index) => index % 3 === n)).filter((list) => list.length).map((list) => ['node', '--experimental-vm-modules', '--test', ...list]));
  files.splice(0, files.length, ...near);
}

let failed = [];
const run = (job) => new Promise((done) => {
  const child = spawn(job[0], job.slice(1), { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SHARED_RUN_PARTS: '4', TMPDIR: fs.realpathSync(os.tmpdir()) } });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const timer = setTimeout(() => { output += '\nSTOPPED AFTER FIVE MINUTES. This is not a pass.'; child.kill(); }, 300000);
  child.on('close', (code) => {
    clearTimeout(timer);
    if (code !== 0) failed.push({ job, name: job.slice(0, 5).join(' ').slice(0, 110), output });
    done();
  });
});
const queue = [...jobs];
await Promise.all(Array.from({ length: Math.max(2, Math.min(6, os.cpus().length - 2)) }, async () => { while (queue.length) await run(queue.shift()); }));
// A busy machine fails tests that hold themselves to a clock (twice on 2027-01-02). Whatever failed in
// the crowd is run once more with the machine to itself, and only what fails again is a failure.
const crowded = failed;
failed = [];
for (const { job } of crowded) await run(job);
if (crowded.length > failed.length) console.log(`${crowded.length - failed.length} passed only when run alone: this machine is busy.`);
for (const { name, output } of failed) {
  const lines = output.split('\n');
  const named = [...new Set(lines.filter((line) => /^\s*✖ (?!failing tests)|^not ok|AssertionError/.test(line)))];
  console.log(`\nFAIL ${name}\n${(named.length ? named : lines.filter(Boolean).slice(-12)).slice(0, 15).join('\n')}`);
}
console.log(failed.length ? `\n${failed.length} of ${jobs.length} checks failed.` : `All ${jobs.length} checks passed (${files.length} test files).`);
process.exit(failed.length ? 1 : 0);
