import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('World Hub allows Web Serial and USB only on /commander routes while keeping other routes restricted', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const globalRule = vercel.headers.find((h) => h.source === '/(.*)');
  assert.ok(globalRule, 'global header rule must exist');
  const globalPp = globalRule.headers.find((h) => h.key === 'Permissions-Policy');
  assert.ok(globalPp, 'global Permissions-Policy must exist');
  assert.match(globalPp.value, /serial=\(\)/, 'non-Commander routes must keep serial=()');
  assert.match(globalPp.value, /usb=\(\)/, 'non-Commander routes must keep usb=()');

  for (const src of ['/commander', '/commander/:path*']) {
    const rule = vercel.headers.find((h) => h.source === src);
    assert.ok(rule, `vercel.json must override Permissions-Policy for ${src}`);
    const pp = rule.headers.find((h) => h.key === 'Permissions-Policy');
    assert.ok(pp, `${src} must define Permissions-Policy`);
    assert.match(pp.value, /serial=\(self\)/, `${src} must allow serial=(self)`);
    assert.match(pp.value, /usb=\(self\)/, `${src} must allow usb=(self)`);
  }

  const nextCfg = read('next.config.js');
  assert.match(nextCfg, /source:\s*'\/commander\/:path\*'[\s\S]{0,600}serial=\(self\)/);
  assert.match(nextCfg, /source:\s*'\/commander\/:path\*'[\s\S]{0,600}usb=\(self\)/);
});
