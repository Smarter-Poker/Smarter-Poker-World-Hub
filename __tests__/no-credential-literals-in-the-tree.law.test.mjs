/**
 * Source law. No network.
 * Run: node --experimental-vm-modules --test __tests__/no-credential-literals-in-the-tree.law.test.mjs
 *
 * WHY (security review follow-up, 2026-12-10). A sweep of the tree found live
 * credentials committed as text: a signed-in Google session cookie jar, a
 * provider API token in a root script and in two handoff notes, an account
 * password in a scratch script, and a signing key that fell back to a string
 * in the source. Each is now read from the environment (or not tracked at
 * all). This file keeps them from coming back. It never prints a value.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers/route-harness.mjs';

const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');

test('no browser cookie jar is tracked, and the worker folder ignores its own', () => {
  assert.deepEqual(tracked.filter((f) => /(^|\/)cookies\.txt$/.test(f)), []);
  assert.match(read('.gitignore'), /^scripts\/yt-transcode-worker\/cookies\.txt$/m);
});

test('the helper scripts read their credential from the environment', () => {
  const vercel = read('update_vercel_tokens.py');
  assert.match(vercel, /os\.environ\.get\("VERCEL_TOKEN"/);
  assert.doesNotMatch(vercel, /token\s*=\s*"[^"]/);
  const support = read('scratch-create-support.js');
  assert.match(support, /process\.env\.SUPPORT_ACCOUNT_PASSWORD/);
  assert.doesNotMatch(support, /password\s*=\s*['"`]/);
  const proxyTest = read('scripts/test_proxy_credentials.py');
  assert.match(proxyTest, /^USERNAME = "GEONODE_PROXY_USERNAME"$/m);
  assert.match(proxyTest, /^PASSWORD = "GEONODE_PROXY_PASSWORD"$/m);
});

test('no tracked text file carries a literal bearer token or a token assignment of provider length', () => {
  const offenders = [];
  for (const file of tracked) {
    if (!/\.(md|py|sh|js|mjs|cjs|ts|yml|yaml|json|txt)$/.test(file) || /^(__tests__|tests|e2e|node_modules)\//.test(file) || /package-lock\.json$/.test(file)) continue;
    let text;
    try { text = read(file); } catch { continue; }
    if (text.length > 3_000_000) continue;
    text.split('\n').forEach((line, i) => {
      if (/Authorization: Bearer [A-Za-z0-9]{48,}\b/.test(line) || /\b[A-Z_]*TOKEN="[A-Za-z0-9]{48,}"/.test(line)) offenders.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('the mastery gate has no signing key in its source', () => {
  const gate = read('src/guards/MasteryGate.ts');
  assert.doesNotMatch(gate, /MASTERY_SEAL_SECRET\s*\|\|\s*['"`]/);
  assert.match(gate, /timingSafeEqual/);
});
