/**
 * THE VIP WALL: WHAT THE CARD GIVES, WRITTEN ONCE.
 *
 * The VIP page, the upgrade prompts and the store all read these rows, so a
 * perk, an allowance or a price cannot be right on one surface and wrong on
 * another. GET /api/store/vip-wall serves the same rows to any other reader.
 *
 * `live` is the promise. A row is `live: true` only when the code that delivers
 * it was found and checked. Every other row of the approved plan is here with
 * `live: false` and the reason in `waitingOn`; visibleVipWallRows() is the only
 * way out for a player surface and it never returns one. Auto time bank and
 * offline protection are not here at all: both are free for every player. To launch a perk, ship
 * it, check it in production, then flip its flag in the same change.
 *
 * Monthly allowances come from vipMonthlyAllowances.js. Prices are the ones the
 * server charges: the route reads public.feature_pricing for a single use and
 * fn_premium_pass_catalog for a pass, and hands both to `without`. A figure in
 * the app is only what shows until it answers. No row types either one into its sentence.
 */
import { VIP_MONTHLY_ALLOWANCES } from './vipMonthlyAllowances.js';
import { VIP_SIGNUP_PROMO } from '../lib/store/vipSignupPromo.mjs';
import { VIP_INTRO_OFFER } from '../lib/store/vipIntroOffer.mjs';
import { PLAYER_NOTES_FREE } from '../lib/poker/playerNotesLimit.mjs';
import { DAY_ALL_ACCESS, DAY_PASS_DIAMONDS, PRINTED_PASSES, TRIVIA_ENTRY_DIAMONDS, WEEK_ALL_ACCESS, passLength } from '../content/product/passes.mjs';

/**
 * What a player WITHOUT the card pays for one use: feature_pricing's
 * diamond_cost_without_vip, never diamond_cost, which is the member's price past
 * the allowance. `throwable_free` is that row's monthly_free_without_vip. The
 * route sends the live figures; scripts/check-reward-catalog-drift.mjs (a
 * required check) compares this printed copy with production.
 */
export const VIP_WALL_PRICES = Object.freeze({
  rabbit_hunt: 10,
  time_bank_seconds: 15,
  throwable: 2,
  throwable_free: 10,
  all_in_squeeze: 10,
});

/**
 * The 24-hour Hub passes. fn_premium_pass_catalog prices them and the route sends
 * what it says; until it answers, this is the printed copy a required check
 * compares with that catalog (scripts/check-reward-catalog-drift.mjs).
 */
export const VIP_WALL_PASS_KEYS = Object.freeze(
  ['bankroll_pro', 'poker_near_me', 'personal_assistant', 'lives', 'gto_training']
);

/** The passes that open every feature at once. The route sends their prices too. */
export const VIP_WALL_ALL_ACCESS_KEYS = Object.freeze([DAY_ALL_ACCESS, WEEK_ALL_ACCESS]);

const count = (n) => Number(n).toLocaleString('en-US');
const diamonds = (n) => `${count(n)} ${Number(n) === 1 ? 'Diamond' : 'Diamonds'}`;
// A pass the catalog no longer sells has no price.
const dayPass = (key) => (p) => (p[key] === null ? NOT_SOLD : `${diamonds(p[key])} A Day`);
const NOT_SOLD = 'Not Sold';
/** pages/api/cron/vip-stipend.js pays Lifetime VIP this each month. */
const LIFETIME_MONTHLY_DIAMONDS = 2000;
const MONTHLY_PRICE = `$${VIP_INTRO_OFFER.regularCents / 100}`;

/**
 * smarter_private.daily_v1_reward_terms, version 2 (from December 24, 2026): the
 * seven check-ins of a perfect week and the daily mission, for each member.
 * Copied from DAILY_REWARD_TERMS (src/config/diamondRewards.js), which a law
 * compares: importing it would ship the whole reward catalog in every prompt.
 */
const DAILY_TERMS = Object.freeze({
  free: { checkIn: [5, 5, 10, 10, 15, 15, 40], mission: 5 },
  vip: { checkIn: [10, 10, 20, 20, 30, 30, 80], mission: 10 },
});
const perfectWeek = ({ checkIn, mission }) => checkIn.reduce((sum, day) => sum + day + mission, 0);
export const DAILY_WEEK = Object.freeze({ free: perfectWeek(DAILY_TERMS.free), vip: perfectWeek(DAILY_TERMS.vip) });

export const VIP_WALL_GROUPS = Object.freeze([
  { id: 'month', title: 'Every Month', art: 'store-diamonds-seal' },
  { id: 'table', title: 'At The Table', art: 'poker_cash-seal' },
  { id: 'edge', title: 'Your Edge', art: 'players-seal' },
  { id: 'training', title: 'Training', art: 'jarvis-seal' },
  { id: 'tools', title: 'Tools', art: 'bankroll-seal' },
  { id: 'rewards', title: 'Rewards', art: 'store-rewards-seal' },
  { id: 'status', title: 'Status', art: 'preflop-achievements-seal' },
  { id: 'service', title: 'Service', art: 'settings-seal' },
]);

/* `card: true` rows come with each paid card month, so Lifetime does not list
   them; `lifetimeOnly` is the reverse. `lifetime` is the detail when Lifetime VIP gets more. `meter` names the
   allowance a member's own usage is shown against; `gate` the Hub gate a row opens. */
const ROWS = [
  // ── Every Month ──
  { id: 'promo-chips', group: 'month', live: true, card: true,
    label: `${VIP_SIGNUP_PROMO.renewalChips} Promo Chips`,
    detail: `With Every ${MONTHLY_PRICE} Charge. ${VIP_SIGNUP_PROMO.chips} With The $${VIP_SIGNUP_PROMO.priceUsd} First Month`,
    without: () => NOT_SOLD },
  { id: 'monthly-diamonds', group: 'month', live: true, card: true,
    label: `${count(VIP_SIGNUP_PROMO.renewalDiamonds)} Diamonds`,
    detail: 'Paid With Every Charge, Starting With The First',
    without: () => NOT_SOLD },
  { id: 'lifetime-diamonds', group: 'month', live: true, lifetimeOnly: true,
    label: `${count(LIFETIME_MONTHLY_DIAMONDS)} Diamonds`,
    detail: 'Issued On The First Of Each Month. Unused Ones Expire After 90 Days',
    without: () => NOT_SOLD },

  // ── At The Table ──
  { id: 'rabbit-hunt', group: 'table', live: true, meter: 'rabbitHunts',
    label: 'Rabbit Hunt',
    detail: `${count(VIP_MONTHLY_ALLOWANCES.rabbitHunts)} A Month`, lifetime: 'Unlimited',
    without: (p) => `${diamonds(p.rabbit_hunt)} Each` },
  { id: 'time-bank', group: 'table', live: true, meter: 'timeBanks',
    label: 'Time Bank',
    detail: `${count(VIP_MONTHLY_ALLOWANCES.timeBanks)} A Month, ${VIP_MONTHLY_ALLOWANCES.timeBankSecondsPerUse} Seconds Each`,
    lifetime: 'Unlimited',
    without: (p) => `${diamonds(p.time_bank_seconds)} Each` },
  { id: 'squeeze', group: 'table', live: true,
    label: 'Card Squeeze', detail: 'Included On Your All-Ins',
    without: (p) => `${diamonds(p.all_in_squeeze)} A Session` },
  { id: 'throwables', group: 'table', live: true, meter: 'throwables',
    label: 'Throwables',
    detail: `${count(VIP_MONTHLY_ALLOWANCES.throwables)} A Month`, lifetime: 'Unlimited',
    without: (p) => `${count(p.throwable_free)} Free A Month, Then ${diamonds(p.throwable)} Each` },
  { id: 'emojis-and-tags', group: 'table', live: false,
    label: 'Emojis And Player Tags', detail: 'Every Pack', without: () => 'Sold By The Pack',
    waitingOn: 'The table emoji picker is not mounted on any Club Arena screen and no screen uses the player tag pack.' },

  // ── Your Edge ──
  { id: 'player-hud', group: 'edge', live: false,
    label: 'Player HUD', detail: 'Every Game Type', without: () => 'Pass Only',
    waitingOn: 'Beta: one account is switched on (player_hud_beta_users).' },
  { id: 'session-recap', group: 'edge', live: false,
    label: 'Session Recap', detail: 'After Every Session', without: () => 'Pass Only',
    waitingOn: 'No VIP gate exists; the recap is not a card perk yet.' },
  { id: 'hand-history', group: 'edge', live: true,
    label: 'Hand History And Replayer', detail: 'Every Hand In Full', without: () => 'Last 7 Days In Full, Then Results' },
  { id: 'player-notes', group: 'edge', live: true,
    label: 'Player Notes', detail: 'Unlimited', without: () => `${PLAYER_NOTES_FREE} Free` },
  { id: 'advanced-stats', group: 'edge', live: true,
    label: 'Advanced Stats', detail: 'Positions, 3-Bet, C-Bet And Aggression', without: () => 'Headline Stats And Results' },

  // ── Training ──
  { id: 'gto-training', group: 'training', live: true,
    label: 'GTO Training', detail: 'Postflop, Levels 4 To 10 And Autopilot',
    gate: 'gto_training', without: dayPass('gto_training') },
  { id: 'preflop-charts', group: 'training', live: false,
    label: 'Preflop Charts', detail: 'Every Chart And Stack Depth', without: () => 'Starter Charts',
    waitingOn: 'The gate is built but every chart is open to everyone.' },
  { id: 'personal-assistant', group: 'training', live: true,
    label: 'Personal Assistant And Jarvis', detail: 'Hand Reader, Scenarios And Leak Finder',
    gate: 'personal_assistant', without: dayPass('personal_assistant') },
  { id: 'trivia', group: 'training', live: true,
    label: 'Trivia', detail: 'Every Paid Game And Hint Free',
    without: () => `${diamonds(TRIVIA_ENTRY_DIAMONDS)} A Game` },

  // ── Tools ──
  { id: 'bankroll', group: 'tools', live: true,
    label: 'Bankroll Manager', detail: 'Analytics, Reports And Receipt Scanner',
    gate: 'bankroll_pro', without: dayPass('bankroll_pro') },
  { id: 'poker-near-me', group: 'tools', live: true,
    label: 'Poker Near Me', detail: 'Road Trip Planner And Trip Cost Calculator',
    gate: 'poker_near_me', without: dayPass('poker_near_me') },
  { id: 'lives', group: 'tools', live: true,
    label: 'Lives', detail: 'Go Live And Chat',
    gate: 'lives', without: dayPass('lives') },

  // ── Rewards ──
  { id: 'daily-diamonds', group: 'rewards', live: true,
    label: 'Double Daily Diamonds', detail: `Up To ${count(DAILY_WEEK.vip)} A Week`,
    without: () => `Up To ${count(DAILY_WEEK.free)} A Week` },
  { id: 'streak-protection', group: 'rewards', live: true,
    label: 'Streak Protection', detail: 'One Missed Day In Seven Forgiven', without: () => 'Bought With Diamonds' },
  { id: 'vip-freeroll', group: 'rewards', live: false,
    label: 'Weekly VIP Freeroll', detail: 'Free Seat', without: () => 'Diamond Entry',
    waitingOn: 'No VIP-only event has been created.' },
  { id: 'pack-bonus', group: 'rewards', live: true,
    label: 'Diamond Pack Bonus', detail: 'On Every Pack', without: () => 'Bigger Packs Only' },

  // ── Status ──
  { id: 'vip-tag', group: 'status', live: true,
    label: 'VIP Tag', detail: 'On Your Leaderboard Rows', without: () => NOT_SOLD },
  { id: 'vip-crest', group: 'status', live: false,
    label: 'VIP Crest', detail: 'Seat, Profile And Leaderboards', without: () => NOT_SOLD,
    waitingOn: 'No crest is drawn on the seat; only the leaderboard VIP tag exists.' },
  { id: 'table-designs', group: 'status', live: true,
    label: 'Felts, Card Backs And Skins', detail: 'Every VIP Design While Subscribed',
    lifetime: 'Every Design, Current And Future',
    without: () => 'Bought One By One' },
  // The avatar builder and its pass are off (CUSTOM_AVATAR_CREATION_OPEN, passes.mjs).
  { id: 'vip-avatars', group: 'status', live: true,
    label: 'VIP Avatars', detail: 'Every VIP Avatar In The Library', without: () => 'Free Avatars' },
  { id: 'monthly-cosmetic', group: 'status', live: true, card: true,
    label: 'Frames And Auras To Keep', detail: 'One Each Paid Month, And A Loyalty Frame At 3, 6 And 12', without: () => NOT_SOLD },

  // ── Service ──
  { id: 'no-adverts', group: 'service', live: false,
    label: 'No Adverts', detail: 'Everywhere', without: () => NOT_SOLD,
    waitingOn: 'VIP members see house adverts by the owner ruling of August 27, 2026 (src/lib/hubAds.js).' },
  { id: 'priority-support', group: 'service', live: false,
    label: 'Priority Support', detail: 'Front Of The Queue', without: () => NOT_SOLD,
    waitingOn: 'Tickets carry no priority.' },
];

export const VIP_WALL_ROWS = Object.freeze(ROWS.map((row) => Object.freeze(row)));

/**
 * Server prices over the fallback; anything that is not a real price is ignored.
 * A pass the server names as null is not for sale and stays null.
 */
export function vipWallPrices(serverPrices) {
  const prices = { ...VIP_WALL_PRICES };
  for (const key of VIP_WALL_PASS_KEYS) prices[key] = DAY_PASS_DIAMONDS[key];
  for (const key of Object.keys(prices)) {
    const value = serverPrices?.[key];
    if (Number.isSafeInteger(value) && value >= 0) prices[key] = value;
    else if (value === null && VIP_WALL_PASS_KEYS.includes(key)) prices[key] = null;
  }
  return prices;
}

/**
 * The rows a player may be shown, as plain text. This is the only reader a
 * player surface may use: a row that is not live never leaves it.
 */
export function visibleVipWallRows({ lifetime = false, prices } = {}) {
  const live = vipWallPrices(prices);
  return VIP_WALL_ROWS
    .filter((row) => row.live === true && !(lifetime ? row.card : row.lifetimeOnly))
    .map((row) => ({
      id: row.id,
      group: row.group,
      label: row.label,
      detail: lifetime && row.lifetime ? row.lifetime : row.detail,
      without: row.without(live),
      ...(row.meter ? { meter: row.meter } : {}),
    }));
}

/** The same rows under their group headings; a group with nothing live is absent. */
export function visibleVipWall(options) {
  const rows = visibleVipWallRows(options);
  return VIP_WALL_GROUPS
    .map((group) => ({ ...group, rows: rows.filter((row) => row.group === group.id) }))
    .filter((group) => group.rows.length > 0);
}

/**
 * The All-Access passes on sale, for a player without the card. Only what the
 * server priced: a pass its catalog does not hold is absent.
 */
export function vipWallAllAccess(serverPrices) {
  return VIP_WALL_ALL_ACCESS_KEYS
    .filter((key) => Number.isSafeInteger(serverPrices?.[key]) && serverPrices[key] > 0)
    .map((key) => ({ id: key, label: `All Access, ${passLength(PRINTED_PASSES[key].hours)}`, price: diamonds(serverPrices[key]) }));
}

/** Named rows for a prompt, in the order asked; an id that is not live is dropped. */
export function vipWallHighlights(ids, options) {
  const rows = visibleVipWallRows(options);
  return ids.map((id) => rows.find((row) => row.id === id)).filter(Boolean);
}

/** The rows a feature's own gate shows: that feature first, then the staples. */
export function vipWallGateRowIds(featureKey) {
  const own = VIP_WALL_ROWS.find((row) => row.gate === featureKey);
  return [own?.id, 'monthly-diamonds', 'rabbit-hunt'].filter(Boolean);
}

/** The four rows a general upgrade prompt shows. */
export const VIP_PROMPT_ROW_IDS = Object.freeze(['monthly-diamonds', 'rabbit-hunt', 'time-bank', 'gto-training']);
