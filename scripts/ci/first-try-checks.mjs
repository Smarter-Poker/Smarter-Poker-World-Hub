#!/usr/bin/env node
/**
 * WHAT CI WOULD REFUSE IS REFUSED BEFORE THE PUSH (2026-12-27).
 *
 * From December 24 to 27, 67 pull request runs failed on tests of this
 * repository, and in 62 of them every failing test either names a file the
 * change touched or reads a folder that holds one. The author's machine could
 * have answered in a minute; GitHub answered after ten. Eleven more runs were
 * refused for a security review nobody was asked for before the push.
 *
 *   node scripts/ci/first-try-checks.mjs            what .husky/pre-push runs
 *   node scripts/ci/first-try-checks.mjs --list     which tests it would run
 *   node scripts/ci/first-try-checks.mjs --learn    read which tests refused somebody lately (about 250
 *                                                   GitHub requests; about once a month)
 *   node scripts/ci/first-try-checks.mjs --time     time every test on this machine (about 20 minutes)
 *
 * Measured on December 27: 25 tests refused somebody on GitHub in the first day of this check, and it had
 * run 2 of them. It stopped after 60 seconds of work. Replayed with every due test, it finds all 27.
 *
 * Nothing here is asked of GitHub when somebody pushes. The record only decides
 * what goes first: a stale one catches less and refuses nothing wrongly.
 * exit 0 passed; 1 CI would refuse this; 3 could not tell.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitMessages, evaluate } from './check-sensitive-paths-reviewed.mjs';
import { rpcCallsInSource } from './lib/rpc-calls.mjs';

const RECORD = fileURLToPath(new URL('./first-try-record.json', import.meta.url));
/**
 * Seconds of one worker that a push may spend on tests. It was 60, and that was the mistake: on its
 * first day it skipped 157 to 487 tests of every push that then failed on GitHub, and 23 of the 25
 * tests that refused somebody were among them, most of them under three seconds long. A minute saved
 * here cost a whole round there. Now every test the change can have broken fits, at worst.
 */
export const LIMIT = 900;
/** A test slower than this is left to CI, unless the change edits it or it refused somebody lately. */
const SLOW = 5;
/** What starting a test file costs, and what one without a recorded time is taken to need. */
const START = 0.35;
const QUICK = 0.07;
/** Files that take longer than this are written down. */
const RECORDED_FROM = 0.15;

const NEEDS_POSTGRES = /\binitdb\b|\bPG17_BIN\b|\bPG_BIN\b/;
const ASKS_GIT = /ls-files|git grep|['"]grep['"]/;
const LISTS_A_FOLDER = new RegExp(`readdirSync\\(|\\breaddir\\(|globSync\\(|${ASKS_GIT.source}`);
/** A test that refused this many pushes lately runs on every push: what it reads could not be told from its text. */
const OFTEN = 2;
const TEST = /\.test\.m?js$/;

const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** The folders of the repository that a source names: 'a/b', or join(ROOT, 'a', 'b'). */
export function foldersNamed(root, source) {
  const folders = new Set();
  for (const [run] of source.replace(/^import .*$/gm, '').matchAll(/(?:['"`][\w./@-]+['"`]\s*,?\s*)+/g)) {
    const parts = [...run.matchAll(/['"`]([\w./@-]+)['"`]/g)].map((m) => m[1]);
    for (let i = 0; i < parts.length; i += 1) {
      for (let j = i + 1; j <= Math.min(parts.length, i + 4); j += 1) {
        const path = parts.slice(i, j).join('/').split('/').filter((part) => part && part !== '.' && part !== '..').join('/');
        if (path && !path.startsWith('node_modules') && isFolder(join(root, path))) folders.add(path);
      }
    }
  }
  return folders;
}

/** Every test the change can have broken: `{ path, own, names }`, own when the change edits the test itself, names when the test names a changed file. */
export function due(root, changed, refusals = {}) {
  const found = [];
  for (const dir of ['__tests__', 'tests']) {
    if (!isFolder(join(root, dir))) continue;
    for (const name of readdirSync(join(root, dir)).sort()) {
      const path = `${dir}/${name}`;
      if (!TEST.test(name) || name.startsWith('_test-guards-exist')) continue;
      const source = readFileSync(join(root, path), 'utf8');
      // A test often lists its folder, or starts its database, through a helper or a script it names.
      let all = source;
      for (const [, folder, file] of source.matchAll(/(helpers|scripts(?:\/ci)?)\/([\w-]+\.[mc]?js)/g)) {
        const helper = join(root, folder === 'helpers' ? '__tests__/helpers' : folder, file);
        if (existsSync(helper)) all += `\n${readFileSync(helper, 'utf8')}`;
      }
      if (NEEDS_POSTGRES.test(all)) continue;
      const own = changed.includes(path);
      const names = changed.some((file) => source.includes(file));
      if (own || names || refusals[path] >= OFTEN) {
        found.push({ path, own, names });
        continue;
      }
      if (!LISTS_A_FOLDER.test(all)) continue;
      const folders = [...foldersNamed(root, all)];
      // `git ls-files` with no folder named reads the whole repository.
      if (folders.length ? changed.some((file) => folders.some((folder) => file.startsWith(`${folder}/`))) : ASKS_GIT.test(all)) found.push({ path, own, names });
    }
  }
  return found;
}

/**
 * Database functions this change starts to call and no file here creates. GitHub refuses the call of
 * a function production does not have, ten minutes after the push; on December 27 a shop change sat
 * failed for 45 minutes because its other half was still open in Club Arena.
 */
export function newDatabaseCalls(root, base, changed) {
  const show = (file) => spawnSync('git', ['show', `${base}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout ?? '';
  const calls = (source) => new Set(rpcCallsInSource(source).map(({ name }) => name));
  const added = new Set();
  for (const file of changed.filter((path) => /^(?:pages\/api|src|server)\/.*\.[mc]?[jt]sx?$/.test(path) && existsSync(join(root, path)))) {
    const before = calls(show(file));
    for (const name of calls(readFileSync(join(root, file), 'utf8'))) if (!before.has(name)) added.add(name);
  }
  const known = (name, where, ...folders) => spawnSync('git', ['grep', '-qw', name, where, '--', ...folders], { cwd: root }).status === 0;
  return [...added].filter((name) => !known(name, base, 'pages', 'src', 'server') && !known(name, 'HEAD', 'supabase/migrations')).sort();
}

export const readRecord = () => JSON.parse(readFileSync(RECORD, 'utf8'));

const cost = (path, seconds) => START + (seconds[path] ?? QUICK);

/** `{ run, left }`: the tests that fit the limit. The change's own go first, then those that refused
 * somebody lately, then those that name a changed file, then the quick ones. */
export function pick(tests, { refusals = {}, seconds = {} } = readRecord(), limit = LIMIT) {
  const order = [...tests].sort(
    (a, b) => b.own - a.own || (refusals[b.path] ?? 0) - (refusals[a.path] ?? 0) || Boolean(b.names) - Boolean(a.names) || cost(a.path, seconds) - cost(b.path, seconds) || (a.path < b.path ? -1 : 1)
  );
  const run = [];
  let spent = 0;
  for (const { path, own } of order) {
    const needs = cost(path, seconds);
    if (spent + needs > limit || (needs > SLOW && !own && !refusals[path])) continue;
    spent += needs;
    run.push(path);
  }
  return { run, left: tests.length - run.length };
}

/** A hook runs with git's own variables set; a test that makes a repository of its own must not see them. */
const cleanEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_') && name !== 'NODE_TEST_CONTEXT')), PROMO_SIGNUP_SECRET: 'test-only' });
const FLAGS = ['--experimental-vm-modules', '--experimental-test-module-mocks', '--test', `--test-concurrency=${Math.min(6, availableParallelism())}`];

/** `{ failed, output, times }` of real test files. A file that never reported counts as failed. */
export function runTests(root, files) {
  if (!files.length) return { failed: [], output: '', times: {} };
  const folder = mkdtempSync(join(tmpdir(), 'first-try-'));
  try {
    const answers = join(folder, 'answers');
    writeFileSync(answers, '');
    const reporter = join(folder, 'reporter.mjs');
    writeFileSync(
      reporter,
      `import { appendFileSync } from 'node:fs';
export default async function* (events) {
  for await (const { type, data } of events) {
    if (type === 'test:summary' && data.file) appendFileSync(${JSON.stringify(answers)}, JSON.stringify([data.file, data.success, data.duration_ms / 1000]) + '\\n');
    if (type === 'test:fail' && data.details?.error?.failureType !== 'subtestsFailed') yield data.name + '\\n  ' + String(data.details?.error?.cause?.message ?? data.details?.error?.message).split('\\n').slice(0, 12).join('\\n  ') + '\\n\\n';
  }
}
`
    );
    const run = spawnSync(process.execPath, [...FLAGS, `--test-reporter=${reporter}`, ...files], { cwd: root, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 28 });
    const answered = new Map(readFileSync(answers, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).map(([file, ...answer]) => [file, answer]));
    const answer = (file) => answered.get(resolve(root, file)) ?? [false, 0];
    return { failed: files.filter((file) => !answer(file)[0]), output: `${run.stdout}${answered.size ? '' : run.stderr}`, times: Object.fromEntries(files.map((file) => [file, answer(file)[1]])) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** Which of these already fail without the change: this machine lacks something, or main is broken. */
function failedBefore(root, base, files) {
  const there = files.filter((file) => spawnSync('git', ['cat-file', '-e', `${base}:${file}`], { cwd: root }).status === 0);
  if (!there.length) return [];
  const folder = mkdtempSync(join(tmpdir(), 'before-this-change-'));
  const tree = join(folder, 'main');
  try {
    git(root, 'worktree', 'add', '--detach', '--force', tree, base);
    if (existsSync(join(root, 'node_modules'))) symlinkSync(resolve(root, 'node_modules'), join(tree, 'node_modules'));
    return runTests(tree, there).failed;
  } catch {
    return []; // No comparison, no excuse: the refusal stands.
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: root });
    rmSync(folder, { recursive: true, force: true });
  }
}

export function main(root, { list = false } = {}) {
  const base = git(root, 'merge-base', 'origin/main', 'HEAD');
  const changed = git(root, 'diff', '--name-only', '--no-renames', base, 'HEAD').split('\n').filter(Boolean);
  const { run, left } = pick(due(root, changed, readRecord().refusals));
  if (list) {
    console.log(run.join('\n'));
    console.log(`# ${left} more are left to CI`);
    return 0;
  }
  let refused = false;
  const review = evaluate({ files: changed, body: '', commits: commitMessages('origin/main', 'HEAD'), codeowners: readFileSync(join(root, '.github/CODEOWNERS'), 'utf8') });
  if (review.verdict === 'unknown') throw new Error(review.why);
  if (review.verdict === 'fail') {
    refused = true;
    console.error(
      `[first try] This push touches ${review.hits.slice(0, 4).map((hit) => hit.file).join(', ')}, and no commit says what was checked.\n` +
        '  Add it to a commit message (a new commit will do), in one paragraph:\n' +
        '    Security review: who can call the changed code, what it can move or expose, and which test proves the refusal.\n'
    );
  }
  const unknown = newDatabaseCalls(root, base, changed);
  if (unknown.length) console.error(`[first try] New here: this push calls ${unknown.join(', ')} in the database. If production does not have ${unknown.length > 1 ? 'them' : 'it'} yet, GitHub will refuse this change. Merge the change that installs ${unknown.length > 1 ? 'them' : 'it'} first, then push.`);
  const started = Date.now();
  let { failed, output } = runTests(root, run);
  // Asked once more, with nothing beside them: a busy machine must not refuse a push.
  if (failed.length) ({ failed, output } = runTests(root, failed));
  const before = failed.length ? failedBefore(root, base, failed) : [];
  const ours = failed.filter((file) => !before.includes(file));
  if (before.length) console.error(`[first try] These fail here without your change too, so they do not stop it: ${before.join(', ')}`);
  if (ours.length) {
    refused = true;
    console.error(`${output}\n[first try] CI would refuse this push. Run it again with:\n  node ${FLAGS.slice(0, 3).join(' ')} ${ours.join(' ')}\n`);
  }
  console.log(`[first try] ${run.length} tests that read what you changed ran in ${Math.round((Date.now() - started) / 1000)} seconds; ${ours.length} refuse it.${left ? ` ${left} more did not fit the time limit and are left to CI.` : ''}`);
  return refused ? 1 : 0;
}

/** The test files that failed, from the log of one CI job. */
export function refusedIn(log) {
  // eslint-disable-next-line no-control-regex
  const text = log.replace(/\u001b\[[0-9;]*m/g, '');
  const at = text.search(/Failed tests:|failing tests:/i);
  if (at < 0) return [];
  return [...new Set([...text.slice(at).matchAll(/\b((?:__tests__|tests)\/[\w./-]+\.test\.m?js):\d+/g)].map((m) => m[1]))].filter((path) => !path.includes('_test-guards-exist'));
}

function learn() {
  const gh = (path) => execFileSync('gh', ['api', `repos/Smarter-Poker/Smarter-Poker-World-Hub/${path}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const refusals = {};
  const { workflow_runs: runs } = JSON.parse(gh('actions/workflows/build-safety-gate.yml/runs?event=pull_request&status=failure&per_page=100'));
  for (const run of runs) {
    const refused = new Set();
    for (const job of JSON.parse(gh(`actions/runs/${run.id}/jobs?per_page=100`)).jobs) {
      if (job.conclusion === 'failure' && /^Safety: (?!PostgreSQL)|^TypeScript Check$/.test(job.name)) for (const path of refusedIn(gh(`actions/jobs/${job.id}/logs`))) refused.add(path);
    }
    for (const path of refused) refusals[path] = (refusals[path] ?? 0) + 1;
  }
  write({ refusals });
  console.log(`${Object.keys(refusals).length} tests refused somebody in the last ${runs.length} failed runs.`);
}

function time(root) {
  const all = ['__tests__', 'tests'].flatMap((dir) => readdirSync(join(root, dir)).filter((name) => TEST.test(name) && !name.startsWith('_test-guards-exist')).map((name) => `${dir}/${name}`));
  const seconds = {};
  for (const [path, taken] of Object.entries(runTests(root, all).times)) if (taken >= RECORDED_FROM) seconds[path] = Math.round(taken * 10) / 10;
  write({ seconds });
  console.log(`${Object.keys(seconds).length} of ${all.length} tests take ${RECORDED_FROM} seconds or more.`);
}

function write(part) {
  const sorted = Object.fromEntries(Object.entries(part).map(([key, value]) => [key, Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))]));
  writeFileSync(RECORD, `${JSON.stringify({ ...readRecord(), ...sorted, read: new Date().toISOString().slice(0, 10) }, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--learn')) learn();
    else if (process.argv.includes('--time')) time(process.cwd());
    else process.exitCode = main(process.cwd(), { list: process.argv.includes('--list') });
  } catch (error) {
    console.error(`[first try] COULD NOT TELL: ${error.message}`);
    process.exitCode = 3;
  }
}
