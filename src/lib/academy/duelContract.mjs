/**
 * Canonical Friend Duel Code & Deterministic Deck Contract
 * ===========================================================================
 * Isomorphic (Edge + Node + Browser) duel code regex, normalizer, and seeded
 * 5-spot question selector so server-side rematch grading and OG certificate
 * cards agree 100% with the client duel experience.
 * ===========================================================================
 */

export const DUEL_CODE_RE = /^SP-D-[A-Z0-9]{4,24}$/i;

export function normalizeDuelCode(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!DUEL_CODE_RE.test(cleaned)) return '';
  return cleaned;
}

const SHOWDOWN_POOL = Object.freeze([
  { id: 'duel-sd-1', winner: 'hero' },
  { id: 'duel-sd-2', winner: 'opponent' },
  { id: 'duel-sd-3', winner: 'hero' },
  { id: 'duel-sd-4', winner: 'opponent' },
  { id: 'duel-sd-5', winner: 'opponent' },
  { id: 'duel-sd-6', winner: 'split' },
  { id: 'duel-sd-7', winner: 'opponent' },
  { id: 'duel-sd-8', winner: 'hero' },
  { id: 'duel-sd-9', winner: 'split' },
  { id: 'duel-sd-10', winner: 'hero' },
]);

const FLOOR_POOL = Object.freeze([
  {
    id: 'duel-fl-1',
    options: [
      'Call of $15 - dealer returns $85 in change',
      'Raise to $100 automatically because a $100 chip crossed the line',
      'Minimum raise to $30 with $70 change returned',
      'Seat 4 is forced to fold for failing to announce an action',
    ],
    correctText: 'Call of $15 - dealer returns $85 in change',
  },
  {
    id: 'duel-fl-2',
    options: [
      'Only the first $25 call stands; the extra $50 must be pulled back',
      'The full $75 raise stands because Seat 6 clearly wanted to raise',
      'Seat 6 hand is declared dead immediately',
      'The dealer splits the pot and redeals the turn',
    ],
    correctText: 'Only the first $25 call stands; the extra $50 must be pulled back',
  },
  {
    id: 'duel-fl-3',
    options: [
      'Raise to $100 - verbal Raise overrides the silent one-chip call rule',
      'Still only a $20 call because just one chip entered the pot',
      'Seat 3 picks any raise size after watching Seat 4 react',
      'Seat 3 forfeits the $100 chip as a dead penalty',
    ],
    correctText: 'Raise to $100 - verbal Raise overrides the silent one-chip call rule',
  },
  {
    id: 'duel-fl-4',
    options: [
      'Seat 5 $40 bet stands because Seat 3 check did not change action',
      'Seat 5 takes the $40 back and chooses freely again',
      'Seat 5 must fold immediately as a penalty',
      'The turn card is burned and replaced',
    ],
    correctText: 'Seat 5 $40 bet stands because Seat 3 check did not change action',
  },
  {
    id: 'duel-fl-5',
    options: [
      'The hand is dead - players are solely responsible for protecting their cards',
      'Floor digs through the muck and hands back two Aces',
      'Seat 1 receives a refund of every chip placed in the pot',
      'Dealer deals two replacement cards from the deck',
    ],
    correctText: 'The hand is dead - players are solely responsible for protecting their cards',
  },
  {
    id: 'duel-fl-6',
    options: [
      'Seat 7 shows first as the last aggressor on the final street',
      'Seat 2 shows first because Seat 2 sits closer to the left of the Button',
      'Both players reveal one card at a time simultaneously',
      'The player with the larger remaining stack shows first',
    ],
    correctText: 'Seat 7 shows first as the last aggressor on the final street',
  },
  {
    id: 'duel-fl-7',
    options: [
      'Seat 2 wins the pot - tabled cards speak for themselves',
      'Seat 4 wins because Seat 2 misspoke verbally',
      'The pot is split due to the misdeclaration',
      'The pot stays dead for the next hand',
    ],
    correctText: 'Seat 2 wins the pot - tabled cards speak for themselves',
  },
  {
    id: 'duel-fl-8',
    options: [
      'The entire table is entitled to see the exposed card',
      'Allowed whenever the hand is already over',
      'Seat 8 must return the pot to the last player who folded',
      'Only players seated to the left of Seat 8 may see it',
    ],
    correctText: 'The entire table is entitled to see the exposed card',
  },
  {
    id: 'duel-fl-9',
    options: [
      'Rule violation - highest denomination chips must stay clearly visible',
      'Legal tactic as long as opponents can ask for a count',
      'Hidden chips are forfeited to the tournament prize pool',
      'Permitted in tournaments but not in cash games',
    ],
    correctText: 'Rule violation - highest denomination chips must stay clearly visible',
  },
  {
    id: 'duel-fl-10',
    options: [
      'Violation of One Player To A Hand - railbirds may never advise on live hands',
      'Allowed when the railbird is not seated in the game',
      'Allowed once per hour as a coaching timeout',
      'Allowed only on river all-in decisions',
    ],
    correctText: 'Violation of One Player To A Hand - railbirds may never advise on live hands',
  },
]);

function makeSeededPrng(seedStr) {
  let h = 2166136261 >>> 0;
  const s = String(seedStr || 'Z2H-DUEL-1');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, rand) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildDeterministicDuelQuestions(mode = 'showdown', seed = 'Z2H-DUEL-1', total = 5) {
  const safeMode = mode === 'floor' ? 'floor' : 'showdown';
  const safeSeed = String(seed || 'Z2H-DUEL-1').trim().toUpperCase() || 'Z2H-DUEL-1';
  const safeTotal = Math.max(1, Math.min(10, Math.floor(Number(total) || 5)));
  const rand = makeSeededPrng(`${safeMode}:${safeSeed}`);
  if (safeMode === 'floor') {
    return seededShuffle(FLOOR_POOL, rand)
      .slice(0, safeTotal)
      .map((item) => {
        const shuffledOptions = seededShuffle(item.options, rand);
        const correctIndex = shuffledOptions.indexOf(item.correctText);
        return {
          id: item.id,
          mode: 'floor',
          options: shuffledOptions,
          correctAnswer: item.correctText,
          correctIndex,
        };
      });
  }
  return seededShuffle(SHOWDOWN_POOL, rand)
    .slice(0, safeTotal)
    .map((item) => ({
      id: item.id,
      mode: 'showdown',
      correctAnswer: item.winner,
    }));
}

export function gradeDuelChallengerAnswers({ mode = 'showdown', seed = 'Z2H-DUEL-1', total = 5, challengerAnswers = [] } = {}) {
  if (!Array.isArray(challengerAnswers)) return null;
  const deck = buildDeterministicDuelQuestions(mode, seed, total);
  const byId = new Map(deck.map((q) => [q.id, q]));
  let correct = 0;

  for (let i = 0; i < Math.min(deck.length, challengerAnswers.length); i += 1) {
    const entry = challengerAnswers[i];
    let q = deck[i];
    let pick = entry;

    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const qid = entry.questionId || entry.id;
      if (qid && byId.has(String(qid))) {
        q = byId.get(String(qid));
      }
      pick =
        entry.selectedOption ??
        entry.answer ??
        entry.choice ??
        entry.selectedOptionId ??
        entry.optionIndex ??
        null;
    }

    if (!q || pick === null || pick === undefined) continue;

    if (q.mode === 'showdown') {
      const normalizedPick = String(pick).trim().toLowerCase();
      const normalizedAlias =
        normalizedPick === 'a'
          ? 'hero'
          : normalizedPick === 'b' || normalizedPick === 'villain'
            ? 'opponent'
            : normalizedPick;
      if (normalizedAlias === q.correctAnswer) {
        correct += 1;
      }
    } else if (typeof pick === 'number' && Number.isInteger(pick)) {
      if (pick === q.correctIndex) {
        correct += 1;
      }
    } else if (String(pick).trim() === q.correctAnswer) {
      correct += 1;
    }
  }

  return {
    score: correct,
    total: deck.length,
  };
}
