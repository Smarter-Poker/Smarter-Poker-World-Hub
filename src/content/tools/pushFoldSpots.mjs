/**
 * SHORT-STACK PUSH/FOLD SPOTS CONTENT BANK
 * ============================================================================
 * Pure isomorphic ESM module powering /tools/push-fold/[slug] (12 spots).
 *
 * No range and no percentage is typed in this file. Each spot names a stack, a
 * seat and an ante; every figure and every sentence that carries a figure is
 * built from src/lib/poker/tools/push-fold-calculator.mjs, the same module the
 * calculator page reads, so a spot page and the calculator cannot disagree.
 *
 * Small blind against big blind is the heads-up push or fold Nash equilibrium.
 * Every other seat is an APPROXIMATE single-caller chart and its title, h1 and
 * labels say so. It is never called Nash, exact, solved or verified.
 *
 * House style: Strict Title Case, zero em/en dashes, SEO titles <= 44 chars.
 */
import {
  PUSH_FOLD_CHART_METHOD_LINE,
  PUSH_FOLD_NOT_MODELLED_LINE,
  PUSH_FOLD_SB_METHOD_LINE,
  solvePushFold,
} from '../../lib/poker/tools/push-fold-calculator.mjs';

export const PUSH_FOLD_MATRIX_RANKS = Object.freeze([
  'A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2',
]);

const RANK_INDEX = Object.freeze(
  Object.fromEntries(PUSH_FOLD_MATRIX_RANKS.map((r, i) => [r, i])),
);

export function parsePushFoldRangeSet(rangeStr) {
  const hands = new Set();
  for (const raw of String(rangeStr || '').split(',')) {
    const tok = raw.trim();
    if (!tok) continue;
    let m;
    if ((m = /^([AKQJT98765432])\1\+$/.exec(tok))) {
      const start = RANK_INDEX[m[1]];
      for (let i = 0; i <= start; i += 1) {
        hands.add(PUSH_FOLD_MATRIX_RANKS[i] + PUSH_FOLD_MATRIX_RANKS[i]);
      }
    } else if ((m = /^([AKQJT98765432])\1$/.exec(tok))) {
      hands.add(tok);
    } else if ((m = /^([AKQJT98765432])([AKQJT98765432])([so])\+$/.exec(tok))) {
      const hi = RANK_INDEX[m[1]];
      const lo = RANK_INDEX[m[2]];
      const t = m[3];
      for (let j = hi + 1; j <= lo; j += 1) {
        hands.add(PUSH_FOLD_MATRIX_RANKS[hi] + PUSH_FOLD_MATRIX_RANKS[j] + t);
      }
    } else if ((m = /^([AKQJT98765432])([AKQJT98765432])([so])$/.exec(tok))) {
      hands.add(tok);
    }
  }
  return hands;
}

const SEAT_NAMES = Object.freeze({
  BTN: 'Button (BTN)',
  CO: 'Cutoff (CO)',
  HJ: 'Hijack (HJ)',
  MP: 'Under The Gun (UTG 6-Max)',
  SB: 'Small Blind Vs Big Blind (SB Vs BB)',
});

/**
 * The 12 published spots. `seat` is the module's seat key; `position` is the
 * label the page prints. A six-handed under-the-gun seat has five players left
 * to act, which is the module's MP seat.
 */
const SPOT_DEFINITIONS = Object.freeze([
  { slug: '5bb-btn-push-fold', stackBb: 5, seat: 'BTN', position: 'BTN', relatedSlugs: ['8bb-btn-push-fold', '10bb-btn-push-fold', '10bb-sb-vs-bb-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '8bb-btn-push-fold', stackBb: 8, seat: 'BTN', position: 'BTN', relatedSlugs: ['5bb-btn-push-fold', '10bb-btn-push-fold', '12bb-btn-push-fold', '8bb-utg-push-fold'] },
  { slug: '10bb-btn-push-fold', stackBb: 10, seat: 'BTN', position: 'BTN', relatedSlugs: ['8bb-btn-push-fold', '12bb-btn-push-fold', '10bb-co-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '12bb-btn-push-fold', stackBb: 12, seat: 'BTN', position: 'BTN', relatedSlugs: ['10bb-btn-push-fold', '15bb-btn-push-fold', '12bb-hj-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '15bb-btn-push-fold', stackBb: 15, seat: 'BTN', position: 'BTN', relatedSlugs: ['12bb-btn-push-fold', '20bb-btn-push-fold', '15bb-sb-vs-bb-push-fold', '10bb-btn-push-fold'] },
  { slug: '20bb-btn-push-fold', stackBb: 20, seat: 'BTN', position: 'BTN', relatedSlugs: ['15bb-btn-push-fold', '12bb-btn-push-fold', '15bb-sb-vs-bb-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '10bb-sb-vs-bb-push-fold', stackBb: 10, seat: 'SB', position: 'SB Vs BB', relatedSlugs: ['15bb-sb-vs-bb-push-fold', '10bb-btn-push-fold', '5bb-btn-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '15bb-sb-vs-bb-push-fold', stackBb: 15, seat: 'SB', position: 'SB Vs BB', relatedSlugs: ['10bb-sb-vs-bb-push-fold', '15bb-btn-push-fold', '12bb-btn-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '10bb-co-push-fold', stackBb: 10, seat: 'CO', position: 'CO', relatedSlugs: ['10bb-btn-push-fold', '12bb-hj-push-fold', '8bb-utg-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '12bb-hj-push-fold', stackBb: 12, seat: 'HJ', position: 'HJ', relatedSlugs: ['10bb-co-push-fold', '12bb-btn-push-fold', '8bb-utg-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '8bb-utg-push-fold', stackBb: 8, seat: 'MP', position: 'UTG (6-Max)', relatedSlugs: ['8bb-btn-push-fold', '12bb-hj-push-fold', '10bb-co-push-fold', '10bb-bubble-icm-push-fold'] },
  { slug: '10bb-bubble-icm-push-fold', stackBb: 10, seat: 'BTN', position: 'BTN (Bubble ICM)', bubble: true, relatedSlugs: ['10bb-btn-push-fold', '10bb-sb-vs-bb-push-fold', '8bb-btn-push-fold', '12bb-btn-push-fold'] },
]);

const pct = (n) => `${n.toFixed(1)}%`;

function buildSpot(def) {
  const solved = solvePushFold({ stackBb: def.stackBb, position: def.seat, ante: 'bba' });
  const shortSeat = def.position.split(' (')[0];
  const shovePct = pct(solved.shovePct);
  const bbCallPct = pct(solved.bbCallPct);
  const dead = solved.deadMoneyBb.toFixed(1);
  const kind = solved.isNash ? 'Heads-Up Nash' : 'Approximate';
  const players = `${solved.playersBehind} ${solved.playersBehind === 1 ? 'Player' : 'Players'} Left To Act`;

  let title;
  let h1;
  let description;
  if (def.bubble) {
    title = '10BB Bubble ICM Push Fold Guide';
    h1 = '10BB Tournament Bubble ICM Push/Fold Strategy Guide';
    description = `10BB Bubble Push/Fold Guide: The Chip EV Baseline Is An Approximate ${shovePct} Button Push And ${bbCallPct} Big Blind Call (Single-Caller Model, Not Nash). ICM Tightens Both Ranges.`;
  } else if (solved.isNash) {
    title = `${def.stackBb}BB SB Vs BB Push Fold Nash Chart`;
    h1 = `${def.stackBb}BB Small Blind Vs Big Blind (SB Vs BB) Push/Fold Nash Chart`;
    description = `${def.stackBb}BB Small Blind Vs Big Blind With A Big Blind Ante: Heads-Up Push Or Fold Nash Equilibrium Is A ${shovePct} Push And A ${bbCallPct} Big Blind Call. Full 13x13 Grid And Both Ranges.`;
  } else {
    title = `${def.stackBb}BB ${shortSeat} Push Fold Chart Guide`;
    h1 = `${def.stackBb}BB ${SEAT_NAMES[def.seat]} Push/Fold Chart (Approximate)`;
    description = `${def.stackBb}BB ${SEAT_NAMES[def.seat]} Push/Fold Chart With A Big Blind Ante: Approximate ${shovePct} Push Range And ${bbCallPct} Big Blind Call Range From A Single-Caller Model. Not A Multi-Player Nash Solve.`;
  }

  const takeaways = [
    `At ${def.stackBb}BB Effective With A 1BB Big Blind Ante There Is ${dead}BB Of Dead Money In The Pot Before The Push, And ${players}.`,
    `${kind} Push Range: ${shovePct} Of Hands (${solved.shoveCombos} Of 1,326 Combos). ${kind} Big Blind Call Range: ${bbCallPct} (${solved.bbCallCombos} Combos).`,
    `A Push With No Showdown Equity Breaks Even When Everyone Folds ${solved.zeroEquityFoldPct.toFixed(1)}% Of The Time: ${def.stackBb} / (${def.stackBb} + ${dead}).`,
    solved.isNash
      ? 'This Is A Two-Player Spot, So The Ranges Are The Nash Equilibrium Of Heads-Up Push Or Fold. Limps And Small Raises Are Not Part Of That Game.'
      : 'This Seat Has More Than One Player Left To Act. The Ranges Come From A Simplified Model In Which At Most One Player Calls, So Treat Them As A Study Aid, Not A Solved Answer.',
  ];
  if (def.bubble) {
    takeaways.push('On A Money Bubble Or A Steep Pay Jump, Losing Your Stack Costs More Prize Equity Than Doubling Up Gains, So Both The Pushing And The Calling Range Are Tighter Than This Chip EV Baseline.');
  }

  const faqs = [
    {
      q: `How Wide Is The ${def.stackBb}BB ${shortSeat} Push Range With A Big Blind Ante?`,
      a: `${kind} Push Range: ${shovePct} Of Hands (${solved.shoveCombos} Combos): ${solved.shoveRange}.`,
    },
    {
      q: `How Wide Does The Big Blind Call A ${def.stackBb}BB ${shortSeat} Push?`,
      a: `${kind} Big Blind Call Range: ${bbCallPct} Of Hands (${solved.bbCallCombos} Combos): ${solved.bbCallRange}.`,
    },
    solved.isNash
      ? {
          q: 'How Were These Ranges Computed?',
          a: `${PUSH_FOLD_SB_METHOD_LINE} ${PUSH_FOLD_NOT_MODELLED_LINE}`,
        }
      : {
          q: 'Is This A Nash Equilibrium Chart?',
          a: `No. ${PUSH_FOLD_CHART_METHOD_LINE} ${PUSH_FOLD_NOT_MODELLED_LINE}`,
        },
  ];
  if (def.bubble) {
    faqs.push({
      q: 'What Is Bubble Factor In Tournament Poker?',
      a: 'Bubble Factor Compares The Prize Equity You Lose When You Bust With The Prize Equity You Gain When You Double. A Value Above One Means You Need More Than Pot Odds To Call. Enter Every Stack And The Payouts Into The Smarter.Poker ICM Calculator To Compute It For A Real Table.',
    });
  }

  return Object.freeze({
    slug: def.slug,
    title,
    description,
    h1,
    stackBb: def.stackBb,
    position: def.position,
    seat: def.seat,
    ...(def.bubble ? { defenseModel: 'Chip EV Baseline' } : {}),
    anteModel: 'Big Blind Ante (1BB Dead)',
    isNash: solved.isNash,
    modelLabel: solved.modelLabel,
    methodLine: solved.methodLine,
    notModelledLine: PUSH_FOLD_NOT_MODELLED_LINE,
    shovePct,
    shoveRange: solved.shoveRange,
    bbCallPct,
    bbCallRange: solved.bbCallRange,
    icmAdjustment: 'ICM Is Not Modelled Here. On A Bubble Or A Steep Pay Jump, Tighten Both Ranges, And More So When The Players Behind Cover You. Use The ICM Calculator With The Real Stacks And Payouts.',
    pkoAdjustment: 'Bounties Are Not Modelled Here. When The Players Behind Cover You In A Knockout Event They Call Wider For Your Bounty, So Pushes That Rely On Folds Lose Value.',
    takeaways: Object.freeze(takeaways),
    faqs: Object.freeze(faqs.map((f) => Object.freeze(f))),
    relatedSlugs: Object.freeze([...def.relatedSlugs]),
  });
}

export const PUSH_FOLD_SPOTS = Object.freeze(SPOT_DEFINITIONS.map(buildSpot));

export function getPushFoldSpot(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  return PUSH_FOLD_SPOTS.find((spot) => spot.slug === normalized) || null;
}
