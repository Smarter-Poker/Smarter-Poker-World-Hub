/**
 * POKER ACADEMY SESSION COACHING (pure, client-safe)
 * ===========================================================================
 * Reads a graduate's recent Club Arena No-Limit Hold'em hands (the slim rows
 * of public.academy_recent_holdem_hands: who acted, on which street, which
 * action, how many chips, and the winners) and names the most costly of
 * three common beginner mistakes, with the lesson that fixes it.
 *
 * Kept deliberately simple and explainable. Every losing hand is put in at
 * most one bucket, checked in this order:
 *   1. CALLED LATE   the player called a bet on the turn or river and lost
 *                    the hand            -> Work Out the Price of a Call
 *   2. LIMPED        the player's first voluntary action before the flop was
 *                    a call with no raise in front (a limp) -> Be First to Raise
 *   3. LOOSE ENTRY   the player put chips in before the flop by choice and
 *                    lost the hand       -> Fold and Wait for a Better Spot
 * A bucket's cost is the big blinds lost in its hands (chips won minus chips
 * put in, uncalled chips returned; see chipsPutIn for how amounts are read).
 * The coaching names the costliest bucket
 * once at least MIN_HANDS hands were read and the bucket holds at least
 * MIN_LEAK_HANDS hands and MIN_LEAK_BB big blinds. Otherwise it says there
 * is not enough to go on yet. Blinds posted (forced) are never a "choice".
 * Nothing here reads or filters a horse flag: every seat is a player.
 * ===========================================================================
 */

import { getLessonMetaById } from '../../content/academy/curriculum.js';
import { lessonHrefForTopic, lessonIdForTopic } from '../../content/academy/lessonRegistry.mjs';

export const COACHING_WINDOW_DAYS = 14;
export const COACHING_HAND_LIMIT = 150;
export const MIN_HANDS = 20;
export const MIN_LEAK_HANDS = 3;
export const MIN_LEAK_BB = 5;

export const COACHING_LEAKS = Object.freeze({
  'called-late': Object.freeze({
    title: 'Calling Bets On The Turn And River',
    topic: 'price-of-a-call',
    advice: 'Before you call late in a hand, work out the price: what you must call, how big the pot will be, and how often you need to win.',
  }),
  limped: Object.freeze({
    title: 'Limping Into Pots',
    topic: 'be-first-to-raise',
    advice: 'When everyone folds to you and your hand is worth playing, raise. Just calling the big blind invites everyone in and gives up the pot you could win now.',
  }),
  'loose-entry': Object.freeze({
    title: 'Playing Too Many Starting Hands',
    topic: 'fold-and-wait',
    advice: 'Weak starting hands lose chips over time. Fold more of them, especially from the early seats, and wait for a better spot.',
  }),
});

const FORCED = new Set(['sb', 'bb', 'ante', 'straddle', 'post', 'blind', 'small_blind', 'big_blind', 'dead']);
const AGGRESSIVE = new Set(['raise', 'bet', 'all_in', 'allin']);
const VOLUNTARY = new Set(['call', 'raise', 'bet', 'all_in', 'allin']);

function amountOf(action) {
  const n = Number(action?.amount);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Chips one player put into the pot, from their own actions in order. Club
 * Arena records a call or a posted blind as the chips added by that action,
 * and a bet, raise or all-in as the player's TOTAL for that street (a small
 * blind of 1 who raises to 11 adds 10, not 11). Antes and dead posts go
 * straight to the pot and never count toward the street total. An uncalled
 * bet comes back as a 'return'. Checked against pot_size on 3,000 production
 * hands (2026-12-11): this reading matches every one of them.
 */
const STREET_TOTAL = new Set(['raise', 'bet', 'all_in', 'allin']);
export function chipsPutIn(playerActions) {
  const onStreet = new Map();
  let total = 0;
  for (const a of Array.isArray(playerActions) ? playerActions : []) {
    const kind = String(a?.action || '').toLowerCase();
    const amount = amountOf(a);
    const stage = String(a?.stage || '').toLowerCase();
    const before = onStreet.get(stage) || 0;
    if (kind === 'return') total -= amount;
    else if (kind === 'ante' || a?.dead === true) total += amount;
    else if (STREET_TOTAL.has(kind)) {
      const added = Math.max(0, amount - before);
      total += added;
      onStreet.set(stage, before + added);
    } else {
      total += amount;
      onStreet.set(stage, before + amount);
    }
  }
  return total;
}

function isForced(action) {
  return action?.origin === 'forced' || FORCED.has(String(action?.action || '').toLowerCase());
}

/** One hand from the player's side, or null when the player is not in it. */
export function readHandForPlayer(hand, userId) {
  const actions = Array.isArray(hand?.actions) ? hand.actions : [];
  const mine = actions.filter((a) => a?.userId === userId);
  if (mine.length === 0) return null;
  const bigBlind = Number(hand?.big_blind ?? hand?.bigBlind);
  if (!Number.isFinite(bigBlind) || bigBlind <= 0) return null;
  const invested = chipsPutIn(mine);
  const won = (Array.isArray(hand?.winners) ? hand.winners : [])
    .filter((w) => w?.userId === userId).reduce((sum, w) => sum + amountOf(w), 0);
  const netBb = (won - invested) / bigBlind;

  const preflop = actions.filter((a) => String(a?.stage || '').toLowerCase() === 'preflop');
  let firstVoluntary = null;
  let raisedBefore = false;
  for (const a of preflop) {
    const kind = String(a.action || '').toLowerCase();
    if (a.userId === userId && !isForced(a) && VOLUNTARY.has(kind)) { firstVoluntary = kind; break; }
    if (a.userId !== userId && !isForced(a) && AGGRESSIVE.has(kind)) raisedBefore = true;
  }
  const calledLate = mine.some((a) => ['turn', 'river'].includes(String(a.stage || '').toLowerCase())
    && String(a.action || '').toLowerCase() === 'call' && amountOf(a) > 0);
  return {
    netBb,
    lost: netBb < 0,
    voluntary: firstVoluntary !== null,
    limped: firstVoluntary === 'call' && !raisedBefore,
    calledLate,
  };
}

/** The bucket a losing hand counts toward, or null. */
export function leakForHand(read) {
  if (!read?.lost) return null;
  if (read.calledLate) return 'called-late';
  if (read.limped) return 'limped';
  if (read.voluntary) return 'loose-entry';
  return null;
}

const round1 = (n) => Math.round(n * 10) / 10;

const STREET_ORDER = Object.freeze(['preflop', 'flop', 'turn', 'river']);
const STREET_LABELS = Object.freeze({
  preflop: 'Preflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
});
const ACTION_LABELS = Object.freeze({
  sb: 'Small Blind',
  small_blind: 'Small Blind',
  bb: 'Big Blind',
  big_blind: 'Big Blind',
  ante: 'Ante',
  straddle: 'Straddle',
  post: 'Post Blind',
  blind: 'Post Blind',
  dead: 'Dead Blind',
  check: 'Check',
  call: 'Call',
  bet: 'Bet',
  raise: 'Raise',
  all_in: 'All-In',
  allin: 'All-In',
  fold: 'Fold',
  return: 'Uncalled Bet Returned',
});

function formatActionLabel(rawAction) {
  const key = String(rawAction || '').trim().toLowerCase();
  return ACTION_LABELS[key] || 'Act';
}

function safePlayedDate(hand) {
  const raw = hand?.played_at ?? hand?.playedAt;
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : null;
}

function inferHeroPosition(actions, userId) {
  const preflop = actions.filter((a) => String(a?.stage || '').toLowerCase() === 'preflop');
  for (const a of preflop) {
    if (a?.userId !== userId) continue;
    const kind = String(a.action || '').toLowerCase();
    if (kind === 'sb' || kind === 'small_blind') return 'Small Blind';
    if (kind === 'bb' || kind === 'big_blind') return 'Big Blind';
  }
  const voluntaryActors = [];
  for (const a of preflop) {
    if (isForced(a)) continue;
    if (typeof a?.userId !== 'string' || !a.userId) continue;
    if (!voluntaryActors.includes(a.userId)) voluntaryActors.push(a.userId);
  }
  const idx = voluntaryActors.indexOf(userId);
  if (idx === 0) return 'Early Position';
  if (idx > 0 && idx === voluntaryActors.length - 1) return 'Late Position';
  return 'Middle Position';
}

function mistakeSummaryForLeak(leakId, costBb) {
  if (leakId === 'called-late') {
    return `Hero Called A Late-Street Bet And Lost ${costBb} Big Blinds. Work Out The Pot Price Before Calling On The Turn Or River.`;
  }
  if (leakId === 'limped') {
    return `Hero Limped Before The Flop Instead Of Raising Or Folding And Lost ${costBb} Big Blinds.`;
  }
  return `Hero Put Chips In Before The Flop In A Losing Spot And Lost ${costBb} Big Blinds. Tighten Your Starting Hands.`;
}

/**
 * Build a compact, 100% anonymized replay object from a single slim hand row
 * returned by public.academy_recent_holdem_hands. Contains ZERO user IDs,
 * ZERO opponent names, ZERO hand UUIDs, and ZERO cards.
 */
export function buildAnonymizedSampleHand(hand, userId, leakId, read = null) {
  if (!hand || typeof hand !== 'object' || !userId) return null;
  const bigBlind = Number(hand.big_blind ?? hand.bigBlind);
  if (!Number.isFinite(bigBlind) || bigBlind <= 0) return null;
  const actions = Array.isArray(hand.actions) ? hand.actions : [];
  if (actions.length === 0) return null;

  const computedRead = read || readHandForPlayer(hand, userId);
  if (!computedRead) return null;

  const leak = COACHING_LEAKS[leakId] || COACHING_LEAKS['loose-entry'];
  const lessonId = lessonIdForTopic(leak.topic);

  const actorLabels = new Map();
  let opponentSeq = 0;
  const labelFor = (rawUid) => {
    if (rawUid === userId) return 'Hero';
    const key = typeof rawUid === 'string' && rawUid ? rawUid : '__unknown__';
    if (!actorLabels.has(key)) {
      opponentSeq += 1;
      actorLabels.set(key, `Opponent ${opponentSeq}`);
    }
    return actorLabels.get(key);
  };

  let sbAmount = 0;
  for (const a of actions) {
    const kind = String(a?.action || '').toLowerCase();
    if (kind === 'sb' || kind === 'small_blind') {
      const amt = amountOf(a);
      if (amt > 0) {
        sbAmount = amt;
        break;
      }
    }
  }
  const blindsLabel = sbAmount > 0 ? `Blinds ${sbAmount} / ${bigBlind}` : `Big Blind ${bigBlind}`;

  const byStreet = new Map(STREET_ORDER.map((s) => [s, []]));
  for (const a of actions) {
    const stage = String(a?.stage || '').toLowerCase();
    if (byStreet.has(stage)) byStreet.get(stage).push(a);
  }

  let potChips = 0;
  const streets = [];
  for (const streetKey of STREET_ORDER) {
    const rawStreetActions = byStreet.get(streetKey);
    if (!rawStreetActions || rawStreetActions.length === 0) continue;
    const onStreet = new Map();
    const displayActions = [];
    for (const a of rawStreetActions) {
      const kind = String(a?.action || '').toLowerCase();
      const amount = amountOf(a);
      const actorKey = typeof a?.userId === 'string' && a.userId ? a.userId : '__unknown__';
      const before = onStreet.get(actorKey) || 0;
      if (kind === 'return') {
        potChips = Math.max(0, potChips - amount);
      } else if (kind === 'ante' || a?.dead === true) {
        potChips += amount;
      } else if (STREET_TOTAL.has(kind)) {
        const added = Math.max(0, amount - before);
        potChips += added;
        onStreet.set(actorKey, before + added);
      } else {
        potChips += amount;
        onStreet.set(actorKey, before + amount);
      }
      displayActions.push({
        actor: labelFor(a?.userId),
        action: formatActionLabel(kind),
        amountBb: amount > 0 ? round1(amount / bigBlind) : 0,
      });
    }
    streets.push({
      street: STREET_LABELS[streetKey],
      streetKey,
      potBb: round1(potChips / bigBlind),
      actions: displayActions,
    });
  }

  if (streets.length === 0) return null;

  const costBb = round1(Math.max(0, -computedRead.netBb));
  return {
    playedDate: safePlayedDate(hand),
    blindsLabel,
    heroPosition: inferHeroPosition(actions, userId),
    heroNetBb: round1(computedRead.netBb),
    costBb,
    leakId: Object.hasOwn(COACHING_LEAKS, leakId) ? leakId : 'loose-entry',
    streets,
    heroMistakeSummary: mistakeSummaryForLeak(leakId, costBb),
    lessonTitle: getLessonMetaById(lessonId)?.title || leak.title,
    lessonHref: lessonHrefForTopic(leak.topic),
  };
}

/**
 * @returns {{ status: 'ready'|'not_enough_hands'|'no_clear_leak', handsAnalyzed,
 *            leak?: { id, title, advice, lessonTitle, lessonHref, costBb, hands },
 *            sampleHand?: { playedDate, blindsLabel, heroPosition, heroNetBb, costBb, leakId, streets, heroMistakeSummary, lessonTitle, lessonHref } | null }}
 */
export function coachRecentHands(hands, userId) {
  const entries = (Array.isArray(hands) ? hands : [])
    .map((hand) => {
      const read = readHandForPlayer(hand, userId);
      return read ? { hand, read } : null;
    })
    .filter(Boolean);
  const handsAnalyzed = entries.length;
  if (handsAnalyzed < MIN_HANDS) return { status: 'not_enough_hands', handsAnalyzed, minHands: MIN_HANDS };
  const buckets = new Map();
  for (const entry of entries) {
    const id = leakForHand(entry.read);
    if (!id) continue;
    const bucket = buckets.get(id) || { costBb: 0, hands: 0, worst: null };
    const lossBb = -entry.read.netBb;
    bucket.costBb += lossBb;
    bucket.hands += 1;
    if (!bucket.worst || lossBb > -bucket.worst.read.netBb) {
      bucket.worst = entry;
    }
    buckets.set(id, bucket);
  }
  const order = Object.keys(COACHING_LEAKS);
  const ranked = [...buckets.entries()]
    .filter(([, b]) => b.hands >= MIN_LEAK_HANDS && b.costBb >= MIN_LEAK_BB)
    .sort((a, b) => (b[1].costBb - a[1].costBb) || (order.indexOf(a[0]) - order.indexOf(b[0])));
  if (ranked.length === 0) return { status: 'no_clear_leak', handsAnalyzed };
  const [id, bucket] = ranked[0];
  const leak = COACHING_LEAKS[id];
  const lessonId = lessonIdForTopic(leak.topic);
  const sampleHand = bucket.worst
    ? buildAnonymizedSampleHand(bucket.worst.hand, userId, id, bucket.worst.read)
    : null;
  return {
    status: 'ready',
    handsAnalyzed,
    leak: {
      id,
      title: leak.title,
      advice: leak.advice,
      lessonTitle: getLessonMetaById(lessonId)?.title || leak.title,
      lessonHref: lessonHrefForTopic(leak.topic),
      costBb: round1(bucket.costBb),
      hands: bucket.hands,
    },
    sampleHand,
  };
}
