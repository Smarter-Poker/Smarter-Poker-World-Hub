/**
 * THE VIP WALL IS ONE LIST AND IT TELLS THE TRUTH (2026-12-23).
 *
 * The VIP page used to sell eight perks from a table typed into the app and the
 * store from two more. They drifted from the game: allowances were stale, and
 * emoji packs and player tags were sold though no screen delivers them. The
 * rows now live in src/data/vipWall.js. This law fails when a surface keeps a
 * list of its own, when a row that is not live can reach a player, when an
 * allowance or a price is typed as a number, or when the page turns yellow.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DAILY_REWARD_TERMS } from '../src/config/diamondRewards.js';
import { DAY_PASS_DIAMONDS } from '../src/content/product/passes.mjs';
import { VIP_MONTHLY_ALLOWANCES } from '../src/data/vipMonthlyAllowances.js';
import {
  DAILY_WEEK, VIP_PROMPT_ROW_IDS, VIP_WALL_PASS_KEYS, VIP_WALL_GROUPS, VIP_WALL_ROWS,
  vipWallGateRowIds, vipWallHighlights, vipWallPrices, visibleVipWall, visibleVipWallRows,
} from '../src/data/vipWall.js';
import {
  resolveVipWallState, trialDaysLeft, vipSavings, vipUsageMeters,
} from '../src/lib/store/vipWallState.mjs';
import { readCoveredSpend, readVipWallUsage, usageMonth } from '../src/lib/store/vipWallUsage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const code = (path) => read(path).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, '$1');

const WALL = 'src/data/vipWall.js';
const SURFACES = [
  'src/components/vip/VipWall.jsx',
  'src/components/vip/VipKit.jsx',
  'src/components/gates/OutOfDiamondsModal.jsx',
  'src/components/gates/FeatureGatePopup.jsx',
  'src/data/diamondStoreData.js',
  'pages/hub/diamond-store.js',
];

test('the page, the prompts and the store read the same rows', () => {
  assert.match(read('src/components/vip/VipWall.jsx'), /import \{ visibleVipWall, vipWallAllAccess \} from '\.\.\/\.\.\/data\/vipWall'/);
  assert.match(read('src/components/vip/VipKit.jsx'), /vipWallHighlights\(ids\)/);
  assert.match(read('src/components/gates/OutOfDiamondsModal.jsx'), /<VipWallRows/);
  assert.match(read('src/data/diamondStoreData.js'), /return visibleVipWallRows\(/);
  assert.match(read('pages/hub/diamond-store.js'), /<VipWall\b/);
  assert.match(read('pages/api/store/vip-wall.js'), /groups: visibleVipWall\(\{ prices \}\)/);
  const gate = read('src/components/gates/FeatureGatePopup.jsx');
  assert.match(gate, /<VipWallRows ids=\{vipWallGateRowIds\(featureKey\)\}/);
  assert.doesNotMatch(gate, /gold|#ffd700|#c9a227/i);
  // Each gate opens on its own row.
  for (const key of VIP_WALL_PASS_KEYS) {
    const [first] = vipWallHighlights(vipWallGateRowIds(key));
    assert.equal(first.id, VIP_WALL_ROWS.find((row) => row.gate === key)?.id, key);
  }
  assert.deepEqual(vipWallGateRowIds('trivia_pvp'), ['monthly-diamonds', 'rabbit-hunt']);
  // No surface keeps its own words for a perk.
  for (const path of SURFACES) {
    assert.doesNotMatch(code(path), /VIP_BENEFITS|VIP_WALL_ROWS|(?:title|label): ['"`](?:Rabbit Hunt|Time Bank|Throwables|Offline Protection|Card Squeeze)/, path);
  }
});

test('a row that is not live never reaches a player, and says why', () => {
  const hidden = VIP_WALL_ROWS.filter((row) => row.live !== true);
  assert.ok(hidden.length > 0);
  for (const row of hidden) {
    assert.ok(row.waitingOn?.length > 10, `${row.id} must say what it waits on`);
    for (const lifetime of [false, true]) {
      assert.ok(!visibleVipWallRows({ lifetime }).some((shown) => shown.id === row.id), row.id);
    }
    assert.deepEqual(vipWallHighlights([row.id]), []);
  }
  for (const row of VIP_WALL_ROWS.filter((entry) => entry.live)) assert.equal(row.waitingOn, undefined, row.id);
  assert.equal(new Set(VIP_WALL_ROWS.map((row) => row.id)).size, VIP_WALL_ROWS.length);
  assert.ok(VIP_WALL_ROWS.every((row) => VIP_WALL_GROUPS.some((group) => group.id === row.group)));
  assert.ok(visibleVipWall().every((group) => group.rows.length > 0));
  assert.equal(vipWallHighlights(VIP_PROMPT_ROW_IDS).length, VIP_PROMPT_ROW_IDS.length);
});

test('allowances come from the one copy and prices from the server', () => {
  const shown = Object.fromEntries(visibleVipWallRows().map((row) => [row.id, row]));
  assert.ok(shown['rabbit-hunt'].detail.startsWith(`${VIP_MONTHLY_ALLOWANCES.rabbitHunts} `));
  assert.ok(shown['time-bank'].detail.startsWith(`${VIP_MONTHLY_ALLOWANCES.timeBanks} `));
  assert.ok(shown.throwables.detail.startsWith(`${VIP_MONTHLY_ALLOWANCES.throwables} `));
  const source = code(WALL);
  for (const key of ['rabbitHunts', 'timeBanks', 'throwables', 'timeBankSecondsPerUse']) {
    assert.ok(source.includes(`VIP_MONTHLY_ALLOWANCES.${key}`), key);
  }
  for (const path of [WALL, ...SURFACES.slice(0, 4), 'src/lib/store/vipWallState.mjs', 'src/lib/store/vipWallUsage.mjs']) {
    assert.doesNotMatch(code(path), /['"`>]\s*(?:500|200|4,?000)\s+(?:A Month|Rabbit|Time Bank|Throwable|Left|Used)/i, path);
  }
  // A re-price in the database changes the wall with no release.
  const repriced = visibleVipWallRows({ prices: { rabbit_hunt: 12, throwable: 3, throwable_free: 4 } });
  assert.equal(repriced.find((row) => row.id === 'rabbit-hunt').without, '12 Diamonds Each');
  assert.equal(repriced.find((row) => row.id === 'throwables').without, '4 Free A Month, Then 3 Diamonds Each');
  assert.deepEqual(vipWallPrices({ rabbit_hunt: -1, throwable: 'x' }), vipWallPrices(null));
});

test('a day pass shows the price the server charges for it', () => {
  const priceOf = (key, prices) => visibleVipWallRows({ prices }).find((row) => row.id === VIP_WALL_ROWS.find((r) => r.gate === key).id).without;
  for (const key of VIP_WALL_PASS_KEYS) {
    // Until the server answers: the printed copy CI compares with the live catalog.
    assert.equal(priceOf(key, null), `${DAY_PASS_DIAMONDS[key]} Diamonds A Day`, key);
    // The catalog is re-priced, or stops selling the pass: the wall follows.
    assert.equal(priceOf(key, { [key]: 40 }), '40 Diamonds A Day', key);
    assert.equal(priceOf(key, { [key]: null }), 'Not Sold', key);
  }
  assert.doesNotMatch(code(WALL), /(?:bankroll_pro|poker_near_me|personal_assistant|lives|gto_training|custom_avatar):\s*\d/, 'a pass price is typed on the wall');
  const route = code('pages/api/store/vip-wall.js');
  assert.match(route, /readPassCosts\(db, \[\.\.\.VIP_WALL_PASS_KEYS, \.\.\.VIP_WALL_ALL_ACCESS_KEYS\]\)/);
  assert.match(read('src/lib/gates/premiumPassPrices.js'), /rpc\('fn_premium_pass_catalog'\)/);
  // A plan's own page shows the wall as well, at the same live prices.
  assert.match(read('pages/hub/diamond-store.js'), /<VipWallList lifetime=\{lifetimeSelected\} prices=\{vipWall\.wall\?\.prices\} \/>/);
});

const NOW = Date.UTC(2026, 11, 23, 18);
const day = (n) => new Date(NOW + n * 86400000).toISOString();
const view = (membership, trial = null) => resolveVipWallState({
  signedIn: true, statusLoaded: true, status: { success: true, membership }, wall: { trial }, now: NOW,
});

test('each account lands on its own state', () => {
  assert.equal(resolveVipWallState({ signedIn: false }).state, 'visitor');
  assert.equal(resolveVipWallState({ signedIn: true, statusLoaded: false }).state, 'loading');
  assert.equal(resolveVipWallState({ signedIn: true, statusLoaded: true, status: null }).state, 'unknown');
  assert.equal(view({ isVip: false }).state, 'non_member');
  assert.equal(view({ isVip: true, tier: 'monthly', recurring: true, currentPeriodEnd: day(9) }).state, 'member');
  assert.equal(view({ isVip: true, tier: 'lifetime' }).lifetime, true);
  assert.equal(view({ isVip: false, renewalFailed: true }).state, 'payment_failed');
  assert.equal(view({ isVip: false, billingPending: true }).state, 'settling');
  const running = { startedAt: day(-5), endsAt: day(2) };
  assert.equal(view({ isVip: true }, running).state, 'trial');
  assert.equal(view({ isVip: true, tier: 'monthly', recurring: true }, running).state, 'member', 'a payer is not on trial');
  assert.equal(view({ isVip: false, renewalFailed: true }, running).state, 'payment_failed');
  assert.equal(trialDaysLeft(running, NOW), 2);
  assert.equal(view({ isVip: false }, { startedAt: day(-8), endsAt: day(-1) }).state, 'trial_expired');
  assert.equal(view({ isVip: false }, { startedAt: day(-30), endsAt: day(-23) }).state, 'non_member');
});

test('no figure is invented: a missing number is missing', () => {
  assert.equal(vipUsageMeters(null), null);
  assert.deepEqual(vipUsageMeters({ rabbitHunts: 3 }).map((meter) => meter.id), ['rabbitHunts'], 'an unread meter is left out');
  assert.equal(vipSavings(null), null);
  // 10 hunts at 10, 4 time banks at 15, and 25 throws past the 10 free ones at 2.
  assert.equal(vipSavings({ rabbitHunts: 10, timeBanks: 4, throwables: 35 }, { rabbit_hunt: 10, time_bank_seconds: 15, throwable: 2, throwable_free: 10 }), 210);
  assert.equal(vipUsageMeters({ rabbitHunts: 1, timeBanks: 1, throwables: 1 })[0].left, VIP_MONTHLY_ALLOWANCES.rabbitHunts - 1);
  assert.equal(vipUsageMeters({ rabbitHunts: 1, timeBanks: 1, throwables: 1 }, { lifetime: true })[0].limit, null);
  for (const path of ['src/components/vip/VipWall.jsx', 'src/lib/store/useVipWall.js']) assert.doesNotMatch(read(path), /fixture|mock/i, path);
});

/** A query builder that records its calls and resolves to `answer`. */
function table(answer, calls = []) {
  const chain = new Proxy({}, { get: (_, name) => name === 'then'
    ? (done) => done(answer)
    : (...args) => { calls.push([name, ...args]); return chain; } });
  return chain;
}

test('usage is this account and this UTC month, and a failed read is null, not zero', async () => {
  const now = new Date(Date.UTC(2026, 11, 31, 23, 30));
  assert.deepEqual(usageMonth(now), { key: '2026-12', startsAt: '2026-12-01T00:00:00.000Z', resetsAt: '2027-01-01T00:00:00.000Z' });
  const calls = [];
  const db = (metered, thrown) => ({ from: (name) => (name === 'throw_usage' ? table(thrown, calls) : table(metered, calls)) });
  const rows = { data: [{ feature: 'rabbit_hunt', usage_count: 7 }, { feature: 'time_bank_seconds', usage_count: 50 }], error: null };
  assert.deepEqual(await readVipWallUsage(db(rows, { count: 9, error: null }), 'me', now),
    { rabbitHunts: 7, timeBanks: 3, throwables: 9, resetsAt: '2027-01-01T00:00:00.000Z' });
  assert.equal(calls.filter(([name, column, value]) => name === 'eq' && column === 'user_id' && value === 'me').length, 2);
  const half = await readVipWallUsage(db({ data: null, error: {} }, { count: 9 }), 'me', now);
  assert.deepEqual([half.rabbitHunts, half.timeBanks, half.throwables], [null, null, 9], 'one failed read hides only its own figures');
  assert.equal((await readVipWallUsage(db(rows, { count: null, error: {} }), 'me', now)).throwables, null);
  assert.equal(await readVipWallUsage(db({ data: null, error: {} }, { count: null, error: {} }), 'me', now), null);

  const spend = [
    { amount: -5, transaction_type: 'feature_purchase', description: 'Rabbit Hunt' },
    { amount: -350, transaction_type: 'feature_purchase', description: 'Studio Table' },
    { amount: -10, transaction_type: 'trivia_entry', description: 'Trivia entry (cash)' },
  ];
  assert.equal(await readCoveredSpend({ from: () => table({ data: spend, error: null }) }, 'me', now), 15, 'a cosmetic is not covered');
  assert.equal(await readCoveredSpend({ from: () => table({ data: null, error: {} }) }, 'me', now), null);
});

test('the wall is never yellow, keeps to house copy, and leaves back navigation to the global header', () => {
  const css = read('src/components/vip/VipWall.module.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /\b(?:yellow|gold|goldenrod|amber|orange|khaki)\b/i);
  const channels = [
    ...[...css.matchAll(/#([0-9a-f]{3,8})\b/gi)].map(([, hex]) => {
      const full = hex.length < 6 ? [...hex.slice(0, 3)].map((c) => c + c).join('') : hex.slice(0, 6);
      return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    }),
    ...[...css.matchAll(/rgb\((\d+) (\d+) (\d+)/g)].map((m) => m.slice(1, 4).map(Number)),
  ];
  assert.ok(channels.length > 40);
  for (const [r, g, b] of channels) assert.ok(!(r > b + 24 && g > b + 24), `yellow ink rgb(${r}, ${g}, ${b})`);

  for (const row of [...visibleVipWallRows(), ...visibleVipWallRows({ lifetime: true })]) {
    for (const text of [row.label, row.detail, row.without]) {
      assert.doesNotMatch(text, /[\u2013\u2014~]/, text);
      for (const word of text.split(/[\s-]+/)) assert.doesNotMatch(word, /^[a-z]/, text);
    }
  }
  const store = read('pages/hub/diamond-store.js');
  const hero = store.slice(store.indexOf('<section className={vipStyles.hero}'));
  assert.match(store, /<UniversalHeader pageDepth=\{1\}/);
  assert.match(hero, /<VipMasthead/);
  assert.doesNotMatch(hero, /Back To Dashboard|Back To VIP|data-header-back/);
  assert.doesNotMatch(read('src/components/vip/VipKit.jsx').match(/export function VipMasthead[\s\S]*?\n}/)[0], /Back To/);
});

test('the renewal terms stand beside the button and the $1 is one size', () => {
  const wall = read('src/components/vip/VipWall.jsx');
  const offer = wall.slice(wall.indexOf('function Offer('), wall.indexOf('function PaidToday'));
  assert.ok(offer.indexOf('offer.cta') < offer.indexOf('offer.terms'));
  assert.match(wall, /terms: VIP_SIGNUP_PROMO_COPY\.renewalDisclosure/);
  assert.match(read('src/components/vip/VipKit.jsx'), /amount: '\$1', unit: 'First Month'[^}]*uniform: true/);
  assert.match(read('src/components/store/StoreCards.js'), /\$\{intro \? styles\.vipPriceOneSize : ''\}/);
});

test('nothing prices VIP in Diamonds', () => {
  for (const path of ['pages/hub/diamond-store.js', 'pages/hub/vip-membership/compare.js', 'src/components/store/StoreCards.js',
    'src/components/store/VipGifts.jsx', 'src/components/vip/VipKit.jsx', 'src/lib/store/vipStructuredData.mjs']) {
    assert.doesNotMatch(code(path), /(?:20,000|50,000|\$20 Or 2,000) Diamonds|Diamonds For (?:30|365) Days|Card Or (?:With )?Diamonds|Pay With Diamonds Instead|Diamond (?:Term|Purchase Adds)/, path);
  }
});

test('the $1 terms are said by the wall and the plan card, not by a third panel', () => {
  const store = read('pages/hub/diamond-store.js');
  assert.match(store, /\{vipProduct && <div className=\{vipStyles\.selectedTerm\}/);
  assert.match(store, /\{vipProduct && selectedVipIntro && \(/);
});

test('what every player has free is not sold as a VIP perk', () => {
  for (const row of VIP_WALL_ROWS) assert.doesNotMatch(row.label, /Auto Time Bank|Offline Protection/i, row.id);
  for (const path of [...SURFACES, 'pages/hub/vip-membership/compare.js', 'pages/api/club-arena/store-catalog.js']) {
    assert.doesNotMatch(code(path), /Auto Time Bank|Offline Protection/i, path);
  }
});

test('the daily row states the perfect week the reward terms pay, and VIP is double', () => {
  assert.deepEqual({ ...DAILY_WEEK }, { free: 135, vip: 270 });
  const week = (who) => DAILY_REWARD_TERMS.checkIn[who].reduce((sum, paid) => sum + paid + DAILY_REWARD_TERMS.mission[who], 0);
  assert.deepEqual({ ...DAILY_WEEK }, { free: week('free'), vip: week('vip') });
  const row = visibleVipWallRows().find((entry) => entry.id === 'daily-diamonds');
  assert.equal(row.detail, 'Up To 270 A Week');
  assert.equal(row.without, 'Up To 135 A Week');
});
