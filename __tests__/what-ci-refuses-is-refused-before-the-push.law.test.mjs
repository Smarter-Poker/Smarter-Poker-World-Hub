// WHAT CI WOULD REFUSE IS REFUSED BEFORE THE PUSH (2026-12-27).
//
// From December 24 to 27, 67 pull request runs failed on this repository's own
// tests. In 62 every failing test named a changed file or read a folder that held
// one, so the author's machine could have said so. The hook ran a fixed handful.
// Real git repositories and real test files are used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { due, LIMIT, newDatabaseCalls, pick, readRecord, runTests } from '../scripts/ci/first-try-checks.mjs';
import { evaluate } from '../scripts/ci/check-sensitive-paths-reviewed.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const env = { PATH: process.env.PATH, HOME: tmpdir(), GIT_CONFIG_NOSYSTEM: '1' };

/** A repository whose origin/main holds `files`, with `change` committed on top. */
function repository(files, change, message, use) {
    const folder = mkdtempSync(join(tmpdir(), 'first-try-law-'));
    const root = join(folder, 'work');
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const put = (all) => {
        for (const [path, text] of Object.entries(all)) {
            mkdirSync(dirname(join(root, path)), { recursive: true });
            writeFileSync(join(root, path), text);
        }
        git('add', '-A');
    };
    try {
        mkdirSync(root);
        git('init', '-q', '-b', 'main');
        put(files);
        git('commit', '-qm', 'before');
        git('update-ref', 'refs/remotes/origin/main', 'HEAD');
        put(change);
        git('commit', '-qm', message);
        return use(root, git);
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

const rule = (body) => `import test from 'node:test';\nimport { readFileSync, readdirSync } from 'node:fs';\nimport { join } from 'node:path';\ntest('rule', () => { ${body} });\n`;
const files = {
    'src/pages/a.js': 'good',
    'src/pages/b.js': 'good',
    'docs/a.md': '',
    '.github/CODEOWNERS': '/supabase/migrations/ @x\n',
    '__tests__/names.test.mjs': rule("if (readFileSync('src/pages/a.js', 'utf8') !== 'good') throw new Error('a is not good');"),
    '__tests__/lists.test.mjs': rule("for (const f of readdirSync(join('src', 'pages'))) if (readFileSync('src/pages/' + f, 'utf8') === 'bad') throw new Error(f + ' is bad');"),
    '__tests__/other.test.mjs': rule("readdirSync('docs');"),
    '__tests__/always-fails.test.mjs': rule("readdirSync('src/pages'); throw new Error('this machine has no such tool');"),
    '__tests__/needs-postgres.test.mjs': "// init" + "db\nreaddirSync('src/pages')",
};
const push = (root) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(ROOT, 'scripts/ci/first-try-checks.mjs')], { cwd: root, encoding: 'utf8', env: { ...env, GIT_DIR: undefined } });
    return { status, said: stdout + stderr };
};

test('the tests a change can break are those that name its files or list their folder', () =>
    repository(files, { 'docs/a.md': 'x' }, 'docs', (root) => {
        const found = (path) => due(root, [path]).map((entry) => entry.path);
        assert.deepEqual(found('src/pages/a.js'), ['__tests__/always-fails.test.mjs', '__tests__/lists.test.mjs', '__tests__/names.test.mjs']);
        assert.deepEqual(found('docs/a.md'), ['__tests__/other.test.mjs']);
        assert.deepEqual(due(root, ['__tests__/names.test.mjs']), [{ path: '__tests__/names.test.mjs', own: true, names: false }], 'a changed test runs itself');
    }));

test('a change that breaks a rule is refused, and what already failed here never refuses it', () => {
    repository(files, { 'src/pages/b.js': 'bad' }, 'break it', (root, git) => {
        const { status, said } = push(root);
        assert.equal(status, 1, said);
        assert.match(said, /b\.js is bad/);
        assert.match(said, /fail here without your change too[^\n]*always-fails/);
        assert.match(said, /; 1 refuse it/);
        assert.equal(git('worktree', 'list').trim().split('\n').length, 1, 'the comparison is cleaned up');
    });
    repository(files, { 'src/pages/b.js': 'fine' }, 'leave it whole', (root) => assert.equal(push(root).status, 0));
});

test('no origin/main to compare with is could not tell, never a pass', () =>
    repository(files, { 'docs/a.md': 'x' }, 'docs', (root, git) => {
        git('update-ref', '-d', 'refs/remotes/origin/main');
        assert.equal(push(root).status, 3);
    }));

test('the security review is asked for before the push, and may stand in any commit', () => {
    const review = 'Security review: only the server role may call it, and the refusal test proves a player cannot.';
    const change = { 'supabase/migrations/1_a.sql': 'select 1;' };
    repository(files, change, 'add a function', (root, git) => {
        const { status, said } = push(root);
        assert.equal(status, 1);
        assert.match(said, /supabase\/migrations\/1_a\.sql, and no commit says what was checked/);
        git('commit', '-q', '--allow-empty', '-m', 'say it', '-m', review);
        assert.equal(push(root).status, 0);
    });
    const ask = (body, commits) => evaluate({ files: Object.keys(change), body, commits, codeowners: files['.github/CODEOWNERS'] }).verdict;
    assert.equal(ask('', ['first', `second\n\n${review}`]), 'pass');
    assert.equal(ask(review, []), 'pass');
    assert.equal(ask('', ['Security review: none']), 'fail');
    assert.match(read('scripts/ci/check-sensitive-paths-reviewed.mjs'), /commits = commitMessages\(PR_BASE_SHA, PR_HEAD_SHA\)/, 'the hosted check reads the commits too');
});

test('a test that cannot load, or ends without an answer, has failed', () => {
    const folder = mkdtempSync(join(tmpdir(), 'no-answer-'));
    try {
        const all = { 'ok.test.mjs': rule(''), 'load.test.mjs': 'throw new Error("cannot load")', 'gone.test.mjs': 'process.kill(process.pid, "SIGKILL")' };
        for (const [name, text] of Object.entries(all)) writeFileSync(join(folder, name), text);
        assert.deepEqual(runTests(folder, Object.keys(all)).failed, ['load.test.mjs', 'gone.test.mjs']);
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
});

test('the limit holds, the change\'s own tests go first, and what is left is counted', () => {
    const tests = [{ path: 'tests/slow.test.mjs', own: false }, { path: 'tests/quick.test.mjs', own: false }, { path: 'tests/mine.test.mjs', own: true }];
    const record = { seconds: { 'tests/slow.test.mjs': 4, 'tests/mine.test.mjs': 9 } };
    assert.deepEqual(pick(tests, record, 12), { run: ['tests/mine.test.mjs', 'tests/quick.test.mjs'], left: 1 });
    assert.equal(pick(tests, record, 60).left, 0);
    assert.equal(pick(tests, { seconds: { 'tests/slow.test.mjs': 30 } }, 60).left, 1, 'one slow rule never takes the time of dozens');
});

// It was 60 seconds for one day. In that day it left out 23 of the 25 tests that then refused somebody
// on GitHub, and each of those pushes went round again (100 minutes instead of 15).
test('nothing a change can break is left out to save a minute', () => {
    const record = readRecord();
    const every = due(ROOT, ['pages/index.js', 'src/lib/x.js', 'supabase/migrations/1_a.sql', '__tests__/x.test.mjs', 'scripts/ci/x.mjs', 'public/x', 'docs/x.md'], record.refusals);
    assert.ok(every.length > 300, `${every.length} tests are due`);
    const { run } = pick(every, record);
    const missing = every.map(({ path }) => path).filter((path) => !run.includes(path));
    assert.deepEqual(missing.filter((path) => (record.seconds[path] ?? 0) + 0.35 <= 5 || record.refusals[path]), []);
});

test('a rule that searches with git, and one that refused twice, are never missed', () => {
    const tests = {
        '__tests__/greps.test.mjs': "import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['grep', '-l', 'x', '--', 'src/']);",
        '__tests__/hidden.test.mjs': 'export {};',
    };
    repository({ 'src/a.js': '', ...tests }, { 'src/a.js': 'x' }, 'change', (root) => {
        const found = (refusals) => due(root, ['src/a.js'], refusals).map(({ path }) => path);
        assert.deepEqual(found({}), ['__tests__/greps.test.mjs']);
        assert.deepEqual(found({ '__tests__/hidden.test.mjs': 2 }), ['__tests__/greps.test.mjs', '__tests__/hidden.test.mjs']);
    });
    const real = due(ROOT, ['src/lib/x.js']).map(({ path }) => path);
    assert.ok(real.includes('__tests__/every-worldhub-alert-producer-has-a-resolver.law.test.mjs'));
});

test('a database function nobody has called before is named before the push', () => {
    const before = { 'src/a.js': "db.rpc('old_one');", '.github/CODEOWNERS': '/pages/ @x\n' };
    repository(before, { 'src/a.js': "db.rpc('old_one'); db.rpc('half_elsewhere'); db.rpc('made_here'); // db.rpc('only_said')", 'supabase/migrations/1_a.sql': 'create function made_here()' }, 'call', (root) => {
        assert.deepEqual(newDatabaseCalls(root, 'HEAD~1', ['src/a.js']), ['half_elsewhere']);
        assert.match(push(root).said, /this push calls half_elsewhere in the database/);
    });
});

test('the hook runs it and stops the push on its refusal', () => {
    const hook = read('.husky/pre-push');
    assert.match(hook, /^node "\$ROOT\/scripts\/ci\/first-try-checks\.mjs" \|\| FAIL=1$/m);
    assert.match(hook, /^exit \$FAIL$/m);
});

test('the push helper wires the hooks in, and refuses a tree that has none', () => {
    const helper = read('scripts/agent-push.sh');
    const wire = helper.slice(helper.indexOf('if [[ "$(git config core.hooksPath'), helper.indexOf('git fetch origin main --quiet'));
    const refuse = helper.slice(helper.indexOf('if [[ "$(git rev-parse --git-path hooks/pre-push)"'), helper.indexOf('for f in "${FILES[@]}"; do\n  mkdir -p "$(dirname "$f")"\n  cp -a "$SNAP_DIR'));
    assert.ok(wire.length > 50 && refuse.length > 50);
    assert.ok(helper.indexOf(refuse) < helper.indexOf('git push -u'));
    const folder = mkdtempSync(join(tmpdir(), 'no-hooks-'));
    const run = (script) => spawnSync('bash', ['-c', script], { cwd: folder, env, encoding: 'utf8' });
    try {
        run('git init -q');
        assert.equal(run(refuse).status, 2, 'no hook at all');
        mkdirSync(join(folder, '.husky'));
        cpSync(join(ROOT, '.husky/pre-push'), join(folder, '.husky/pre-push'));
        chmodSync(join(folder, '.husky/pre-push'), 0o755);
        assert.equal(run(refuse).status, 2, 'the file is there and git would not run it');
        assert.match(run(wire).stdout, /they are now/);
        assert.equal(run(refuse).status, 0);
        assert.equal(run(wire).stdout, '', 'nothing to say the second time');
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
});
