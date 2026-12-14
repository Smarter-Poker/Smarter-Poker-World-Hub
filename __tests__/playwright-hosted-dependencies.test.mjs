import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { installHostedPlaywrightDependencies } from '../scripts/ci/install-playwright-hosted-deps.mjs';

const signedSource = 'Types: deb\nURIs: http://archive.ubuntu.com/ubuntu/\nSuites: noble noble-updates\nComponents: main universe\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n';

function fixture(t, content = signedSource) {
  const temporaryRoot = mkdtempSync(join(tmpdir(), 'playwright-deps-test-'));
  t.after(() => rmSync(temporaryRoot, { recursive: true, force: true }));
  const ubuntuSources = join(temporaryRoot, 'ubuntu.sources');
  if (content !== null) writeFileSync(ubuntuSources, content);
  return { ubuntuSources, temporaryRoot };
}

test('APT sees only the unchanged signed Ubuntu source, and only the locked dependency CLI runs as root', t => {
  const options = fixture(t);
  let directory;
  installHostedPlaywrightDependencies(['chromium', 'webkit'], { ...options, run(command, args, runOptions) {
    assert.equal(command, 'sudo');
    assert.deepEqual(args.slice(0, 2), ['--', 'env']);
    assert.equal(args[3], process.execPath);
    assert.match(args[4], /node_modules\/playwright\/cli\.js$/);
    assert.deepEqual(args.slice(5), ['install-deps', 'chromium', 'webkit']);
    assert.deepEqual(runOptions, { stdio: 'inherit' });
    const config = args[2].slice('APT_CONFIG='.length);
    directory = dirname(config);
    const sources = join(directory, 'sources');
    assert.deepEqual(readdirSync(sources), ['ubuntu.sources']);
    assert.equal(readFileSync(join(sources, 'ubuntu.sources'), 'utf8'), signedSource);
    // apt-config reads the real APT parser; it performs no network or installs.
    const apt = spawnSync('apt-config', ['shell', 'List', 'Dir::Etc::sourcelist', 'Parts', 'Dir::Etc::sourceparts'], {
      encoding: 'utf8', env: { ...process.env, APT_CONFIG: config },
    });
    assert.equal(apt.status, 0, apt.stderr);
    assert.equal(apt.stdout, `List='/dev/null'\nParts='${sources}'\n`);
    assert.doesNotMatch(readFileSync(config, 'utf8'), /Trusted|AllowInsecure|AllowUnauthenticated/i);
    return { status: 0 };
  } });
  assert.equal(existsSync(directory), false);
  assert.equal(readFileSync(options.ubuntuSources, 'utf8'), signedSource);
});

for (const [name, source] of [
  ['missing', null], ['empty', ''], ['disabled', signedSource + 'Enabled: no\n'],
  ['unsigned', signedSource.replace(/^Signed-By:.*\n/m, '')],
  ['unrelated signing key', signedSource.replace('ubuntu-archive-keyring.gpg', 'microsoft-prod.gpg')],
  ['explicit trust bypass', signedSource + 'Trusted: yes\n'],
  ['insecure archive', signedSource + 'Allow-Insecure: yes\n'],
  ['missing URI', signedSource.replace(/^URIs:.*\n/m, '')],
]) {
  test(`${name} source fails before invoking sudo and never falls back to global sources`, t => {
    const options = fixture(t, source);
    let called = false;
    assert.throws(() => installHostedPlaywrightDependencies(['webkit'], { ...options, run() { called = true; } }));
    assert.equal(called, false);
    assert.deepEqual(readdirSync(options.temporaryRoot), source === null ? [] : ['ubuntu.sources']);
  });
}

for (const result of [{ status: 100 }, { status: null, signal: 'SIGTERM' }, { error: new Error('sudo unavailable') }]) {
  test(`dependency failure ${result.status ?? result.signal ?? 'spawn'} remains fatal and cleans temporary files`, t => {
    const options = fixture(t);
    let directory;
    assert.throws(() => installHostedPlaywrightDependencies(['chromium'], { ...options, run(_command, args) {
      directory = dirname(args[2].slice('APT_CONFIG='.length));
      return result;
    } }), error => result.status === 100 ? error.exitCode === 100 : /failed|unavailable/.test(error.message));
    assert.equal(existsSync(directory), false);
    assert.deepEqual(readdirSync(options.temporaryRoot), ['ubuntu.sources']);
  });
}

test('invalid browser arguments fail before root invocation', t => {
  const options = fixture(t);
  for (const browsers of [[], ['--with-deps'], ['unknown']]) {
    assert.throws(() => installHostedPlaywrightDependencies(browsers, { ...options, run() { assert.fail('must not run'); } }), /supported/);
  }
});

test('Global Footer runs the regression before every hosted dependency install and preserves browser downloads', () => {
  const workflow = readFileSync(new URL('../.github/workflows/global-footer-e2e.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(workflow, /playwright install --with-deps/);
  const helperCalls = [...workflow.matchAll(/^\s+node scripts\/ci\/install-playwright-hosted-deps\.mjs (.+)$/gm)];
  assert.ok(helperCalls.length >= 3);
  assert.equal((workflow.match(/node --test __tests__\/playwright-hosted-dependencies\.test\.mjs/g) || []).length, helperCalls.length);
  for (const match of helperCalls) {
    const next = workflow.slice(match.index + match[0].length).trimStart().split('\n')[0];
    assert.equal(next, `npx playwright install ${match[1]}`);
  }
});
