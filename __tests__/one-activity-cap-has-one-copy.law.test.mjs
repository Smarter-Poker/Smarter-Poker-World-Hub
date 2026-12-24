/**
 * The combined activity cap is a database row, smarter_private.diamond_activity_terms
 * (Club Arena migration 20261223065439, owner-approved 2026-12-22). The World Hub keeps one
 * static copy for copy that has no member to ask about, and the wallet panel reads the row.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DAILY_CAP, MONTHLY_CAP, SOCIAL_DAILY_CAP, EASTER_EGG_MAX_SINGLE, EASTER_EGGS, REWARDS, biggestEggValue,
} from '../src/config/diamondRewards.js';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('the static copy holds the approved limits', () => {
  assert.deepEqual(DAILY_CAP, { free: 300, vip: 600 });
  assert.deepEqual(MONTHLY_CAP, { free: 3000, vip: 6000 });
  assert.equal(SOCIAL_DAILY_CAP, 50);
  assert.equal(EASTER_EGG_MAX_SINGLE, 100);
});

test('no easter egg promises more than it pays, and eggs count toward the cap', () => {
  for (const [key, egg] of Object.entries(EASTER_EGGS)) assert.ok(egg.diamonds > 0 && egg.diamonds <= 100, key);
  assert.equal(biggestEggValue(), 100);
  for (const key of ['easter_egg', 'training_reward', 'challenge']) assert.equal(REWARDS[key].countsTowardDailyCap, true, key);
  assert.equal(REWARDS.first_purchase.diamonds, 100);
});

test('the wallet panel asks the database for the limits and the use', async () => {
  const route = await read('pages/api/rewards/progress.js');
  assert.match(route, /\.rpc\('fn_ca_daily_bonus_caps', \{ p_user_id: userId, p_is_vip: isVip \}\)/);
  assert.match(route, /partial = true/);
  assert.doesNotMatch(route, /countsTowardDailyCap/);
});

test('no surface types the old or the new limits by hand', async () => {
  for (const path of ['src/data/diamondStoreData.js', 'src/components/diamonds/DiamondRewardTracker.tsx', 'pages/hub/smarter-rewards/[rewardId].js']) {
    const source = (await read(path)).replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(source, /(?:Ceiling Of|Cap:?) (?:110|150|300|600|3,300|4,500|3,000|6,000)\b/, path);
  }
  assert.doesNotMatch(await read('pages/hub/diamond-store.js'), /From 110 To 150|On Top Of Your\s+Normal/);
});

test('the monthly lifetime grant is not asked for on behalf of a horse', async () => {
  const cron = await read('pages/api/cron/vip-stipend.js');
  assert.equal(cron.split(".not('is_horse', 'is', true)").length - 1, 2);
});
