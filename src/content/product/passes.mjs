/**
 * What a VIP gate costs, in words a page may print.
 *
 * Small on purpose: a public page that quotes a pass price imports this file
 * and nothing else. The price charged is public.fn_premium_pass_catalog() in the
 * database, which a public page cannot read, so scripts/check-reward-catalog-drift.mjs
 * (a required check) compares these numbers with it on every pull request.
 */
import { VIP_INTRO_OFFER } from '../../lib/store/vipIntroOffer.mjs';

/**
 * CREATING A CUSTOM AVATAR IS OFF (Dan, 2026-12-31): "just hide the custom avatar
 * creation for now. it has too many bugs and is too expensive to run. Hid it
 * everywhere it currently exists so nobody has access to it".
 *
 * One switch: every button, the four /api/avatar routes, the VIP list and the
 * avatar pass read it. Portraits already saved keep working. Poker Arena has its
 * own (src/components/customization/customAvatarCreation.ts). Turning it back on also needs its
 * price below and its key in VIP_WALL_PASS_KEYS.
 * Pinned by __tests__/custom-avatar-creation-is-off.law.test.mjs.
 */
export const CUSTOM_AVATAR_CREATION_OPEN = false;
/** Passes the database catalog still lists and we do not sell. */
export const PASSES_NOT_SOLD = Object.freeze(CUSTOM_AVATAR_CREATION_OPEN ? [] : ['custom_avatar']);
/** What every /api/avatar route answers while the switch is off. */
export const AVATAR_CREATION_OFF = Object.freeze({ success: false, code: 'AVATAR_CREATION_OFF', error: 'Custom Avatar Creation Is Not Available Right Now.' });

export const PASS_HOURS = 24;
/** The All-Access pass, by the two lengths it is sold in, and their catalog keys. */
export const DAY_ALL_ACCESS = 'daily_unlock_all';
export const WEEK_ALL_ACCESS = 'weekly_unlock_all';
export const DAY_PASS_DIAMONDS = Object.freeze({
  bankroll_pro: 25,
  poker_near_me: 25,
  personal_assistant: 100,
  lives: 25,
  gto_training: 25,
  daily_unlock_all: 150,
});
/** Every pass we print, with its own length. The drift check compares both numbers. */
export const PRINTED_PASSES = Object.freeze({
  ...Object.fromEntries(Object.entries(DAY_PASS_DIAMONDS)
    .map(([key, diamonds]) => [key, Object.freeze({ diamonds, hours: PASS_HOURS })])),
  [WEEK_ALL_ACCESS]: Object.freeze({ diamonds: 600, hours: 168 }),
});

const wholeDays = (hours) => (hours > 24 && hours % 24 === 0 ? hours / 24 : null);
/** 24 is "24 Hours", 168 is "7 Days". */
export const passLength = (hours) => (wholeDays(hours) ? `${wholeDays(hours)} Days` : `${hours} Hours`);
/** The same, before a noun: "24-Hour", "7-Day". */
export const passLengthName = (hours) => (wholeDays(hours) ? `${wholeDays(hours)}-Day` : `${hours}-Hour`);

/** "25 Diamonds Per 24 Hours" */
export const passPrice = (key) => `${DAY_PASS_DIAMONDS[key]} Diamonds Per ${PASS_HOURS} Hours`;
/** "VIP Or 25 Diamonds Per 24 Hours", for a table cell. */
export const vipOrPass = (key) => `VIP Or ${passPrice(key)}`;
/** "VIP Or A 24-Hour Pass For 25 Diamonds", for a sentence. */
export const vipOrPassSentence = (key) => `VIP Or A ${PASS_HOURS}-Hour Pass For ${DAY_PASS_DIAMONDS[key]} Diamonds`;

/** Both All-Access lengths, for a sentence in lower case. */
export const PASS_LENGTHS = Object.freeze({
  day: passLength(PASS_HOURS).toLowerCase(),
  week: passLength(PRINTED_PASSES[WEEK_ALL_ACCESS].hours).toLowerCase(),
});

/** "The All-Access Pass Opens Every Feature That Has A Pass: 24 Hours For 150 Diamonds, Or 7 Days For 600 Diamonds" */
export const allAccessSentence = () => `The All-Access Pass Opens Every Feature That Has A Pass: ${[DAY_ALL_ACCESS, WEEK_ALL_ACCESS]
  .map((key) => `${passLength(PRINTED_PASSES[key].hours)} For ${PRINTED_PASSES[key].diamonds} Diamonds`).join(', Or ')}`;

/** "$1 For The First Month, Then $20 A Month", from the checkout's own terms. */
export const VIP_MONTHLY_PRICE =
  `$${VIP_INTRO_OFFER.firstPeriodCents / 100} For The First Month, Then $${VIP_INTRO_OFFER.regularCents / 100} A Month`;

/** Training: levels a free account can play (LevelSelector.tsx). */
export const TRAINING_FREE_LEVELS = 3;
/** Trivia: diamonds charged by the database when a paid mode starts. VIP pays nothing. */
export const TRIVIA_ENTRY_DIAMONDS = 10;
