import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyIpReputation,
  classifyUserAgent,
  decideMicroTaskFraud,
} from '../src/lib/offerwall/fraudPolicy.mjs';
import { hashPrivateValue, lookupIpReputation, resetIpReputationCache } from '../src/lib/offerwall/fraudSignals.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP } from '../src/lib/offerwall/money.mjs';
import { HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';

test('payment rules stay the published amounts', () => {
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
});

test('a mobile carrier address is never VPN, proxy or datacenter', () => {
  const verizon = classifyIpReputation({
    mobile: true, proxy: true, hosting: true, isp: 'Verizon Wireless', org: 'Verizon', as: 'AS6167',
  });
  assert.equal(verizon.mobile, true);
  assert.deepEqual(verizon.reasons, []);
  const named = classifyIpReputation({
    mobile: false, proxy: false, hosting: false, isp: 'T-Mobile USA', org: 'T-Mobile', as: 'AS21928',
  });
  assert.equal(named.mobile, true);
  assert.deepEqual(named.reasons, []);
});

test('a datacenter or VPN address is high risk', () => {
  const host = classifyIpReputation({
    mobile: false, proxy: false, hosting: true, isp: 'DigitalOcean', org: 'DigitalOcean', as: 'AS14061',
  });
  assert.equal(host.risk, 'high');
  assert.ok(host.reasons.includes('datacenter_ip'));
  const vpn = classifyIpReputation({
    mobile: false, proxy: true, hosting: false, isp: 'M247', org: 'VPN', as: 'AS9009',
  });
  assert.ok(vpn.reasons.includes('proxy_or_vpn'));
});

test('emulators and automation are named, a normal phone is not', () => {
  assert.ok(classifyUserAgent('Mozilla/5.0 (Linux; Android 14; sdk_gphone64_x86_64)').includes('emulator_or_automation'));
  assert.ok(classifyUserAgent('Mozilla/5.0', { webdriver: true }).includes('automation_webdriver'));
  assert.deepEqual(classifyUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), []);
});

test('shared carrier IPs do not block, shared devices and velocity do', () => {
  const phone = decideMicroTaskFraud({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    ipReputation: { mobile: true, isp: 'Verizon Wireless' },
    deviceAccountCount: 1,
  });
  assert.equal(phone.action, 'allow');

  const vpn = decideMicroTaskFraud({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    ipReputation: { proxy: true, hosting: false, isp: 'M247' },
  });
  assert.equal(vpn.action, 'block_start');

  const twoDevices = decideMicroTaskFraud({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    ipReputation: { mobile: true },
    deviceAccountCount: 2,
  });
  assert.equal(twoDevices.action, 'hold_credit');

  const manyDevices = decideMicroTaskFraud({
    deviceAccountCount: 3,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
  });
  assert.equal(manyDevices.action, 'block_start');

  const fast = decideMicroTaskFraud({ startsLastHour: 30, userAgent: 'Mozilla/5.0' });
  assert.equal(fast.action, 'block_start');
});

test('a verified credit is held for review, never dropped, and payment math is unchanged', async () => {
  const ledger = createMemoryLedger();
  ledger.recordStart({ userId: '11111111-1111-4111-8111-111111111111', provider: 'offery', offerId: '7', listedDiamonds: 200 });
  const paid = await ledger.settle({
    userId: '11111111-1111-4111-8111-111111111111',
    knownUsers: new Set(['11111111-1111-4111-8111-111111111111']),
    provider: 'offery',
    transactionId: 'tx-1',
    kind: 'credit',
    diamonds: 200,
    fraudHold: true,
    day: '2026-12-27T00:00:00.000Z',
  });
  assert.equal(paid.status, 'held');
  assert.equal(paid.diamonds, 200);
  assert.equal(ledger.balances.get('11111111-1111-4111-8111-111111111111') || 0, 0);

  const again = await ledger.settle({
    userId: '11111111-1111-4111-8111-111111111111',
    knownUsers: new Set(['11111111-1111-4111-8111-111111111111']),
    provider: 'offery',
    transactionId: 'tx-1',
    kind: 'credit',
    diamonds: 200,
    fraudHold: true,
  });
  assert.equal(again.duplicate, true);
});

test('private hashes never store the raw device or address', () => {
  const hash = hashPrivateValue('203.0.113.10', { OFFERWALL_FRAUD_HASH_SECRET: 'test-secret' });
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, '203.0.113.10');
});

test('an unavailable IP lookup is unknown, not a block', async () => {
  resetIpReputationCache();
  const result = await lookupIpReputation('203.0.113.10', {
    lookup: async () => ({ status: 'unavailable' }),
  });
  assert.equal(result.status, 'unavailable');
  const decision = decideMicroTaskFraud({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    ipReputation: null,
  });
  assert.equal(decision.action, 'allow');
});
