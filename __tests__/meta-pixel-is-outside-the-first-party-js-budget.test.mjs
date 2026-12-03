import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assertMetaPixelWithinAllowance,
  isMetaPixelRequest,
  metaPixelHostRules,
  partitionTransferScripts,
} from '../scripts/ci/lib/metaPixelTransfer.mjs';

const budget = JSON.parse(readFileSync('scripts/ci/mobile-budget.json', 'utf8'));
const rules = metaPixelHostRules(budget.thirdParty.metaPixel.hosts);

test('the Meta pixel has one documented host list and its own transfer allowance', () => {
  assert.deepEqual(budget.thirdParty.metaPixel.hosts, [
    'connect.facebook.net',
    'facebook.com',
    '*.facebook.com',
  ]);
  assert.equal(budget.thirdParty.metaPixel.jsKb, 256);
  assert.equal(budget.routes['/hub/bankroll-manager'].jsKb, 850);
  assert.equal(budget.routes['/hub/trivia'].jsKb, 900);
  assert.equal(budget.trivia.defaults.jsKb, 900);
});

test('only the documented Meta hosts leave the first-party script total', () => {
  const pixel = [
    'https://connect.facebook.net/en_US/fbevents.js',
    'https://www.facebook.com/signals/config/2162276821049992',
    'https://facebook.com/signals/config/2162276821049992',
    'https://m.facebook.com/signals/config/2162276821049992',
    'https://graph.facebook.com/v21.0/2162276821049992/events',
  ];
  const ours = [
    'https://smarter.poker/_next/static/chunks/pages/_app.js',
    'http://127.0.0.1:3000/_next/static/chunks/main.js',
    'https://smarter.poker/_next/static/chunks/foo.js?redirect=https://www.facebook.com/sharer',
    'https://connect.facebook.net.evil.example/en_US/fbevents.js',
    'https://www.facebook.com.evil.example/signals/config/2162276821049992',
    'https://notfacebook.com/en_US/fbevents.js',
    'https://evil.example/.facebook.com/fbevents.js',
    'not a url',
  ];
  for (const url of pixel) assert.equal(isMetaPixelRequest(url, rules), true, url);
  for (const url of ours) assert.equal(isMetaPixelRequest(url, rules), false, url);

  const scripts = [
    { url: ours[0], bytes: 203.9 * 1024 },
    { url: pixel[0], bytes: 96.6 * 1024 },
    { url: pixel[1], bytes: 105 * 1024 },
    { url: ours[3], bytes: 400 * 1024 },
    { url: pixel[2], bytes: Number.NaN },
  ];
  const transfer = partitionTransferScripts(scripts, rules);
  assert.equal(transfer.metaPixel.length, 3);
  assert.equal(transfer.firstParty.length, 2);
  assert.equal(transfer.metaPixelBytes, (96.6 + 105) * 1024);
  assert.equal(transfer.firstPartyBytes, (203.9 + 400) * 1024);
  assertMetaPixelWithinAllowance(transfer.metaPixelBytes, budget.thirdParty.metaPixel.jsKb);
  assert.throws(() => assertMetaPixelWithinAllowance(257 * 1024, 256));
  assertMetaPixelWithinAllowance(0, 256);
  assert.throws(() => assertMetaPixelWithinAllowance(Number.NaN, 256));
  assert.throws(() => assertMetaPixelWithinAllowance(-1, 256));
  assert.throws(() => assertMetaPixelWithinAllowance(0, 0));
});

test('every mobile-budget measurer excludes the pixel before the first-party ceiling', () => {
  const mobile = readFileSync('e2e/mobile-budget.spec.ts', 'utf8');
  const trivia = readFileSync('e2e/trivia-performance-budget.spec.ts', 'utf8');
  const qualify = readFileSync('scripts/ci/qualify-pnm-launch-phase6.mjs', 'utf8');
  for (const source of [mobile, trivia, qualify]) {
    assert.match(source, /metaPixelHostRules\(budgetFile\.thirdParty\.metaPixel\.hosts\)/);
    assert.match(source, /assertMetaPixelWithinAllowance\(/);
  }
  assert.match(mobile, /partitionTransferScripts\(scripts, metaPixelRules\)/);
  assert.match(mobile, /const jsBytes = transfer\.firstPartyBytes/);
  assert.doesNotMatch(mobile, /scripts\.reduce\(\(n, s\) => n \+ \(s\.bytes \|\| 0\), 0\)/);
  assert.match(trivia, /isMetaPixelRequest\(response\.url\(\), metaPixelRules\)/);
  assert.match(qualify, /partitionTransferScripts\(samples, metaPixelRules\)/);
  assert.match(qualify, /jsBytes: transfer\.firstPartyBytes/);
});
