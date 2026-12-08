// ----------------------------------------------------------------------------
// THE SHIPPED NEXT IS PATCHED AND UNADVERTISED (law, 2026-12-08)
//
// An OWASP ZAP scan of https://smarter.poker on 2026-12-08 reported two things
// about the framework itself:
//
//   HIGH  retire.js: the Next.js runtime in the shipped chunks was 16.3.3.
//         `npm audit` rates 16.0.0 - 16.4.4 critical. package.json allowed
//         `^16.2.12`, so the range was never the problem: package-lock.json
//         had simply resolved inside the vulnerable range and nothing said so.
//   LOW   `X-Powered-By: Next.js` on /compare, /features, /freerolls, /about
//         and not on / or /hub. Next writes that header on every HTML response
//         it renders at request time (getServerSideProps) unless
//         `poweredByHeader` is false. Prerendered pages come from the CDN and
//         never carried it, so the leak looked intermittent. It was the default.
//
// What was verified on the fixed tree is in
// .agent/audits/2026-12-08-zap-scan-dependency-fixes.md.
//
// These assertions read the real package-lock.json, package.json and
// next.config.js. They do not run a build. Executed by build-safety-gate
// CHECK 8 through __tests__/_test-guards-exist.test.mjs.
// ----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// Floor from the 2026-12-08 ZAP scan: the first release this repository
// installed after it. Everything in 16.0.0 - 16.4.4 is rated critical by
// `npm audit`. Raise this when a newer advisory moves the patched line; never
// lower it.
const PATCHED_NEXT_FLOOR = '16.5.1';

function parseVersion(text, what) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(text));
  assert.ok(m, `${what} must be a plain stable x.y.z version, found ${JSON.stringify(text)}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareVersions(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

const floor = parseVersion(PATCHED_NEXT_FLOOR, 'PATCHED_NEXT_FLOOR');

test('the version comparison used by this law orders releases correctly', () => {
  const below = ['16.3.3', '16.4.4', '16.4.6', '16.5.0', '15.99.99', '16.0.0'];
  const atOrAbove = ['16.5.1', '16.5.2', '16.6.0', '16.10.0', '17.0.0'];
  for (const v of below) assert.equal(compareVersions(parseVersion(v, v), floor), -1, `${v} is below the floor`);
  for (const v of atOrAbove) assert.notEqual(compareVersions(parseVersion(v, v), floor), -1, `${v} is not below the floor`);
  assert.throws(() => parseVersion('16.6.0-canary.9', 'a prerelease'), /plain stable/);
});

test('every next that package-lock.json resolves is at or above the patched floor', () => {
  const lock = JSON.parse(read('package-lock.json'));
  assert.ok(lock.packages && typeof lock.packages === 'object', 'premise: package-lock.json has a packages map');
  const copies = Object.entries(lock.packages)
    .filter(([key]) => key === 'node_modules/next' || key.endsWith('/node_modules/next'));
  assert.ok(copies.some(([key]) => key === 'node_modules/next'), 'premise: next is installed at the top level');
  for (const [key, entry] of copies) {
    const found = parseVersion(entry.version, `${key} in package-lock.json`);
    assert.notEqual(
      compareVersions(found, floor),
      -1,
      `${key} resolves to next ${entry.version}, below the patched floor ${PATCHED_NEXT_FLOOR} ` +
      '(2026-12-08 ZAP scan: 16.0.0 - 16.4.4 is rated critical). Upgrade next; do not lower the floor.',
    );
  }
});

test('the packages that must match next are the same release as next', () => {
  const lock = JSON.parse(read('package-lock.json'));
  const nextVersion = lock.packages['node_modules/next'].version;
  // @next/env is also a direct dependency here; a copy from another release is
  // the one that loads .env files for scripts, so it stays in step.
  const env = Object.entries(lock.packages)
    .filter(([key]) => key === 'node_modules/@next/env' || key.endsWith('/node_modules/@next/env'));
  assert.ok(env.length > 0, 'premise: @next/env is in package-lock.json');
  for (const [key, entry] of env) {
    assert.equal(entry.version, nextVersion, `${key} must be the same release as next ${nextVersion}`);
  }
  const swc = Object.entries(lock.packages).filter(([key]) => /(^|\/)node_modules\/@next\/swc-[a-z0-9-]+$/.test(key));
  assert.ok(swc.length > 0, 'premise: the @next/swc-* compiler binaries are in package-lock.json');
  for (const [key, entry] of swc) {
    assert.equal(entry.version, nextVersion, `${key} must be the same release as next ${nextVersion}`);
  }
});

test('package.json cannot be satisfied by a next below the patched floor', () => {
  const pkg = JSON.parse(read('package.json'));
  const range = pkg.dependencies && pkg.dependencies.next;
  const m = /^[\^~]?(\d+\.\d+\.\d+)$/.exec(String(range));
  assert.ok(m, `dependencies.next must be an exact, caret or tilde range on one release, found ${JSON.stringify(range)}`);
  assert.notEqual(
    compareVersions(parseVersion(m[1], 'the lowest release dependencies.next allows'), floor),
    -1,
    `dependencies.next is ${range}, which a fresh resolution may satisfy with a release below ${PATCHED_NEXT_FLOOR}`,
  );
  assert.equal(pkg.overrides && pkg.overrides.next, undefined, 'no override may pin next to another release');
});

test('next.config.js turns the X-Powered-By header off for every response Next renders', () => {
  const cfg = read('next.config.js');
  const start = cfg.indexOf('\nconst nextConfig = {\n');
  const end = cfg.indexOf('\n};\n', start);
  assert.ok(start > 0 && end > start, 'premise: next.config.js declares const nextConfig = { ... };');
  const block = cfg.slice(start, end);
  assert.match(cfg.slice(end), /withPWA\(nextConfig\)/, 'premise: the exported configuration is built from nextConfig');

  // Top-level keys of nextConfig are indented two spaces in this file.
  const topLevel = block.match(/^ {2}poweredByHeader:[^\n]*$/gm) || [];
  assert.deepEqual(
    topLevel.map((line) => line.trim()),
    ['poweredByHeader: false,'],
    'nextConfig must set poweredByHeader: false exactly once at its top level. Without it Next adds ' +
    '`X-Powered-By: Next.js` to every getServerSideProps page (2026-12-08 ZAP scan).',
  );

  const code = cfg.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  const assignments = code.match(/poweredByHeader\s*[:=][^\n]*/g) || [];
  assert.deepEqual(
    assignments.map((text) => text.replace(/\s+/g, ' ').trim()),
    ['poweredByHeader: false,'],
    'nothing else in next.config.js may set poweredByHeader, conditionally or otherwise',
  );
});

test('no route or middleware writes the header back by hand', () => {
  const sources = ['next.config.js', 'middleware.ts', 'vercel.json', 'pages/_document.js', 'pages/_app.js'];
  for (const file of sources) {
    const text = read(file);
    assert.ok(text.length > 0, `premise: ${file} is readable`);
    assert.doesNotMatch(text, /['"`]x-powered-by['"`]/i, `${file} must not set an X-Powered-By header`);
  }
});

test('this law is registered where the required check runs it', () => {
  const registry = read('__tests__/_test-guards-exist.test.mjs');
  assert.ok(
    registry.includes("import './the-shipped-next-is-patched-and-unadvertised.law.test.mjs';"),
    'the law must be imported by __tests__/_test-guards-exist.test.mjs, which build-safety-gate CHECK 8 executes',
  );
  const gate = read('.github/workflows/build-safety-gate.yml');
  assert.match(gate, /__tests__\/_test-guards-exist\.test\.mjs/, 'premise: build-safety-gate runs the guard registry');
});
