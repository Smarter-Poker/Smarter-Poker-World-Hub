// LAW (2026-12-17): a Home Games test that no workflow runs is not a test.
//
// This repository has no glob runner for __tests__: a file runs only when a
// workflow names it. On 2026-12-17 the camera-health regression passed on the
// author's machine and would never have run again, and an audit the same
// night found the main Home Games source contract
// (pnm-discovery-search-alerts-planner) and four more files had never been
// named by any workflow. Each new file is one forgotten line away from the
// same thing, so this test reads the workflows and fails on any Home Games
// test they do not name. It also names itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const workflows = readdirSync(new URL('.github/workflows/', root))
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => readFileSync(new URL('.github/workflows/' + name, root), 'utf8'))
  .join('\n');

// Files that are Home Games tests by name, plus the ones that pin Home Games
// behaviour under another name. Add a file here when it is the second kind.
const NAMED_ELSEWHERE = [
  'pnm-discovery-search-alerts-planner.test.mjs',
  'pnm-commander-social-triangle.law.test.mjs',
  'pnm-phase32-directory-highhands-homegames.law.test.mjs',
  'pnm-phase33-embeds-homegames-attribution-jsonld.law.test.mjs',
  'pnm-listing-privacy-and-seo.test.mjs',
  'poker-near-me-console-home-games.test.mjs',
  'a-server-route-hands-a-stranger-no-private-field.law.test.mjs',
  'social-pages-get-hides-the-owner-from-strangers.test.mjs',
  'join-notice-push-actions.test.mjs',
  'claim-invitations.law.test.mjs',
  'organizer-contacts.test.mjs',
  'collector-home-games.test.mjs',
  'every-home-game-test-runs-in-ci.law.test.mjs',
];

const files = readdirSync(new URL('__tests__/', root)).filter((name) => /\.test\.mjs$/.test(name));
const homeGameTests = files.filter((name) => /home-?games?/i.test(name) || NAMED_ELSEWHERE.includes(name));

test('the inventory is real', () => {
  assert.ok(homeGameTests.length >= 20, `found ${homeGameTests.length}`);
  for (const name of NAMED_ELSEWHERE) assert.ok(files.includes(name), `${name} exists`);
});

test('every Home Games test file is named by a workflow', () => {
  const missing = homeGameTests.filter((name) => !workflows.includes('__tests__/' + name));
  assert.deepEqual(missing, [], 'add each of these to a `node --test` step in .github/workflows/build-safety-gate.yml');
});

// The same trap for browser specs: playwright.config.ts gives a spec a
// project, but it runs only where a workflow names it (or a project by its
// 0* pattern, which is how 040-home-games-narrow-layout runs).
test('every Home Games browser spec runs in a workflow, in Chromium and WebKit, and skips nothing', () => {
  const specs = readdirSync(new URL('e2e/', root)).filter((name) => /^home-games?-.*\.spec\.ts$/.test(name));
  assert.ok(specs.length >= 2, `found ${specs.length}`);
  const commands = workflows.split('\n').filter((line) => /^\s*run: npx playwright test /.test(line));
  for (const name of specs) {
    const command = commands.find((line) => line.includes('e2e/' + name));
    assert.ok(command, `${name} is named by a playwright step`);
    assert.match(command, /--project=home-games-chromium --project=home-games-webkit/);
    const source = readFileSync(new URL('e2e/' + name, root), 'utf8');
    assert.doesNotMatch(source, /\btest\.(?:skip|fixme|only)\b|waitForTimeout/, `${name} has no skip and no fixed wait`);
  }
  assert.match(readFileSync(new URL('playwright.config.ts', root), 'utf8'), /name: 'home-games-webkit',\s*testMatch: \/home-games-\(live-seats\|320\)/);
});
