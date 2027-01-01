import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { requiredGate } from './helpers/required-gate.mjs';

const { load } = createRequire(import.meta.url)('js-yaml');
const read = name => load(readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8'));
const gate = read('build-safety-gate.yml');
// Every part of the required gate that installs dependencies shares one cache.
const gateParts = Object.entries(requiredGate().parts).filter(([, job]) => job.steps.some(step => step.with?.path === 'node_modules')).map(([key]) => key);
const cacheStep = job => job.steps.find(step => step.with?.path === 'node_modules');

test('protected main populates the exact dependency caches that pull requests can reuse', () => {
  const warm = gate.jobs['dependency-cache'];
  assert.ok(warm, 'PR-only cache writers cannot share a cache with the next pull request');
  assert.equal(warm.if, "github.event_name == 'push' && github.ref == 'refs/heads/main'");
  assert.ok(gate.on.push.branches.includes('main'));
  assert.equal(warm['timeout-minutes'], 12);
  assert.deepEqual(warm.permissions, { contents: 'read', packages: 'read' });
  const cache = cacheStep(warm);
  const variants = warm.strategy.matrix.include;
  assert.equal(variants.length, 2);
  for (const [job, node] of [...gateParts.map(part => [part, '24.12.0']), ['type-check', '20.x']]) {
    const variant = variants.find(row => row.node === node);
    assert.ok(variant, `missing compatible runtime ${node}`);
    assert.equal(variant['node-major'], node.split('.')[0]);
    const rendered = cache.with.key
      .replace('${{ matrix.cache-prefix }}', variant['cache-prefix'])
      .replace('${{ matrix.node-major }}', variant['node-major']);
    assert.equal(rendered, cacheStep(gate.jobs[job]).with.key);
  }
  for (const file of ['global-footer-e2e.yml', 'e2e-tests.yml']) {
    const consumer = Object.values(read(file).jobs).find(job => cacheStep(job));
    assert.equal(cacheStep(consumer).with.key, cacheStep(gate.jobs[gateParts[0]]).with.key);
  }
});

test('cache hits do no install work and misses remain lockfile-exact without lifecycle scripts', () => {
  const warm = gate.jobs['dependency-cache'];
  assert.ok(warm);
  const cache = cacheStep(warm);
  assert.match(cache.with.key, /hashFiles\('package-lock.json'\)/);
  assert.equal(cache.with['restore-keys'], undefined, 'never restore an incompatible dependency tree');
  const install = warm.steps.find(step => step.run?.includes('npm ci'));
  assert.equal(install.if, `steps.${cache.id}.outputs.cache-hit != 'true'`);
  assert.equal(install.run, 'npm ci --ignore-scripts');
  assert.equal(install['continue-on-error'], undefined);
  assert.ok(!warm.steps.some(step => /build|deploy|dispatch|merge/.test(step.run ?? '')));
  assert.equal(warm.steps.find(step => step.uses?.startsWith('actions/setup-node@')).with['node-version'], '${{ matrix.node }}');
});

test('the existing required check executes this cache wiring regression', () => {
  assert.ok(requiredGate().steps.some(step => step.run?.includes('__tests__/shared-dependency-cache.test.mjs')));
});

// Why: 2026-12-28 to 30 a slow Ubuntu mirror used up the PostgreSQL install step and
// failed five required jobs whose code passed when it was run again.
test('PostgreSQL 17 comes from packages main keeps, and no pull request waits for a mirror', () => {
  const install = 'bash scripts/ci/install-postgres-17.sh install';
  const jobs = Object.entries(gate.jobs).filter(([, job]) => job.steps.some(step => step.run === install));
  assert.ok(jobs.length >= 3, 'main and every part that starts PostgreSQL 17');
  for (const [name, job] of jobs) {
    const at = job.steps.findIndex(step => step.run === install);
    const restore = job.steps.findIndex(step => step.uses?.startsWith('actions/cache/restore@') && step.with.path === '~/postgres-17-debs');
    const key = job.steps.findIndex(step => step.run?.startsWith('bash scripts/ci/install-postgres-17.sh key'));
    assert.ok(key >= 0 && key < restore && restore < at, `${name}: name the packages, restore them, then install`);
    assert.equal(job.steps[restore].with.key, `\${{ steps.${job.steps[key].id}.outputs.key }}`, name);
  }
  const text = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(text, /apt-get[^\n]*postgresql-17/, 'the gate installs PostgreSQL 17 through the one script');
  const script = readFileSync(new URL('../scripts/ci/install-postgres-17.sh', import.meta.url), 'utf8');
  assert.match(script, /install postgresql-17 locales libfaketime/);
  const warm = gate.jobs['dependency-cache'].steps;
  const save = warm.find(step => step.uses?.startsWith('actions/cache/save@') && step.with.path === '~/postgres-17-debs');
  assert.ok(save, 'only main can keep packages every pull request can read');
  assert.match(save.if, /cache-hit != 'true'/);
});
