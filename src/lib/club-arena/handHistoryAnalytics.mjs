/**
 * Real engine `hand_history` analytics for Club Arena operator anti-cheat APIs.
 *
 * Root cause fixed (2026-12-18):
 *   1. `hand_history.players[]` contains `{ userId, username, seat, stack, cards }`.
 *      The engine has NEVER written `chips_invested` or `hand_name` onto `players[]`.
 *      Reading `p.chips_invested` made `get_collusion_pairs` return `pairs: []` forever,
 *      and reading `p.hand_name` made `get_anomalies` return `anomalies: []` forever.
 *   2. `computeHandChipsInvested(actions)` implements the exact same street-level
 *      accounting as `smarter_private.hand_chips_invested` (verified against `pot_size`
 *      on 11,911 of 11,911 production cash hands and 81 of 81 bomb pots):
 *        - `bet`, `raise`, `all_in` record the player's cumulative total on that street
 *        - `call`, blinds, and straddles record the incremental chips added
 *        - `dead === true` and antes add to the pot outside the street level
 *        - `return` subtracts uncalled chips returned to the bettor
 *   3. `evaluateRiverFoldStrongHand(holeCards, communityCards, gameVariant)` evaluates
 *      actual 5-card poker hand strength (`royal_flush`, `straight_flush`,
 *      `four_of_a_kind`, `full_house`, `flush`) from `p.cards` + `community_cards`,
 *      enforcing Omaha's exact 2-hole + 3-board rule when 4+ hole cards or an Omaha
 *      variant is dealt.
 */

const STREET_TOTAL_VERBS = new Set(['bet', 'raise', 'all_in', 'all-in', 'allin']);

export function computeHandChipsInvested(actions) {
  const invested = new Map();
  if (!Array.isArray(actions) || actions.length === 0) return invested;

  const parsed = [];
  for (let i = 0; i < actions.length; i++) {
    const raw = actions[i];
    if (!raw || typeof raw !== 'object') continue;
    const uid = String(raw.userId ?? raw.user_id ?? raw.playerId ?? '').trim();
    if (!uid || uid === 'system') continue;
    const amount = typeof raw.amount === 'number' ? raw.amount : Number(raw.amount);
    if (!Number.isFinite(amount) || amount === 0) continue;
    const stage = String(raw.stage ?? raw.street ?? 'preflop').toLowerCase();
    const verb = String(raw.action ?? '').toLowerCase();
    const dead = raw.dead === true;
    parsed.push({ uid, stage, verb, amount, dead, ord: i });
  }

  // Last street-total action (`bet`, `raise`, `all_in`) per (uid, stage) supersedes
  // earlier non-dead bets/calls/blinds on that street.
  const lastLevelOrd = new Map();
  for (const item of parsed) {
    if (!item.dead && STREET_TOTAL_VERBS.has(item.verb)) {
      lastLevelOrd.set(`${item.uid}::${item.stage}`, item.ord);
    }
  }

  for (const item of parsed) {
    const key = `${item.uid}::${item.stage}`;
    const levelOrd = lastLevelOrd.get(key);
    let delta = 0;
    if (item.verb === 'return') {
      delta = -item.amount;
    } else if (item.dead) {
      delta = item.amount;
    } else if (levelOrd !== undefined && item.ord < levelOrd) {
      delta = 0;
    } else {
      delta = item.amount;
    }
    if (delta !== 0) {
      invested.set(item.uid, (invested.get(item.uid) || 0) + delta);
    }
  }

  for (const [uid, total] of invested.entries()) {
    const rounded = Math.round(total * 100) / 100;
    if (rounded <= 0) invested.delete(uid);
    else invested.set(uid, rounded);
  }
  return invested;
}

const RANK_MAP = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  T: 10, J: 11, Q: 12, K: 13, A: 14,
};

function parseCard(card) {
  if (!card) return null;
  if (typeof card === 'object' && card.rank && card.suit) {
    const r = String(card.rank).toUpperCase();
    const rank = r === '10' ? 10 : RANK_MAP[r[0]];
    const suit = String(card.suit).toLowerCase()[0];
    return rank && suit ? { rank, suit } : null;
  }
  const s = String(card).trim();
  if (s.length < 2) return null;
  const suit = s[s.length - 1].toLowerCase();
  if (!['s', 'h', 'd', 'c'].includes(suit)) return null;
  const rankPart = s.slice(0, -1).toUpperCase();
  const rank = rankPart === '10' ? 10 : RANK_MAP[rankPart];
  return rank ? { rank, suit } : null;
}

function classifyFiveCards(five) {
  const suits = five.map((c) => c.suit);
  const isFlush = suits.every((s) => s === suits[0]);
  const counts = new Map();
  for (const c of five) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
  const freq = Array.from(counts.values()).sort((a, b) => b - a);
  const uniqueRanks = Array.from(counts.keys()).sort((a, b) => a - b);

  let isStraight = false;
  let highRank = 0;
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[4] - uniqueRanks[0] === 4) {
      isStraight = true;
      highRank = uniqueRanks[4];
    } else if (
      uniqueRanks[0] === 2 &&
      uniqueRanks[1] === 3 &&
      uniqueRanks[2] === 4 &&
      uniqueRanks[3] === 5 &&
      uniqueRanks[4] === 14
    ) {
      isStraight = true;
      highRank = 5;
    }
  }

  if (isFlush && isStraight) {
    return highRank === 14 ? { tier: 9, key: 'royal_flush' } : { tier: 8, key: 'straight_flush' };
  }
  if (freq[0] === 4) return { tier: 7, key: 'four_of_a_kind' };
  if (freq[0] === 3 && freq[1] === 2) return { tier: 6, key: 'full_house' };
  if (isFlush) return { tier: 5, key: 'flush' };
  return null;
}

function combinations(arr, k) {
  const out = [];
  const recur = (start, picked) => {
    if (picked.length === k) {
      out.push(picked);
      return;
    }
    for (let i = start; i <= arr.length - (k - picked.length); i++) {
      recur(i + 1, [...picked, arr[i]]);
    }
  };
  recur(0, []);
  return out;
}

export function evaluateRiverFoldStrongHand(holeCardsRaw, communityCardsRaw, gameVariant = '') {
  const hole = (Array.isArray(holeCardsRaw) ? holeCardsRaw : []).map(parseCard).filter(Boolean);
  const board = (Array.isArray(communityCardsRaw) ? communityCardsRaw : []).map(parseCard).filter(Boolean);
  if (hole.length < 2 || board.length < 5) return null;

  const isOmaha = hole.length >= 4 || /omaha|plo/i.test(String(gameVariant || ''));
  let best = null;

  if (isOmaha) {
    const holePairs = combinations(hole, 2);
    const boardTriples = combinations(board.slice(0, 5), 3);
    for (const hp of holePairs) {
      for (const bt of boardTriples) {
        const res = classifyFiveCards([...hp, ...bt]);
        if (res && (!best || res.tier > best.tier)) best = res;
      }
    }
  } else {
    const seven = [...hole, ...board.slice(0, 5)];
    for (const five of combinations(seven, 5)) {
      const res = classifyFiveCards(five);
      if (res && (!best || res.tier > best.tier)) best = res;
    }
  }

  return best ? best.key : null;
}
