/**
 * LAW: NO TEST REPORT EVER CARRIES A PASSWORD (2026-12-22)
 *
 * Workflows upload Playwright's reports. On a failure Playwright writes the
 * page, field values included, into error-context.md, and its HTML report
 * names each step with the text it typed. Passwords must reach neither.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const e2e = new URL('../e2e/', import.meta.url);
const read = name => readFileSync(new URL(name, e2e), 'utf8');

test('no browser test types a real password with fill, type or pressSequentially', () => {
  const offenders = [];
  for (const name of readdirSync(e2e, { recursive: true }).filter(name => /\.(ts|js|mjs)$/.test(name))) {
    // signup-real invents its own throwaway password and 07-auth types a wrong one.
    if (name === 'signup-real.spec.ts') continue;
    for (const line of read(name).split('\n').filter(line => !/^\s*(\*|\/\/)/.test(line))) {
      if (/\.(fill|type|pressSequentially)\(/.test(line) && /type="?password|_PASSWORD|[pP]assword\)/.test(line) && !/'wrongpassword123'/.test(line)) offenders.push(name + ': ' + line.trim());
    }
  }
  assert.deepEqual(offenders, [], 'use typePassword from e2e/fixtures/typePassword.ts');
});

test('the shared sign-in empties the page and the message before a failure leaves it', () => {
  const setup = read('00-auth.setup.ts');
  const body = setup.slice(setup.indexOf("await page.goto('/login')"));
  assert.ok(body.indexOf('try {') < body.indexOf('typePassword('), 'the password is typed inside the guard');
  const failed = body.slice(body.indexOf('} catch (error) {'));
  assert.ok(failed.indexOf("page.goto('about:blank').catch(() => page.close())") < failed.indexOf('throw new Error'), 'the page is emptied first');
  assert.match(failed, /split\(process\.env\.TEST_USER_PASSWORD\)\.join\('\[password\]'\)/);
  assert.match(setup, /setTimeout\(180000\)/, 'the test outlives its waits, or the clean-up never runs');
  assert.doesNotMatch(read('fixtures/typePassword.ts').replace(/\/\*[\s\S]*?\*\//g, ''), /\.fill\(|console\./);
});

test('a CI run keeps no trace, which would hold every value typed', () => {
  assert.match(readFileSync(new URL('../playwright.config.ts', import.meta.url), 'utf8'), /trace: process\.env\.CI \? 'off'/);
});
