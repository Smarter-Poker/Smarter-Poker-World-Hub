import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const hookUrl = new URL('../scripts/hooks/pre-push-js-safety.sh', import.meta.url);

test('a push never checks out a second copy of the site, and never touches the shared stash', async () => {
  const hook = await readFile(hookUrl, 'utf8');
  assert.doesNotMatch(hook, /^\s*git stash\b/m);
  assert.doesNotMatch(hook, /worktree add|\btsc\b.*--noEmit --skip/);
});

// Execute the maintained guard against actual isolated Git candidates. Git
// variables exported by a parent hook must never redirect fixture operations.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtureEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !key.startsWith('GIT_') && !['NODE_PATH', 'NODE_OPTIONS'].includes(key)));
function candidateFixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'hub-push-candidate-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, env: fixtureEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'candidate');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  const commit = (name, source) => {
    writeFileSync(join(cwd, name), source);
    git('add', '--', name);
    git('commit', '-m', 'fixture');
  };
  commit('README.md', 'base\n');
  const base = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', base);
  const run = (input = '') => spawnSync('bash', [fileURLToPath(hookUrl)], {
    cwd, env: fixtureEnv, input, encoding: 'utf8', timeout: 10000,
  });
  return { cwd, git, commit, run, base };
}

test('a missing Babel parser blocks an application change older than five commits', (t) => {
  const f = candidateFixture(t);
  f.commit('page.jsx', 'export default () => <main />;\n');
  for (let i = 0; i < 6; i++) f.commit('notes.md', `note ${i}\n`);
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /PUSH BLOCKED:.*@babel\/parser is unavailable/);
});

test('ordinary documentation needs no application parser', (t) => {
  const f = candidateFixture(t);
  f.commit('notes.md', 'documentation only\n');
  const result = f.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /No JS\/TS files changed/);
});

test('a different pushed revision cannot borrow current checkout evidence', (t) => {
  const f = candidateFixture(t);
  f.commit('notes.md', 'new candidate\n');
  const result = f.run(`refs/heads/old ${f.base} refs/heads/old ${'0'.repeat(40)}\n`);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /check each pushed revision in its own checkout/);
});

test('uncommitted tracked bytes cannot qualify the committed candidate', (t) => {
  const f = candidateFixture(t);
  writeFileSync(join(f.cwd, 'README.md'), 'different working bytes\n');
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /commit tracked changes/);
});


test('deleted source still enters candidate verification instead of an empty-change pass', (t) => {
  const f = candidateFixture(t);
  f.commit('deleted.js', 'export const value = 1;\n');
  f.git('update-ref', 'refs/remotes/origin/main', f.git('rev-parse', 'HEAD'));
  f.git('rm', 'deleted.js');
  f.git('commit', '-m', 'remove source');
  const result = f.run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /PUSH BLOCKED:.*@babel\/parser is unavailable/);
});

test('auth routes are checked in the pushed revision even in a sparse checkout', async (t) => {
  const f = candidateFixture(t);
  const hook = await readFile(hookUrl, 'utf8');
  const guard = hook.slice(hook.indexOf('AUTH_CRITICAL_FILES='), hook.indexOf('# 6b'));
  assert.match(guard, /pages\/auth\/signup.js/);
  const paths = guard.match(/^pages\/.*\.js$/gm);
  for (const file of paths) {
    mkdirSync(join(f.cwd, file, '..'), { recursive: true });
    writeFileSync(join(f.cwd, file), 'export default function Page() {}');
  }
  f.git('add', 'pages');
  f.git('commit', '-m', 'auth routes');
  const good = f.git('rev-parse', 'HEAD');
  f.git('rm', 'pages/auth/signup.js');
  f.git('commit', '-m', 'missing signup');
  f.git('sparse-checkout', 'set', '--cone', 'docs');
  const check = (sha) => spawnSync('bash', ['-c', 'ERRORS=0\n' + guard + '\nexit "$ERRORS"'], {
    cwd: f.cwd, env: { ...fixtureEnv, CANDIDATE: sha }, encoding: 'utf8',
  });
  assert.equal(check(good).status, 0);
  const broken = check(f.git('rev-parse', 'HEAD'));
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /signup.js/);
});
