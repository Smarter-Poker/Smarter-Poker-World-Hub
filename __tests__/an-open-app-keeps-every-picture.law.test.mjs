/** A renamed picture took the icons off every open phone (2027-01-01). See scripts/ci/check-open-app-pictures.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stillInUse } from '../scripts/ci/check-open-app-pictures.mjs';

const script = fileURLToPath(new URL('../scripts/ci/check-open-app-pictures.mjs', import.meta.url));

test('a picture in use, by its name or by a name built in code, is found', () => {
  const code = ["url('/images/a/one.webp')", '`/images/icons-v2/${name}.webp`'].join('\n');
  const names = (text) => code.includes(text);
  assert.deepEqual(stillInUse(['public/images/a/one.webp', 'public/images/a/two.webp', 'public/images/icons-v2/bell.webp', 'public/a.json'], names),
    ['public/images/a/one.webp', 'public/images/icons-v2/bell.webp']);
});

test('deleting a picture with the change that stops using it is refused; the change after it is not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-app-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  for (const key of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE)$/.test(key)) delete env[key];
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, env, encoding: 'utf8' });
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
  const check = () => spawnSync(process.execPath, [script, '--base', 'base'], { cwd: dir, env, encoding: 'utf8' });
  try {
    git('init', '-q');
    put('public/images/x/old.webp', 'old'); put('public/images/x/unused.webp', 'u'); put('src/a.css', "url('/images/x/old.webp')");
    git('add', '.'); git('commit', '-qm', 'one'); git('branch', 'base');
    git('mv', 'public/images/x/old.webp', 'public/images/x/new.webp'); git('rm', '-q', 'public/images/x/unused.webp'); put('src/a.css', "url('/images/x/new.webp')");
    git('add', '.'); git('commit', '-qm', 'two');
    const refused = check();
    assert.equal(refused.status, 1, refused.stderr);
    assert.match(refused.stderr, /old\.webp/); assert.doesNotMatch(refused.stderr, /unused/);
    put('public/images/x/old.webp', 'old'); git('add', '.'); git('commit', '-qm', 'kept');
    assert.equal(check().status, 0);
    git('branch', '-f', 'base'); git('rm', '-q', 'public/images/x/old.webp'); git('commit', '-qm', 'later');
    assert.equal(check().status, 0, 'nothing live asks for it any more');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('GitHub runs it on every change', () => {
  const gate = fs.readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.match(gate, /check-open-app-pictures\.mjs --base "\$BASE_REF"/);
});
