/**
 * LAW: a player is shown only Micro Tasks they can finish in their country
 * and on their device. Unknown stays hidden in app-store-safe mode.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  offerReachableForPlayer,
  playerCountryFromRequest,
  playerDeviceFromRequest,
  targetingRefusal,
} from '../src/lib/offerwall/playerTargeting.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const usIos = { provider: 'admantum', category: 'games', geo: ['US'], devices: ['ios'] };
const survey = { provider: 'cpx', category: 'surveys', geo: [], devices: [] };
const firstParty = { provider: 'smarterpoker', category: 'surveys', geo: [], devices: [] };

test('country and device come from provider metadata and the request, never a query', () => {
  assert.equal(playerCountryFromRequest({ headers: { 'x-vercel-ip-country': 'us' }, query: { country: 'FR' } }), 'US');
  assert.equal(playerCountryFromRequest({ headers: { 'cf-ipcountry': 'gb' } }), 'GB');
  assert.equal(playerCountryFromRequest({ headers: {}, query: { country: 'US' } }), '');
  assert.equal(playerDeviceFromRequest({ headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' } }), 'ios');
  assert.equal(playerDeviceFromRequest({ headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' } }), 'android');
});

test('website hides a stated country or device the player cannot use', () => {
  assert.equal(offerReachableForPlayer(usIos, { country: 'US', device: 'ios', storeSafe: false }), true);
  assert.equal(offerReachableForPlayer(usIos, { country: 'FR', device: 'ios', storeSafe: false }), false);
  assert.equal(offerReachableForPlayer(usIos, { country: 'US', device: 'android', storeSafe: false }), false);
  assert.equal(offerReachableForPlayer(usIos, { country: '', device: 'ios', storeSafe: false }), false);
  assert.equal(targetingRefusal(usIos, { country: 'US', device: 'android' }).code, 'not_on_your_device');
});

test('app-store-safe mode hides unknown country or device, and still keeps a known survey', () => {
  assert.equal(offerReachableForPlayer(survey, { country: 'US', device: 'ios', storeSafe: true }), true);
  assert.equal(offerReachableForPlayer(survey, { country: '', device: 'ios', storeSafe: true }), false);
  assert.equal(offerReachableForPlayer(survey, { country: 'US', device: '', storeSafe: true }), false);
  assert.equal(offerReachableForPlayer(usIos, { country: 'US', device: 'ios', storeSafe: true }), false);
  assert.equal(offerReachableForPlayer(firstParty, { country: '', device: '', storeSafe: true }), true);
});

test('feed, launch, start, and standing all ask the same targeting rule', () => {
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /offerReachableForPlayer/);
  assert.match(read('src/lib/offerwall/feed/aggregate.mjs'), /!country \|\| country === CATALOG_COUNTRY/);
  assert.match(read('src/lib/offerwall/offerLaunchGate.mjs'), /targetingRefusal/);
  assert.match(read('pages/api/offerwall/launch.js'), /refuseOfferLaunch/);
  assert.match(read('pages/api/offerwall/start.js'), /refuseOfferLaunch/);
  assert.match(read('src/lib/offerwall/taskStanding.mjs'), /statedGeoClosed/);
});
