/**
 * WAVE 16 CORE TRAINING ENGINES & CONTRACTS
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM module (zero network, zero DB, zero side effects).
 * Shared across Training APIs, Arena UI, Spot Lab, Range Library, Daily
 * Challenge, Coach Assignments, Ops Telemetry, and unit tests.
 */

const RANKS_DESC = 'AKQJT98765432';
const VALID_RANKS = new Set(RANKS_DESC.split(''));
const VALID_SUITS = new Set(['s', 'h', 'd', 'c']);

const SUIT_WORD_TO_CODE = Object.freeze({
  spade: 's',
  spades: 's',
  heart: 'h',
  hearts: 'h',
  diamond: 'd',
  diamonds: 'd',
  club: 'c',
  clubs: 'c',
});

const POSITIONS_ORDER = Object.freeze([
  'UTG',
  'UTG+1',
  'UTG+2',
  'LJ',
  'HJ',
  'MP',
  'CO',
  'BTN',
  'SB',
  'BB',
]);

const IP_POSITIONS = new Set(['BTN', 'CO', 'HJ', 'LJ', 'MP', 'IP']);
const OOP_POSITIONS = new Set(['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'OOP']);

const VALID_FELT_THEMES = new Set(['obsidian', 'emerald', 'midnight', 'slate']);
const VALID_DISPLAY_MODES = new Set(['bb', 'chips', 'percent']);

const SENSITIVE_KEY_PATTERN = /(token|authorization|cookie|password|passwd|secret|email|phone|jwt|apikey|api_key|service_role|servicerole|receipt|hmac|signature|ssn|bearer)/i;
const SENSITIVE_VALUE_PATTERN = /(Bearer\s+[A-Za-z0-9._-]+|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gi;

function sanitizeAsciiText(value, maxLen = 500) {
  return String(value ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clampFinite(value, min, max, fallback = min) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value, decimals = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deepFreezeEntries(list) {
  return Object.freeze(list.map((entry) => Object.freeze({
    ...entry,
    ...(Array.isArray(entry.aliases) ? { aliases: Object.freeze([...entry.aliases]) } : {}),
  })));
}

// -----------------------------------------------------------------------------
// 1. Inline Poker Glossary & Term Extractor
// -----------------------------------------------------------------------------

export const POKER_GLOSSARY_INLINE = deepFreezeEntries([
  {
    term: 'MDF',
    aliases: ['minimum defense frequency', 'minimum defence frequency'],
    shortDef: 'Minimum share of your range to continue vs a bet so opponent bluffs cannot auto-profit: Pot / (Pot + Bet).',
    slug: 'mdf',
    academyHref: '/hub/training/glossary?term=mdf',
  },
  {
    term: 'SPR',
    aliases: ['stack to pot ratio', 'stack-to-pot ratio'],
    shortDef: 'Effective stack divided by pot size; low SPR lowers commitment thresholds while high SPR favors nutted draws.',
    slug: 'spr',
    academyHref: '/hub/training/glossary?term=spr',
  },
  {
    term: 'Polarized',
    aliases: ['polarised', 'polar range', 'polarized range'],
    shortDef: 'A betting range concentrated in strong value hands and bluffs while medium-strength hands check to control pot size.',
    slug: 'polarized',
    academyHref: '/hub/training/glossary?term=polarized',
  },
  {
    term: 'Blocker',
    aliases: ['blockers', 'card removal', 'removal'],
    shortDef: 'A card in your hand that reduces the number of specific value or bluff combinations your opponent can hold.',
    slug: 'blocker',
    academyHref: '/hub/training/glossary?term=blocker',
  },
  {
    term: 'ICM',
    aliases: ['independent chip model', 'bubble factor', 'icm pressure'],
    shortDef: 'Tournament equity model mapping chip stacks to real prize-pool dollars, making survival worth more than raw chips.',
    slug: 'icm',
    academyHref: '/hub/training/glossary?term=icm',
  },
  {
    term: 'Node-Lock',
    aliases: ['nodelock', 'node lock', 'node-locking', 'nodelocking'],
    shortDef: 'Fixing an opponent strategy at a specific game-tree node so the solver computes the maximally exploitative counter.',
    slug: 'node-lock',
    academyHref: '/hub/training/glossary?term=node-lock',
  },
  {
    term: 'EQR',
    aliases: ['equity realization', 'equity realisation'],
    shortDef: 'Percentage of raw hand equity converted into actual EV; position, playability, and range advantage raise EQR.',
    slug: 'eqr',
    academyHref: '/hub/training/glossary?term=eqr',
  },
  {
    term: 'C-Bet',
    aliases: ['cbet', 'continuation bet', 'c-betting'],
    shortDef: 'A postflop bet by the previous street aggressor leveraging range and nut advantage on favorable textures.',
    slug: 'c-bet',
    academyHref: '/hub/training/glossary?term=c-bet',
  },
  {
    term: '3-Bet',
    aliases: ['3bet', 'three-bet', 'three bet', '3-betting'],
    shortDef: 'A preflop re-raise over an open raise (or postflop re-raise over a raise) to build pots with strong value and bluffs.',
    slug: '3-bet',
    academyHref: '/hub/training/glossary?term=3-bet',
  },
  {
    term: 'Range Advantage',
    aliases: ['equity advantage'],
    shortDef: 'Higher overall average equity of one player range versus the opponent range on a given board texture.',
    slug: 'range-advantage',
    academyHref: '/hub/training/glossary?term=range-advantage',
  },
  {
    term: 'Nut Advantage',
    aliases: ['nuts advantage', 'nutted advantage'],
    shortDef: 'Higher density of top-tier made hands (sets, straights, flushes, top two pair) supporting larger and overbet sizings.',
    slug: 'nut-advantage',
    academyHref: '/hub/training/glossary?term=nut-advantage',
  },
  {
    term: 'Pot Odds',
    aliases: ['pot-odds'],
    shortDef: 'Ratio of the amount you must call to the total resulting pot, defining the minimum equity needed to break even.',
    slug: 'pot-odds',
    academyHref: '/hub/training/glossary?term=pot-odds',
  },
  {
    term: 'Equity',
    aliases: ['raw equity', 'hand equity'],
    shortDef: 'Percentage share of the pot a hand or range expects to win if the hand runs directly to showdown with no further betting.',
    slug: 'equity',
    academyHref: '/hub/training/glossary?term=equity',
  },
  {
    term: 'Overbet',
    aliases: ['overbets', 'overbetting', 'over-bet'],
    shortDef: 'A bet larger than 100% of the current pot, deployed with a polarized range when holding a clear nut advantage.',
    slug: 'overbet',
    academyHref: '/hub/training/glossary?term=overbet',
  },
  {
    term: 'Check-Raise',
    aliases: ['check raise', 'x/r', 'check-raising'],
    shortDef: 'Checking out of position to induce a bet and then raising with a polarized mix of strong value hands and high-equity draws.',
    slug: 'check-raise',
    academyHref: '/hub/training/glossary?term=check-raise',
  },
]);

export function extractPokerGlossaryTerms(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const matches = [];
  const seen = new Set();

  for (const entry of POKER_GLOSSARY_INLINE) {
    if (seen.has(entry.slug)) continue;
    const candidates = [entry.term, ...(entry.aliases || [])];
    let earliestIdx = Infinity;
    for (const phrase of candidates) {
      const escaped = escapeRegExp(phrase);
      const pattern = new RegExp(`(?:^|[^a-z0-9])(${escaped})(?:$|[^a-z0-9])`, 'i');
      const m = pattern.exec(text);
      if (m && m.index < earliestIdx) {
        earliestIdx = m.index;
      }
    }
    if (earliestIdx < Infinity) {
      seen.add(entry.slug);
      matches.push({ entry, idx: earliestIdx });
    }
  }

  matches.sort((a, b) => a.idx - b.idx);
  return matches.map((m) => m.entry);
}

// -----------------------------------------------------------------------------
// 2. Range Advantage, Nut Advantage & Hero Equity Realization (EQR)
// -----------------------------------------------------------------------------

export function computeRangeAdvantageAndEQR({
  oopEquityPct,
  ipEquityPct,
  oopNutSharePct,
  ipNutSharePct,
  heroPosition = 'BTN',
  street = 'flop',
  isInPosition,
} = {}) {
  const hasOopEq = oopEquityPct !== null && oopEquityPct !== undefined && oopEquityPct !== '' && Number.isFinite(Number(oopEquityPct));
  const hasIpEq = ipEquityPct !== null && ipEquityPct !== undefined && ipEquityPct !== '' && Number.isFinite(Number(ipEquityPct));

  let ipEq = hasIpEq ? clampFinite(ipEquityPct, 0, 100, 50) : (hasOopEq ? clampFinite(100 - Number(oopEquityPct), 0, 100, 50) : 50);
  let oopEq = hasOopEq ? clampFinite(oopEquityPct, 0, 100, 50) : (hasIpEq ? clampFinite(100 - ipEq, 0, 100, 50) : 50);

  if (hasOopEq && hasIpEq && (ipEq + oopEq) > 0 && Math.abs((ipEq + oopEq) - 100) > 0.5) {
    const sum = ipEq + oopEq;
    ipEq = roundTo((ipEq / sum) * 100, 1);
    oopEq = roundTo(100 - ipEq, 1);
  }

  const hasOopNut = oopNutSharePct !== null && oopNutSharePct !== undefined && oopNutSharePct !== '' && Number.isFinite(Number(oopNutSharePct));
  const hasIpNut = ipNutSharePct !== null && ipNutSharePct !== undefined && ipNutSharePct !== '' && Number.isFinite(Number(ipNutSharePct));
  const hasBothNut = hasOopNut && hasIpNut;
  const ipNut = hasIpNut ? clampFinite(ipNutSharePct, 0, 100, 0) : 0;
  const oopNut = hasOopNut ? clampFinite(oopNutSharePct, 0, 100, 0) : 0;

  const rawRangeDiff = ipEq - oopEq;
  const rawNutDiff = hasBothNut ? (ipNut - oopNut) : 0;

  const rangeAdvantageLeader = rawRangeDiff > 1.5 ? 'IP' : (rawRangeDiff < -1.5 ? 'OOP' : 'EVEN');
  const rangeAdvantageDeltaPct = roundTo(Math.abs(rawRangeDiff), 1);

  const nutAdvantageLeader = !hasBothNut
    ? 'EVEN'
    : (rawNutDiff > 2.0 ? 'IP' : (rawNutDiff < -2.0 ? 'OOP' : 'EVEN'));
  const nutAdvantageDeltaPct = hasBothNut ? roundTo(Math.abs(rawNutDiff), 1) : 0;

  const normPos = String(heroPosition || 'BTN').trim().toUpperCase();
  const resolvedIp = typeof isInPosition === 'boolean'
    ? isInPosition
    : (OOP_POSITIONS.has(normPos) ? false : IP_POSITIONS.has(normPos) ? true : true);

  const normStreet = String(street || 'flop').trim().toLowerCase();
  const baseEqrByStreet = resolvedIp
    ? { preflop: 108, flop: 110, turn: 106, river: 102 }
    : { preflop: 88, flop: 86, turn: 90, river: 95 };
  const baseEqr = baseEqrByStreet[normStreet] ?? (resolvedIp ? 108 : 88);

  const heroRangeEdge = resolvedIp ? rawRangeDiff : -rawRangeDiff;
  const heroNutEdge = resolvedIp ? rawNutDiff : -rawNutDiff;
  const heroEqrPct = roundTo(clampFinite(baseEqr + heroRangeEdge * 0.45 + heroNutEdge * 0.25, 55, 145, baseEqr), 1);

  const rangeText = rangeAdvantageLeader === 'EVEN'
    ? 'Range Advantage: EVEN'
    : `Range Advantage: ${rangeAdvantageLeader} (+${rangeAdvantageDeltaPct.toFixed(1)}%)`;
  const nutText = nutAdvantageLeader === 'EVEN'
    ? 'Nut Advantage: EVEN'
    : `Nut Advantage: ${nutAdvantageLeader} (+${nutAdvantageDeltaPct.toFixed(1)}%)`;
  const roleLabel = resolvedIp ? 'IP' : 'OOP';
  const summary = sanitizeAsciiText(`${rangeText} | ${nutText} | Hero (${normPos} ${roleLabel}) EQR: ${heroEqrPct.toFixed(1)}%`);

  return {
    rangeAdvantageLeader,
    rangeAdvantageDeltaPct,
    nutAdvantageLeader,
    nutAdvantageDeltaPct,
    heroEqrPct,
    summary,
  };
}

// -----------------------------------------------------------------------------
// 3. Exploit Archetypes & GTO-vs-Exploit Delta Calculator
// -----------------------------------------------------------------------------

export const EXPLOIT_ARCHETYPES = deepFreezeEntries([
  {
    id: 'live_1_2_station',
    label: 'Live 1/2 Calling Station',
    summary: 'Over-calls flops and turns with weak pairs and draws while severely under-bluffing rivers.',
    exploitBias: 'Expand thin value betting and size up with strong hands; cut low-equity bluffs and fold vs river aggression.',
    evGainRule: 'Thin value expansion + bluff pruning captures +1.4 to +3.2 BB/100 in single-raised and 3-bet pots.',
  },
  {
    id: 'overfolding_nit',
    label: 'Over-Folding Nit',
    summary: 'Folds more than 62% to continuation bets and 3-bets while only continuing with top-of-range holdings.',
    exploitBias: 'Increase small-sizing c-bet and 3-bet bluff frequency; shut down vs resistance when their range narrows.',
    evGainRule: 'High-frequency small probes exploit fold-equity surplus for +1.8 to +3.8 BB/100.',
  },
  {
    id: 'underbluffing_river_reg',
    label: 'Under-Bluffing River Reg',
    summary: 'Constructs value-heavy river betting and raising ranges with far fewer bluffs than GTO equilibrium.',
    exploitBias: 'Over-fold pure bluff-catchers facing large river bets and raises; reserve calls for hands blocking value.',
    evGainRule: 'Disciplined river hero-folds save +1.2 to +2.9 BB/100 against value-weighted pools.',
  },
  {
    id: 'hyper_lag_3bettor',
    label: 'Hyper-LAG 3-Bettor',
    summary: '3-bets more than 14% preflop and fires wide multi-street barrels across high-card and dynamic textures.',
    exploitBias: 'Widen 4-bet value and call-down ranges, trap strong top pairs in position, and punish capped check-backs.',
    evGainRule: 'Trapping and defending wider captures +1.6 to +3.4 BB/100 from over-bluffed lines.',
  },
]);

function normalizeFrequenciesObject(gtoFrequencies) {
  const entries = [];
  if (Array.isArray(gtoFrequencies)) {
    for (const item of gtoFrequencies) {
      if (!item || typeof item !== 'object') continue;
      const key = String(item.action || item.id || item.label || '').trim();
      const val = Number(item.frequencyPct ?? item.frequency ?? item.pct);
      if (key && Number.isFinite(val) && val >= 0) {
        entries.push([key, val]);
      }
    }
  } else if (gtoFrequencies && typeof gtoFrequencies === 'object') {
    for (const [k, v] of Object.entries(gtoFrequencies)) {
      const val = Number(v);
      if (k && Number.isFinite(val) && val >= 0) {
        entries.push([String(k).trim(), val]);
      }
    }
  }

  if (entries.length === 0) {
    return { Check: 50, 'Bet 50%': 50 };
  }

  const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
  const scale = maxVal > 0 && maxVal <= 1.001 ? 100 : 1;
  const out = {};
  for (const [k, v] of entries) {
    out[k] = roundTo(clampFinite(v * scale, 0, 100, 0), 1);
  }
  return out;
}

function classifyActionBucket(actionName) {
  const lower = String(actionName || '').toLowerCase();
  if (lower === 'f' || lower.includes('fold')) return 'fold';
  if (lower === 'x' || lower.includes('check')) return 'check';
  if (lower === 'c' || lower.includes('call')) return 'call';
  if (lower.includes('all') || lower.includes('jam') || lower.includes('shove') || lower.includes('raise') || /^r\d*/.test(lower)) return 'raise';
  if (lower.includes('bet') || /^b\d*/.test(lower)) return 'bet';
  return 'other';
}

export function buildExploitArchetypeDelta({
  archetypeId,
  gtoFrequencies,
  street = 'flop',
  heroAction = '',
} = {}) {
  const archetype = EXPLOIT_ARCHETYPES.find((p) => p.id === archetypeId) || EXPLOIT_ARCHETYPES[0];
  const freqMap = normalizeFrequenciesObject(gtoFrequencies);
  const actionKeys = Object.keys(freqMap);

  const sortedActions = [...actionKeys].sort((a, b) => {
    const diff = (freqMap[b] || 0) - (freqMap[a] || 0);
    if (Math.abs(diff) > 0.001) return diff;
    return a.localeCompare(b);
  });

  const gtoTopAction = sortedActions[0] || 'Check';
  const gtoFreqPct = roundTo(clampFinite(freqMap[gtoTopAction], 0, 100, 50), 1);
  const normStreet = String(street || 'flop').trim().toLowerCase();

  const findByBucket = (buckets) => sortedActions.find((a) => buckets.includes(classifyActionBucket(a))) || null;

  let exploitAction = gtoTopAction;
  let shiftPct = 12;
  let baseEvGain = 0.24;
  let coachingNote = archetype.exploitBias;

  if (archetype.id === 'live_1_2_station') {
    const betAction = findByBucket(['bet', 'raise']);
    const passiveAction = findByBucket(['check', 'fold']);
    if (normStreet === 'river' && findByBucket(['fold']) && classifyActionBucket(gtoTopAction) === 'call') {
      exploitAction = findByBucket(['fold']);
      shiftPct = 22;
      baseEvGain = 0.42;
      coachingNote = 'Against a Live 1/2 Calling Station on the river, fold pure bluff-catchers since value dominates their aggression.';
    } else if (betAction) {
      exploitAction = betAction;
      shiftPct = 18;
      baseEvGain = 0.34;
      coachingNote = `Increase ${betAction} frequency for thin value against loose calls and remove zero-equity bluffs.`;
    } else if (passiveAction) {
      exploitAction = passiveAction;
      shiftPct = 14;
      baseEvGain = 0.22;
    }
  } else if (archetype.id === 'overfolding_nit') {
    const aggAction = findByBucket(['bet', 'raise']);
    if (aggAction) {
      exploitAction = aggAction;
      shiftPct = 24;
      baseEvGain = 0.46;
      coachingNote = `Over-Folding Nits surrender excess fold equity: shift toward ${aggAction} with high-frequency small probes.`;
    }
  } else if (archetype.id === 'underbluffing_river_reg') {
    const foldAction = findByBucket(['fold']);
    const checkAction = findByBucket(['check']);
    if (normStreet === 'river' && foldAction) {
      exploitAction = foldAction;
      shiftPct = 26;
      baseEvGain = 0.52;
      coachingNote = `Under-Bluffing River Regs arrive value-heavy: deviate to ${foldAction} with bluff-catchers lacking key value blockers.`;
    } else if (checkAction) {
      exploitAction = checkAction;
      shiftPct = 15;
      baseEvGain = 0.26;
      coachingNote = `Protect checking range with ${checkAction} and avoid paying off polarized late-street aggression.`;
    }
  } else if (archetype.id === 'hyper_lag_3bettor') {
    const defendAction = findByBucket(['call', 'raise']);
    if (defendAction) {
      exploitAction = defendAction;
      shiftPct = 20;
      baseEvGain = 0.38;
      coachingNote = `Against a Hyper-LAG 3-Bettor, widen ${defendAction} to punish over-bluffed ranges and keep their air in.`;
    }
  }

  const baseExploitFreq = freqMap[exploitAction] ?? gtoFreqPct;
  const exploitFreqPct = roundTo(clampFinite(baseExploitFreq + shiftPct, 0, 100, 100), 1);
  const effectiveDeltaPct = Math.abs(exploitFreqPct - (freqMap[exploitAction] ?? 0));
  const heroActionNote = heroAction ? ` (Hero selected ${sanitizeAsciiText(heroAction, 40)})` : '';
  const estimatedEvGainBb = effectiveDeltaPct <= 0.1
    ? 0
    : roundTo(baseEvGain * clampFinite(effectiveDeltaPct / 18, 0.4, 1.5, 1), 2);

  return {
    archetype,
    gtoTopAction,
    exploitAction,
    gtoFreqPct,
    exploitFreqPct,
    estimatedEvGainBb,
    coachingNote: sanitizeAsciiText(`${coachingNote}${heroActionNote}`, 280),
  };
}

// -----------------------------------------------------------------------------
// 4. Natural-Language Live Poker Hand Parser
// -----------------------------------------------------------------------------

function normalizeBoardTokens(rawBoardStr, heroCardsUsed = new Set()) {
  const cards = [];
  const used = new Set(heroCardsUsed);
  const warnings = [];
  const text = String(rawBoardStr || '').trim();
  if (!text) return { board: [], warnings };

  const suitSym = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
  const cardUnitPattern = '(?:10|[2-9TJQKA])[shdc\\u2660\\u2665\\u2666\\u2663]';

  // Pattern A: explicit cards like "Ks 9d 4c", "Ks9d4c", or Unicode "K\u2660 9\u2666 4\u2663"
  const explicitRunRe = new RegExp(
    `(?:^|[\\s,.:;(\\-])((?:${cardUnitPattern})(?:[\\s,/\\-]*(?:${cardUnitPattern})){2,4})(?=$|[\\s,.:;)\\-!?])`,
    'gi',
  );
  const explicitRunMatch = explicitRunRe.exec(text);
  if (explicitRunMatch) {
    const unitRe = new RegExp(cardUnitPattern, 'gi');
    const explicitTokens = explicitRunMatch[1].match(unitRe) || [];
    for (const tok of explicitTokens.slice(0, 5)) {
      const cleaned = tok.startsWith('10') ? `T${tok.slice(2)}` : tok;
      const r = cleaned[0].toUpperCase();
      const s = suitSym[cleaned[1]] || cleaned[1].toLowerCase();
      const card = `${r}${s}`;
      if (VALID_RANKS.has(r) && VALID_SUITS.has(s) && !used.has(card)) {
        used.add(card);
        cards.push(card);
      }
    }
    if (cards.length >= 3 && cards.length < 5) {
      // Also pick up explicit turn/river card tokens if stated later in the same hand text.
      const streetCardRe = new RegExp(
        `\\b(?:turn|river)\\b[:\\s-]*(${cardUnitPattern})(?=$|[\\s,.:;)\\-!?])`,
        'gi',
      );
      let sm;
      while ((sm = streetCardRe.exec(text)) !== null && cards.length < 5) {
        const cleaned = sm[1].startsWith('10') ? `T${sm[1].slice(2)}` : sm[1];
        const r = cleaned[0].toUpperCase();
        const s = suitSym[cleaned[1]] || cleaned[1].toLowerCase();
        const card = `${r}${s}`;
        if (VALID_RANKS.has(r) && VALID_SUITS.has(s) && !used.has(card)) {
          used.add(card);
          cards.push(card);
        }
      }
    }
    if (cards.length >= 3) return { board: cards, warnings };
  }

  // Pattern B: compact ranks like "K94 two spades" or "A72 rainbow" or "QT8 monotone hearts"
  const compactRe = /\b([2-9TJQKA]{3,5})\b/gi;
  let compactMatch = null;
  let candidateMatch;
  while ((candidateMatch = compactRe.exec(text)) !== null) {
    const token = candidateMatch[1];
    const startIdx = candidateMatch.index;
    const before = text.slice(Math.max(0, startIdx - 28), startIdx);
    const after = text.slice(startIdx + token.length, startIdx + token.length + 24);
    if (/[\$\u00A3\u20AC]\s*$/.test(before)) continue;
    if (/^\d{3,5}$/.test(token)) {
      if (/\b(?:bets?|c-?bets?|raises?|calls?|opens?|shoves?|jams?|to|into|for|pot|stack|eff|effective|about|around)\s+$/i.test(before)) {
        continue;
      }
      if (/^\s*(?:bb|bbs|pot|chips?|dollars?|usd|eff|effective|deep|%|x)\b/i.test(after)) {
        continue;
      }
    }
    compactMatch = candidateMatch;
    break;
  }

  if (compactMatch) {
    const ranks = compactMatch[1].toUpperCase().split('').slice(0, 5);
    const lower = text.toLowerCase();
    const suitWordMatch = lower.match(/\b(spades?|hearts?|diamonds?|clubs?)\b/);
    const primarySuit = suitWordMatch ? SUIT_WORD_TO_CODE[suitWordMatch[1]] : 's';
    const isMonotone = /\b(monotone|all|three|3)\b/.test(lower) && Boolean(suitWordMatch);
    const isTwoTone = /\b(two|2|flush draw|fd|two-tone|twotone)\b/.test(lower);
    const otherSuits = ['s', 'h', 'd', 'c'].filter((s) => s !== primarySuit);

    ranks.forEach((r, idx) => {
      let preferredSuits;
      if (isMonotone) {
        preferredSuits = [primarySuit, ...otherSuits];
      } else if (isTwoTone) {
        preferredSuits = idx < 2 ? [primarySuit, ...otherSuits] : [...otherSuits, primarySuit];
      } else {
        preferredSuits = [otherSuits[idx % otherSuits.length], primarySuit, ...otherSuits];
      }
      for (const s of preferredSuits) {
        const candidate = `${r}${s}`;
        if (!used.has(candidate)) {
          used.add(candidate);
          cards.push(candidate);
          break;
        }
      }
    });
    if (cards.length >= 3) {
      warnings.push('Inferred exact board suits from shorthand texture notation.');
      return { board: cards, warnings };
    }
  }

  return { board: [], warnings };
}

export function parseLivePokerNaturalLanguage(rawText) {
  if (typeof rawText !== 'string' || rawText.trim().length < 3) {
    return { ok: false, error: 'Please enter a live poker hand description to parse.' };
  }

  const text = sanitizeAsciiText(rawText, 600);
  const lower = text.toLowerCase();
  const warnings = [];

  // 1. Stakes (e.g., "2/5", "1/3", "$5/$10", "NL200") while ignoring bet fractions like "1/2 pot"
  let stakes = null;
  let bigBlindDollars = null;
  const slashStakesRe = /(\$?)(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)(?:\s*\/\s*\$?(\d+(?:\.\d+)?))?/g;
  let slashMatch;
  while ((slashMatch = slashStakesRe.exec(text)) !== null) {
    const hasDollar = Boolean(slashMatch[1]);
    const matchEnd = slashMatch.index + slashMatch[0].length;
    const after = text.slice(matchEnd, matchEnd + 24);
    const before = text.slice(Math.max(0, slashMatch.index - 24), slashMatch.index);
    if (/^\s*(?:pot|of\s+(?:the\s+)?pot|psb)\b/i.test(after)) continue;
    if (!hasDollar && /\b(?:bets?|c-?bets?|raises?|sizes?|sizing)\s+$/i.test(before)) continue;
    const sb = Number(slashMatch[2]);
    const bb = Number(slashMatch[3]);
    if (Number.isFinite(sb) && Number.isFinite(bb) && sb > 0 && bb > 0) {
      stakes = slashMatch[4] ? `${sb}/${bb}/${slashMatch[4]}` : `${sb}/${bb}`;
      bigBlindDollars = bb;
      break;
    }
  }
  if (!stakes) {
    const nlStakes = text.match(/\bNL(\d{2,5})\b/i);
    if (nlStakes) {
      stakes = `NL${nlStakes[1]}`;
      bigBlindDollars = Number(nlStakes[1]) / 100;
    }
  }

  // 2. Effective stack in BB
  let effectiveStackBb = null;
  const bbMatch = text.match(/\b(\d{1,4}(?:\.\d+)?)\s*bb\b/i);
  if (bbMatch) {
    effectiveStackBb = roundTo(clampFinite(bbMatch[1], 5, 1000, 100), 1);
  } else {
    const dollarStack = text.match(/\$(\d{2,6})\s*(?:eff|effective|deep|stack)/i);
    if (dollarStack && bigBlindDollars && bigBlindDollars > 0) {
      effectiveStackBb = roundTo(clampFinite(Number(dollarStack[1]) / bigBlindDollars, 5, 1000, 100), 1);
    }
  }

  // 3. Positions mentioned
  const posRegex = /\b(UTG\+2|UTG\+1|UTG|LJ|HJ|MP|CO|BTN|SB|BB)\b/gi;
  const mentionedPositions = [];
  let posMatch;
  while ((posMatch = posRegex.exec(text)) !== null) {
    const p = posMatch[1].toUpperCase();
    if (!mentionedPositions.includes(p)) mentionedPositions.push(p);
  }

  let heroPosition = null;
  let villainPosition = null;
  const heroExplicit = text.match(/\bhero\b[^,.;]{0,24}\b(UTG\+2|UTG\+1|UTG|LJ|HJ|MP|CO|BTN|SB|BB)\b/i)
    || text.match(/\b(UTG\+2|UTG\+1|UTG|LJ|HJ|MP|CO|BTN|SB|BB)\b[^,.;]{0,16}\bhero\b/i);
  if (heroExplicit) {
    heroPosition = heroExplicit[1].toUpperCase();
  } else if (mentionedPositions.length >= 2) {
    heroPosition = mentionedPositions[1];
  } else if (mentionedPositions.length === 1) {
    heroPosition = mentionedPositions[0];
  }

  villainPosition = mentionedPositions.find((p) => p !== heroPosition) || null;

  // 4. Hero hand (explicit two cards OR canonical class like A5s, AKo, QQ)
  let heroHand = null;
  const heroCardsUsed = new Set();
  const suitSym = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
  const explicitHandMatch = text.match(/\b(?:with|hold(?:s|ing)?|have|had)\s+((?:10|[2-9TJQKA])[shdc\u2660\u2665\u2666\u2663]\s*(?:10|[2-9TJQKA])[shdc\u2660\u2665\u2666\u2663])(?=$|[\s,.;:)!?])/i)
    || text.match(/(?:^|[\s,.;:(])([2-9TJQKA][shdc\u2660\u2665\u2666\u2663][2-9TJQKA][shdc\u2660\u2665\u2666\u2663])(?=$|[\s,.;:)!?])/);
  if (explicitHandMatch) {
    const compact = explicitHandMatch[1].replace(/\s+/g, '').replace(/10/g, 'T');
    if (compact.length === 4) {
      const c1 = `${compact[0].toUpperCase()}${suitSym[compact[1]] || compact[1].toLowerCase()}`;
      const c2 = `${compact[2].toUpperCase()}${suitSym[compact[3]] || compact[3].toLowerCase()}`;
      if (VALID_RANKS.has(c1[0]) && VALID_SUITS.has(c1[1]) && VALID_RANKS.has(c2[0]) && VALID_SUITS.has(c2[1]) && c1 !== c2) {
        heroHand = `${c1}${c2}`;
        heroCardsUsed.add(c1);
        heroCardsUsed.add(c2);
      }
    }
  }
  if (!heroHand) {
    const handClassRe = /(?:^|[\s,.;:(])([AKQJT98765432]{2}[so]?)(?=$|[\s,.;:)!?])/g;
    let hcMatch;
    while ((hcMatch = handClassRe.exec(text)) !== null) {
      const raw = hcMatch[1];
      const tokenStart = hcMatch.index + (hcMatch[0].length - raw.length);
      const before = text.slice(Math.max(0, tokenStart - 24), tokenStart);
      const after = text.slice(tokenStart + raw.length, tokenStart + raw.length + 24);
      const r1 = raw[0].toUpperCase();
      const r2 = raw[1].toUpperCase();
      const sfx = raw[2] ? raw[2].toLowerCase() : '';
      if (!VALID_RANKS.has(r1) || !VALID_RANKS.has(r2)) continue;
      if (/^\d{2}$/.test(raw)) {
        if (/[\$\u00A3\u20AC\/]\s*$/.test(before)) continue;
        if (/\b(?:bets?|c-?bets?|raises?|calls?|opens?|to|into|for|pot|is|of|stack|eff)\s+$/i.test(before)) continue;
        if (/^\s*(?:pot|bb|bbs|dollars?|usd|chips?|eff|effective|deep|stack|%|percent)\b/i.test(after)) continue;
      }
      if (r1 === r2 && !sfx) {
        heroHand = `${r1}${r2}`;
        break;
      } else if (r1 !== r2 && (sfx === 's' || sfx === 'o')) {
        const i1 = RANKS_DESC.indexOf(r1);
        const i2 = RANKS_DESC.indexOf(r2);
        heroHand = i1 < i2 ? `${r1}${r2}${sfx}` : `${r2}${r1}${sfx}`;
        break;
      }
    }
  }

  // 5. Board extraction (look after flop/turn/river/board keywords)
  let board = [];
  const boardSectionMatch = text.match(/\b(?:flop|board|turn|river)\b[:\s-]*(.+)$/i);
  if (boardSectionMatch) {
    const parsedBoard = normalizeBoardTokens(boardSectionMatch[1], heroCardsUsed);
    board = parsedBoard.board;
    warnings.push(...parsedBoard.warnings);
  }

  // 6. Pot type & street
  let potType = 'srp';
  if (/\b(?:4b|4-?bet|four-?bet)\b/i.test(lower)) potType = '4bp';
  else if (/\b(?:3b|3-?bet|three-?bet)\b/i.test(lower)) potType = '3bp';
  else if (/\blimp/i.test(lower)) potType = 'limped';

  let street = 'preflop';
  if (board.length >= 5 || /\briver\b/i.test(lower)) street = 'river';
  else if (board.length === 4 || /\bturn\b/i.test(lower)) street = 'turn';
  else if (board.length === 3 || /\bflop\b/i.test(lower)) street = 'flop';

  // Ensure input actually contains recognizable poker structure
  const hasActionKeyword = /\b(open|opens|raise|raises|3b|3-bet|4b|4-bet|call|calls|cbet|c-bet|check|shove|jam|limp|flop|turn|river)\b/i.test(lower);
  const signalCount = [stakes, effectiveStackBb, heroPosition, heroHand, board.length >= 3 ? board : null, hasActionKeyword ? true : null]
    .filter(Boolean)
    .length;

  if (signalCount < 2) {
    return {
      ok: false,
      error: 'Could not recognize enough live poker hand details (include stakes, position, hand, or board).',
    };
  }

  if (effectiveStackBb === null) {
    effectiveStackBb = 100;
    warnings.push('Effective stack not stated; defaulted to 100 BB.');
  }
  if (!heroPosition) {
    heroPosition = 'BTN';
    warnings.push('Hero position not stated; defaulted to BTN.');
  }
  if (!villainPosition) {
    villainPosition = heroPosition === 'BB' ? 'BTN' : 'BB';
  }

  const summaryParts = [
    stakes ? `${stakes} Live` : null,
    `${effectiveStackBb}bb Eff`,
    `${heroPosition} vs ${villainPosition}`,
    potType.toUpperCase(),
    heroHand ? `Hero ${heroHand}` : null,
    board.length >= 3 ? `Board ${board.join(' ')}` : 'Preflop',
  ].filter(Boolean);
  const actionSummary = sanitizeAsciiText(summaryParts.join(' | '), 260);

  const spotParams = new URLSearchParams();
  spotParams.set('street', street);
  spotParams.set('stack', String(Math.round(effectiveStackBb)));
  spotParams.set('position', heroPosition);
  spotParams.set('villain', villainPosition);
  spotParams.set('potType', potType);
  if (heroHand) spotParams.set('hand', heroHand);
  if (board.length >= 3) spotParams.set('board', board.join(','));
  const spotLabHref = `/hub/training/spot-lab?${spotParams.toString()}`;

  const recommendedGameId = potType === '3bp' || potType === '4bp'
    ? 'cash-007'
    : street === 'river'
      ? 'cash-012'
      : street === 'turn'
        ? 'cash-003'
        : street === 'flop'
          ? 'cash-002'
          : 'cash-001';

  const arenaParams = new URLSearchParams();
  arenaParams.set('street', street);
  arenaParams.set('position', heroPosition);
  arenaParams.set('preset', `${potType}_${Math.round(effectiveStackBb)}bb`);
  const arenaHref = `/hub/training/arena/${recommendedGameId}?${arenaParams.toString()}`;

  return {
    ok: true,
    stakes,
    effectiveStackBb,
    heroPosition,
    villainPosition,
    heroHand,
    board,
    street,
    potType,
    actionSummary,
    spotLabHref,
    arenaHref,
    warnings,
  };
}

// -----------------------------------------------------------------------------
// 5. Spoiler-Free Daily Challenge Share Text (ASCII, Zero Emojis, Zero Em Dashes)
// -----------------------------------------------------------------------------

export function buildSpoilerFreeDailyShareText({
  dailyId = '',
  streak = 0,
  isCorrect = false,
  evLossBb = null,
  accuracyPct = null,
} = {}) {
  const safeId = sanitizeAsciiText(dailyId || new Date().toISOString().slice(0, 10), 40);
  const safeStreak = Math.max(0, Math.floor(clampFinite(streak, 0, 9999, 0)));
  const hasEv = evLossBb !== null && evLossBb !== undefined && evLossBb !== '' && Number.isFinite(Number(evLossBb));
  const cleanEv = hasEv ? roundTo(Math.max(0, Number(evLossBb)), 2) : null;
  const hasAcc = accuracyPct !== null && accuracyPct !== undefined && accuracyPct !== '' && Number.isFinite(Number(accuracyPct));
  const cleanAcc = hasAcc ? Math.round(clampFinite(accuracyPct, 0, 100, 0)) : null;

  let badge = '[LEAK]';
  let blocks = '[X][ ][ ]';
  if (isCorrect && (cleanEv === null || cleanEv <= 0.05)) {
    badge = '[PERFECT]';
    blocks = '[#][#][#]';
  } else if (isCorrect || (cleanEv !== null && cleanEv <= 0.35)) {
    badge = '[CLOSE]';
    blocks = '[#][#][ ]';
  }

  const metrics = [
    `Result: ${badge} ${blocks}`,
    `Streak: ${safeStreak}d`,
    cleanAcc !== null ? `Accuracy: ${cleanAcc}%` : null,
    cleanEv !== null ? `EV Loss: ${cleanEv.toFixed(2)} BB` : null,
  ].filter(Boolean);

  return sanitizeAsciiText(
    `Smarter.Poker Daily GTO Challenge ${safeId} | ${metrics.join(' | ')} | https://smarter.poker/hub/training/daily-challenge`,
    400,
  );
}

// -----------------------------------------------------------------------------
// 6. Solver Coverage Gap Aggregator (M1/M2 Farm Scheduling)
// -----------------------------------------------------------------------------

export function computeSolverCoverageGaps(rows = []) {
  const safeRows = Array.isArray(rows) ? rows : [];
  let totalSpots = 0;
  const stackBuckets = {};
  const streetBuckets = {};
  const comboMap = new Map();

  for (const row of safeRows) {
    if (!row || typeof row !== 'object') continue;
    const rawCount = row.count !== undefined ? Number(row.count) : 1;
    const weight = Number.isFinite(rawCount) && rawCount >= 0 ? Math.round(rawCount) : 1;
    const stackVal = row.stackDepth ?? row.stack_depth ?? 'unknown';
    const stackKey = String(stackVal);
    const gameType = String(row.gameType ?? row.game_type ?? 'unknown').trim() || 'unknown';
    const street = String(row.street ?? 'unknown').trim().toLowerCase() || 'unknown';

    totalSpots += weight;
    stackBuckets[stackKey] = (stackBuckets[stackKey] || 0) + weight;
    streetBuckets[street] = (streetBuckets[street] || 0) + weight;

    const comboKey = `${gameType}|${stackKey}|${street}`;
    const existing = comboMap.get(comboKey);
    if (existing) {
      existing.count += weight;
    } else {
      comboMap.set(comboKey, {
        gameType,
        stackDepth: Number.isFinite(Number(stackVal)) ? Number(stackVal) : stackKey,
        street,
        count: weight,
      });
    }
  }

  const buckets = [...comboMap.values()];
  const avgBucketCount = buckets.length > 0 ? totalSpots / buckets.length : 0;
  const sparseBuckets = buckets
    .sort((a, b) => (a.count - b.count) || a.gameType.localeCompare(b.gameType) || a.street.localeCompare(b.street))
    .slice(0, 10)
    .map((b) => ({
      ...b,
      deficit: Math.max(0, Math.round(avgBucketCount - b.count)),
    }));

  return {
    totalSpots,
    stackBuckets,
    streetBuckets,
    sparseBuckets,
  };
}

// -----------------------------------------------------------------------------
// 7. User Preferences Normalizer
// -----------------------------------------------------------------------------

const DEFAULT_HOTKEYS = Object.freeze({
  fold: '1',
  checkCall: '2',
  betRaise: '3',
  allIn: '4',
  nextHand: 'Space',
  rngRoll: 'Shift+R',
});

function sanitizeHotkeys(rawHotkeys) {
  const out = { ...DEFAULT_HOTKEYS };
  if (!rawHotkeys || typeof rawHotkeys !== 'object' || Array.isArray(rawHotkeys)) {
    return out;
  }
  const allowedActionKeys = Object.keys(DEFAULT_HOTKEYS);
  for (const actionKey of allowedActionKeys) {
    const val = rawHotkeys[actionKey];
    if (typeof val === 'string') {
      const cleaned = val.trim().replace(/[^a-zA-Z0-9+\-_]/g, '').slice(0, 16);
      if (cleaned.length >= 1) {
        out[actionKey] = cleaned;
      }
    }
  }
  return out;
}

export function normalizeUserPreferences(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawPush = src.pushPrefs && typeof src.pushPrefs === 'object' && !Array.isArray(src.pushPrefs)
    ? src.pushPrefs
    : {};

  const rawFelt = String(src.feltTheme || 'obsidian').trim().toLowerCase();
  const rawDisplay = String(src.displayMode || 'bb').trim().toLowerCase();
  const rawHandedness = String(src.handedness || 'right').trim().toLowerCase();
  const untimedMode = src.untimedMode === true;
  const rawTimer = Number(src.decisionTimerSeconds);
  const decisionTimerSeconds = untimedMode || rawTimer === 0
    ? 0
    : Math.round(clampFinite(src.decisionTimerSeconds, 5, 120, 30));

  return {
    customHotkeys: sanitizeHotkeys(src.customHotkeys),
    thumbMode: src.thumbMode === true,
    handedness: rawHandedness === 'left' ? 'left' : 'right',
    reducedMotion: src.reducedMotion === true,
    untimedMode,
    decisionTimerSeconds,
    fourColorDeck: src.fourColorDeck !== false,
    feltTheme: VALID_FELT_THEMES.has(rawFelt) ? rawFelt : 'obsidian',
    colorblindMatrix: src.colorblindMatrix === true,
    displayMode: VALID_DISPLAY_MODES.has(rawDisplay) ? rawDisplay : 'bb',
    textScale: roundTo(clampFinite(src.textScale, 0.85, 1.35, 1), 2),
    audioCoaching: src.audioCoaching === true,
    speedGrindMode: src.speedGrindMode === true,
    soundMuted: src.soundMuted === true,
    pushPrefs: {
      streakAtRisk: rawPush.streakAtRisk !== false,
      customSolveReady: rawPush.customSolveReady !== false,
      pvpInvite: rawPush.pvpInvite !== false,
      coachHomework: rawPush.coachHomework !== false,
    },
  };
}

// -----------------------------------------------------------------------------
// 8. Forensic Spot Report Bundle Builder (PII / Token Sanitized & Bounded)
// -----------------------------------------------------------------------------

function sanitizeForensicValue(value, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const redacted = value.replace(SENSITIVE_VALUE_PATTERN, '[REDACTED]');
    return sanitizeAsciiText(redacted, 280);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => sanitizeForensicValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    const entries = Object.entries(value).slice(0, 40);
    for (const [k, v] of entries) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      out[k] = sanitizeForensicValue(v, depth + 1);
    }
    return out;
  }
  return null;
}

export function buildForensicSpotReportBundle({
  question = null,
  attemptId = null,
  snapshotKey = null,
  commitSha = null,
  viewport = null,
  trainerConfig = null,
  actionTimeline = [],
} = {}) {
  const safeQuestion = question && typeof question === 'object'
    ? {
      id: sanitizeAsciiText(question.id || '', 140) || null,
      gameId: sanitizeAsciiText(question.gameId || '', 80) || null,
      type: sanitizeAsciiText(question.type || '', 40) || null,
      street: sanitizeAsciiText(question.street || question.scenario?.street || '', 24) || null,
      heroCards: Array.isArray(question.heroCards) ? question.heroCards.slice(0, 6).map((c) => sanitizeAsciiText(c, 8)) : [],
      boardCards: Array.isArray(question.boardCards) ? question.boardCards.slice(0, 5).map((c) => sanitizeAsciiText(c, 8)) : [],
      heroPosition: sanitizeAsciiText(question.scenario?.heroPosition || '', 16) || null,
      villainPosition: sanitizeAsciiText(question.scenario?.villainPosition || '', 16) || null,
      pot: Number.isFinite(Number(question.scenario?.pot)) ? Number(question.scenario.pot) : null,
      stackDepth: Number.isFinite(Number(question.scenario?.stackDepth)) ? Number(question.scenario.stackDepth) : null,
      options: Array.isArray(question.options)
        ? question.options.slice(0, 12).map((o) => ({
          id: sanitizeAsciiText(o?.id || '', 40),
          text: sanitizeAsciiText(o?.text || o?.label || '', 80),
        }))
        : [],
    }
    : null;

  const safeViewport = viewport && typeof viewport === 'object'
    ? {
      width: Number.isFinite(Number(viewport.width)) ? Math.round(clampFinite(viewport.width, 0, 10000, 0)) : null,
      height: Number.isFinite(Number(viewport.height)) ? Math.round(clampFinite(viewport.height, 0, 10000, 0)) : null,
      dpr: Number.isFinite(Number(viewport.dpr)) ? roundTo(clampFinite(viewport.dpr, 0.5, 6, 1), 2) : null,
    }
    : null;

  return {
    schemaVersion: 'wave16.forensic.v1',
    capturedAt: new Date().toISOString(),
    attemptId: attemptId ? sanitizeAsciiText(attemptId, 120) : null,
    snapshotKey: snapshotKey ? sanitizeAsciiText(snapshotKey, 160) : null,
    commitSha: commitSha ? sanitizeAsciiText(commitSha, 64) : null,
    viewport: safeViewport,
    trainerConfig: sanitizeForensicValue(trainerConfig, 0),
    question: safeQuestion,
    actionTimeline: sanitizeForensicValue(Array.isArray(actionTimeline) ? actionTimeline.slice(0, 40) : [], 0),
  };
}

// -----------------------------------------------------------------------------
// 9. Honest 5-Hand Starter Diagnostic Scorer (Zero Fabricated Readiness Scores)
// -----------------------------------------------------------------------------

const STARTER_CATEGORY_GAME_MAP = Object.freeze({
  preflop: 'cash-001',
  flop: 'cash-002',
  turn_river: 'cash-012',
  pot_odds: 'adv-006',
  mental_game: 'psy-001',
});

export function scoreStarterDiagnostic(gradedAnswers = []) {
  const valid = (Array.isArray(gradedAnswers) ? gradedAnswers : [])
    .filter((entry) => entry && typeof entry === 'object' && typeof entry.isCorrect === 'boolean')
    .slice(0, 5);

  const completedCount = valid.length;
  const correctCount = valid.filter((e) => e.isCorrect).length;
  const accuracyPct = completedCount > 0 ? Math.round((correctCount / completedCount) * 100) : null;

  let recommendedDifficulty = 'simple';
  if (completedCount >= 5 && accuracyPct >= 80) {
    recommendedDifficulty = 'exact';
  } else if (completedCount > 0 && accuracyPct >= 50) {
    recommendedDifficulty = 'grouped';
  }

  const missedCategories = [];
  for (const entry of valid) {
    const cat = String(entry.category || '').trim().toLowerCase();
    if (!entry.isCorrect && Object.prototype.hasOwnProperty.call(STARTER_CATEGORY_GAME_MAP, cat)) {
      const gameId = STARTER_CATEGORY_GAME_MAP[cat];
      if (!missedCategories.includes(gameId)) missedCategories.push(gameId);
    }
  }
  for (const fallbackId of ['cash-002', 'adv-006', 'psy-001']) {
    if (missedCategories.length >= 3) break;
    if (!missedCategories.includes(fallbackId)) missedCategories.push(fallbackId);
  }

  return {
    completedCount,
    correctCount,
    accuracyPct,
    recommendedDifficulty,
    recommendedGames: missedCategories.slice(0, 3),
    caveat: completedCount < 5
      ? `Preliminary placement based on ${completedCount} of 5 starter hands. Complete all 5 hands for full starter routing.`
      : 'Initial difficulty and game routing derived strictly from your 5 graded starter decisions.',
  };
}

// -----------------------------------------------------------------------------
// 10. Daily Study Goal Contract & PII-Free Coach Share CSV Report
// -----------------------------------------------------------------------------

const STUDY_GOAL_TIERS = Object.freeze({
  light: Object.freeze({ id: 'light', label: 'Light (10 Hands)', targetHands: 10 }),
  standard: Object.freeze({ id: 'standard', label: 'Standard (25 Hands)', targetHands: 25 }),
  grinder: Object.freeze({ id: 'grinder', label: 'Grinder (50 Hands)', targetHands: 50 }),
});

export function evaluateDailyStudyGoal({
  handsToday = 0,
  goalTier = 'standard',
  currentStreak = 0,
  streakFreezeAvailable = false,
} = {}) {
  const key = String(goalTier || 'standard').trim().toLowerCase();
  const tier = Object.prototype.hasOwnProperty.call(STUDY_GOAL_TIERS, key)
    ? STUDY_GOAL_TIERS[key]
    : STUDY_GOAL_TIERS.standard;
  const completed = Math.max(0, Math.round(clampFinite(handsToday, 0, 10000, 0)));
  const remainingHands = Math.max(0, tier.targetHands - completed);
  const progressPct = Math.min(100, Math.round((completed / tier.targetHands) * 100));
  const goalMet = completed >= tier.targetHands;
  const safeStreak = Math.max(0, Math.round(clampFinite(currentStreak, 0, 3650, 0)));

  return {
    tierId: tier.id,
    tierLabel: tier.label,
    targetHands: tier.targetHands,
    handsToday: completed,
    remainingHands,
    progressPct,
    goalMet,
    currentStreak: safeStreak,
    streakFreezeAvailable: Boolean(streakFreezeAvailable),
  };
}

function escapeCoachCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildCoachShareReportCsv(weeklyDigest) {
  const digest = weeklyDigest && typeof weeklyDigest === 'object' ? weeklyDigest : {};
  const lines = [
    'section,metric,value,detail',
    [
      'summary',
      'window_days',
      digest.windowDays ?? 7,
      digest.sampleConfidence?.caveat || 'Verified Weekly Study Window',
    ].map(escapeCoachCsvCell).join(','),
    [
      'summary',
      'decisions_in_window',
      digest.decisionsInWindow ?? 0,
      digest.accuracyPct !== null && digest.accuracyPct !== undefined ? `${digest.accuracyPct}% Accuracy` : 'No Decisions Yet',
    ].map(escapeCoachCsvCell).join(','),
    [
      'summary',
      'sm2_due_total',
      digest.sm2DueTotal ?? 0,
      'Due Spaced-Repetition Reviews',
    ].map(escapeCoachCsvCell).join(','),
    [
      'calibration',
      'avg_brier_score',
      digest.calibration?.avgBrierScore ?? '',
      `Samples: ${digest.calibration?.sampleCount ?? 0} | Overconfident Misses: ${digest.calibration?.overconfidentMissCount ?? 0} | Well Calibrated: ${digest.calibration?.wellCalibratedCount ?? 0}`,
    ].map(escapeCoachCsvCell).join(','),
  ];

  for (const leak of Array.isArray(digest.topLeaks) ? digest.topLeaks : []) {
    lines.push([
      'top_leak',
      `${leak.gameId || 'unknown'} (${leak.position || 'ANY'} ${leak.street || 'general'})`,
      `${leak.missCount ?? 0} Misses`,
      leak.avgEvLossBb !== null && leak.avgEvLossBb !== undefined
        ? `Avg Measured EV Loss: ${leak.avgEvLossBb} BB`
        : 'EV Not Measured',
    ].map(escapeCoachCsvCell).join(','));
  }

  return `${lines.join('\n')}\n`;
}

// -----------------------------------------------------------------------------
// 11. Wave O: Session Fatigue/Tilt Pacing, Stakes EV, Pot-Odds Scratchpad,
//     Anki TSV Export, and Club Arena Hand-to-Drill Matcher
// -----------------------------------------------------------------------------

export function evaluateSessionFatigueAlert(recentDecisions = []) {
  const safe = (Array.isArray(recentDecisions) ? recentDecisions : [])
    .filter((d) => d && typeof d === 'object' && typeof d.isCorrect === 'boolean')
    .map((d) => ({
      isCorrect: d.isCorrect,
      decisionMs: Number.isFinite(Number(d.decisionMs)) && Number(d.decisionMs) > 0
        ? Math.min(120000, Math.max(100, Math.round(Number(d.decisionMs))))
        : null,
    }));

  if (safe.length < 6) {
    return {
      shouldAlert: false,
      severity: 'none',
      recentMisses: 0,
      recentAvgMs: null,
      baselineAvgMs: null,
      headline: '',
      suggestion: '',
    };
  }

  const recentWindow = safe.slice(-5);
  const baselineWindow = safe.slice(0, -5);
  const recentMisses = recentWindow.filter((d) => !d.isCorrect).length;

  const recentTimes = recentWindow.map((d) => d.decisionMs).filter((ms) => ms !== null);
  const baselineTimes = baselineWindow.map((d) => d.decisionMs).filter((ms) => ms !== null);

  const recentAvgMs = recentTimes.length >= 3
    ? Math.round(recentTimes.reduce((s, v) => s + v, 0) / recentTimes.length)
    : null;
  const baselineAvgMs = baselineTimes.length >= 1
    ? Math.round(baselineTimes.reduce((s, v) => s + v, 0) / baselineTimes.length)
    : null;

  const isSpeedingUp = recentAvgMs !== null
    && baselineAvgMs !== null
    && baselineAvgMs >= 2000
    && recentAvgMs <= Math.round(baselineAvgMs * 0.6);

  const isRapidClick = recentAvgMs !== null && recentAvgMs <= 1600;
  const shouldAlert = recentMisses >= 3 && (isSpeedingUp || isRapidClick);

  if (!shouldAlert) {
    return {
      shouldAlert: false,
      severity: 'none',
      recentMisses,
      recentAvgMs,
      baselineAvgMs,
      headline: '',
      suggestion: '',
    };
  }

  const ratio = baselineAvgMs && recentAvgMs ? roundTo(baselineAvgMs / Math.max(1, recentAvgMs), 1) : null;
  const speedText = ratio && ratio >= 1.5
    ? `${ratio.toFixed(1)}x faster than your session baseline`
    : 'much faster than normal study pace';

  return {
    shouldAlert: true,
    severity: recentMisses >= 4 ? 'high' : 'moderate',
    recentMisses,
    recentAvgMs,
    baselineAvgMs,
    headline: 'Pace And Focus Check',
    suggestion: sanitizeAsciiText(
      `Your last 5 decisions were ${speedText} with ${recentMisses} mistakes. Take a 60-second reset or switch to Untimed Mode.`,
      220,
    ),
  };
}

export const STAKES_PRESETS = deepFreezeEntries([
  { id: 'bb', label: 'BB Only', bigBlindDollars: 0 },
  { id: '1_2', label: '$1/$2', bigBlindDollars: 2 },
  { id: '2_5', label: '$2/$5', bigBlindDollars: 5 },
  { id: '5_10', label: '$5/$10', bigBlindDollars: 10 },
  { id: '10_20', label: '$10/$20', bigBlindDollars: 20 },
]);

export function formatEvLossInStakes(evLossBb, bigBlindDollars = 0) {
  const numEv = Number(evLossBb);
  const bb = Number(bigBlindDollars);
  if (!Number.isFinite(numEv)) {
    return {
      evLossBb: null,
      bigBlindDollars: Number.isFinite(bb) && bb > 0 ? bb : 0,
      perHandDollars: null,
      per100HandsDollars: null,
      displayLabel: '',
    };
  }
  const absBb = roundTo(Math.abs(numEv), 2);
  if (!Number.isFinite(bb) || bb <= 0) {
    return {
      evLossBb: absBb,
      bigBlindDollars: 0,
      perHandDollars: null,
      per100HandsDollars: null,
      displayLabel: absBb === 0 ? '0.00 BB' : `-${absBb.toFixed(2)} BB`,
    };
  }
  const perHandDollars = roundTo(absBb * bb, 2);
  const per100HandsDollars = roundTo(absBb * bb * 100, 0);
  const displayLabel = absBb === 0
    ? '0.00 BB ($0.00)'
    : `-${absBb.toFixed(2)} BB (-$${perHandDollars.toFixed(2)} / hand, -$${per100HandsDollars} / 100)`;
  return {
    evLossBb: absBb,
    bigBlindDollars: bb,
    perHandDollars,
    per100HandsDollars,
    displayLabel,
  };
}

export function computePotOddsScratchpad({ potSize, betSize } = {}) {
  const pot = Number(potSize);
  const bet = Number(betSize);
  if (!Number.isFinite(pot) || !Number.isFinite(bet) || pot <= 0 || bet <= 0) {
    return {
      ok: false,
      error: 'Enter positive pot and bet sizes to calculate pot odds and MDF.',
    };
  }
  const totalPotIfCall = pot + 2 * bet;
  const breakEvenEquityPct = roundTo((bet / totalPotIfCall) * 100, 1);
  const potOddsRatio = roundTo((pot + bet) / bet, 2);
  const mdfPct = roundTo((pot / (pot + bet)) * 100, 1);
  const betPctOfPot = roundTo((bet / pot) * 100, 1);

  return {
    ok: true,
    potSize: roundTo(pot, 2),
    betSize: roundTo(bet, 2),
    betPctOfPot,
    breakEvenEquityPct,
    potOddsRatio,
    potOddsRatioLabel: `${potOddsRatio.toFixed(2)}:1`,
    mdfPct,
    formulaSummary: sanitizeAsciiText(
      `Call ${roundTo(bet, 2)} into ${roundTo(pot, 2)} (${betPctOfPot}% pot) requires ${breakEvenEquityPct}% equity (${potOddsRatio.toFixed(2)}:1) | MDF: ${mdfPct}%`,
      220,
    ),
  };
}

function escapeTsvCell(value) {
  const raw = sanitizeAsciiText(value ?? '', 360).replace(/\t/g, ' ');
  return /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
}

export function buildAnkiStudyDeckTsv(missedSpots = []) {
  const rows = (Array.isArray(missedSpots) ? missedSpots : [])
    .filter((spot) => spot && typeof spot === 'object')
    .slice(0, 200);

  const lines = ['#separator:tab', '#html:false', '#columns:Front\tBack\tTags'];
  for (const spot of rows) {
    const gameId = sanitizeAsciiText(spot.gameId || 'training', 64);
    const street = sanitizeAsciiText(spot.street || 'general', 24);
    const pos = sanitizeAsciiText(spot.position || spot.heroPosition || 'ANY', 24);
    const board = Array.isArray(spot.boardCards) && spot.boardCards.length > 0
      ? `Board ${spot.boardCards.join(' ')}`
      : sanitizeAsciiText(spot.board || '', 40);
    const hand = Array.isArray(spot.heroCards) && spot.heroCards.length > 0
      ? `Hero ${spot.heroCards.join(' ')}`
      : sanitizeAsciiText(spot.heroHand || '', 24);
    const front = [gameId, pos, street.toUpperCase(), hand, board].filter(Boolean).join(' | ');
    const evPart = Number.isFinite(Number(spot.evLossBb))
      ? `Measured EV Loss: ${roundTo(Math.abs(Number(spot.evLossBb)), 2)} BB`
      : null;
    const back = [
      spot.correctConcept || spot.correctAction ? `Reviewed Play: ${sanitizeAsciiText(spot.correctConcept || spot.correctAction, 80)}` : null,
      evPart,
      spot.explanation ? sanitizeAsciiText(spot.explanation, 220) : 'Review this spot inside Smarter.Poker Training.',
    ].filter(Boolean).join(' | ');
    const tags = `smarter_poker ${gameId.replace(/[^a-z0-9_-]/gi, '_')} ${street.replace(/[^a-z0-9_-]/gi, '_')}`;
    lines.push(`${escapeTsvCell(front)}\t${escapeTsvCell(back)}\t${escapeTsvCell(tags)}`);
  }

  return `${lines.join('\n')}\n`;
}

export function matchClubArenaHandToTrainingGame(handSummary = {}) {
  const src = handSummary && typeof handSummary === 'object' ? handSummary : {};
  const gameType = String(src.gameType || src.format || 'cash').trim().toLowerCase();
  const street = String(src.street || 'flop').trim().toLowerCase();
  const potType = String(src.potType || 'srp').trim().toLowerCase();
  const stackBb = Number.isFinite(Number(src.effectiveStackBb)) ? Number(src.effectiveStackBb) : 100;

  let gameId = 'cash-002';
  let gameTitle = 'C-Bet Academy';
  let difficulty = 'grouped';

  if (gameType.includes('spin') || gameType.includes('sng')) {
    gameId = 'spins-003';
    gameTitle = 'Spins Short-Stack Strategy';
    difficulty = 'grouped';
  } else if (gameType.includes('mtt') || gameType.includes('tournament')) {
    gameId = stackBb <= 25 ? 'mtt-003' : 'mtt-001';
    gameTitle = stackBb <= 25 ? 'Bubble Pressure' : 'MTT Fundamentals';
    difficulty = stackBb <= 25 ? 'exact' : 'grouped';
  } else if (potType === '3bp' || potType === '4bp') {
    gameId = 'cash-007';
    gameTitle = '3-Bet Pot Navigation';
    difficulty = 'exact';
  } else if (street === 'river') {
    gameId = 'cash-012';
    gameTitle = 'River Decisions';
    difficulty = 'exact';
  } else if (street === 'turn') {
    gameId = 'cash-003';
    gameTitle = 'Turn Barreling';
    difficulty = 'grouped';
  } else if (street === 'preflop') {
    gameId = 'cash-001';
    gameTitle = 'Preflop Opening Ranges';
    difficulty = 'simple';
  } else if (stackBb <= 40) {
    gameId = 'cash-010';
    gameTitle = 'Short-Stack Cash';
    difficulty = 'grouped';
  }

  return {
    gameId,
    gameTitle,
    difficulty,
    arenaHref: `/hub/training/arena/${gameId}?difficulty=${encodeURIComponent(difficulty)}&source=club_arena_hand`,
    caveat: 'Closest reviewed Training Game concept match for your completed Club Arena hand (not a live solver calculation for this exact board).',
  };
}

// -----------------------------------------------------------------------------
// 12. Wave T: Position x Street Leak Heatmap, Opt-In Difficulty Promotion,
//     Streak-At-Risk Notification Payload, JSON Backup Snapshot & Spot Card URL
// -----------------------------------------------------------------------------

const HEATMAP_POSITIONS = Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
const HEATMAP_STREETS = Object.freeze(['preflop', 'flop', 'turn', 'river']);

export function buildPositionStreetLeakHeatmap(topLeaks = []) {
  const safeLeaks = Array.isArray(topLeaks) ? topLeaks : [];
  const cellMap = new Map();

  for (const pos of HEATMAP_POSITIONS) {
    for (const street of HEATMAP_STREETS) {
      cellMap.set(`${pos}|${street}`, {
        position: pos,
        street,
        missCount: 0,
        evLossSum: 0,
        evLossSamples: 0,
        topGameId: null,
        topGameMisses: 0,
      });
    }
  }

  for (const leak of safeLeaks) {
    if (!leak || typeof leak !== 'object') continue;
    const rawPos = String(leak.position || '').trim().toUpperCase();
    const pos = HEATMAP_POSITIONS.includes(rawPos) ? rawPos : 'BTN';
    const rawStreet = String(leak.street || '').trim().toLowerCase();
    const street = HEATMAP_STREETS.includes(rawStreet) ? rawStreet : 'flop';
    const cell = cellMap.get(`${pos}|${street}`);
    if (!cell) continue;
    const misses = Math.max(0, Math.round(Number(leak.missCount) || 0));
    cell.missCount += misses;
    if (Number.isFinite(Number(leak.avgEvLossBb)) && misses > 0) {
      cell.evLossSum += Math.abs(Number(leak.avgEvLossBb)) * misses;
      cell.evLossSamples += misses;
    }
    if (leak.gameId && misses >= cell.topGameMisses) {
      cell.topGameId = String(leak.gameId).trim();
      cell.topGameMisses = misses;
    }
  }

  const cells = [];
  let maxMisses = 0;
  for (const cell of cellMap.values()) {
    if (cell.missCount > maxMisses) maxMisses = cell.missCount;
    const avgEvLossBb = cell.evLossSamples > 0
      ? roundTo(cell.evLossSum / cell.evLossSamples, 2)
      : null;
    const severity = cell.missCount >= 4 ? 'hot' : cell.missCount >= 1 ? 'warm' : 'clear';
    const fallbackGameId = cell.street === 'preflop'
      ? 'cash-001'
      : cell.street === 'turn'
        ? 'cash-003'
        : cell.street === 'river'
          ? 'cash-012'
          : 'cash-002';
    const drillGameId = cell.topGameId || fallbackGameId;
    cells.push({
      position: cell.position,
      street: cell.street,
      missCount: cell.missCount,
      avgEvLossBb,
      severity,
      drillGameId,
      drillHref: `/hub/training/arena/${encodeURIComponent(drillGameId)}?position=${encodeURIComponent(cell.position)}&street=${encodeURIComponent(cell.street)}`,
    });
  }

  return {
    positions: [...HEATMAP_POSITIONS],
    streets: [...HEATMAP_STREETS],
    maxMisses,
    cells,
  };
}

export function evaluateDifficultyPromotionPrompt({
  recentSessions = [],
  currentDifficulty = 'simple',
} = {}) {
  const normDiff = String(currentDifficulty || 'simple').trim().toLowerCase();
  if (normDiff !== 'simple' && normDiff !== 'grouped') {
    return {
      shouldPrompt: false,
      currentDifficulty: normDiff,
      nextDifficulty: null,
      qualifyingStreak: 0,
      headline: '',
      detail: '',
    };
  }

  const completed = (Array.isArray(recentSessions) ? recentSessions : [])
    .filter((s) => s && typeof s === 'object' && Number(s.accuracy ?? s.accuracyPct) >= 0)
    .slice(0, 10);

  let qualifyingStreak = 0;
  for (const s of completed) {
    const acc = Number(s.accuracy ?? s.accuracyPct);
    if (Number.isFinite(acc) && acc >= 85) {
      qualifyingStreak += 1;
    } else {
      break;
    }
  }

  if (qualifyingStreak < 3) {
    return {
      shouldPrompt: false,
      currentDifficulty: normDiff,
      nextDifficulty: normDiff === 'simple' ? 'grouped' : 'exact',
      qualifyingStreak,
      headline: '',
      detail: '',
    };
  }

  const nextDifficulty = normDiff === 'simple' ? 'grouped' : 'exact';
  const nextLabel = nextDifficulty === 'exact' ? 'Exact Sizing' : 'Grouped Sizing';

  return {
    shouldPrompt: true,
    currentDifficulty: normDiff,
    nextDifficulty,
    qualifyingStreak,
    headline: `Ready For ${nextLabel}?`,
    detail: sanitizeAsciiText(
      `You averaged 85%+ across ${qualifyingStreak} consecutive sessions on ${normDiff}. Optionally step up to ${nextLabel} on your next drill (your choice, never switched automatically).`,
      220,
    ),
  };
}

export function buildStreakAndLeakNotificationPayload({
  dailyStudyGoal = null,
  sm2DueTotal = 0,
  pushPrefs = null,
} = {}) {
  const streakEnabled = pushPrefs?.streakAtRisk !== false;
  const goal = dailyStudyGoal && typeof dailyStudyGoal === 'object' ? dailyStudyGoal : null;
  const remaining = Math.max(0, Math.round(Number(goal?.remainingHands) || 0));
  const streak = Math.max(0, Math.round(Number(goal?.currentStreak) || 0));
  const due = Math.max(0, Math.round(Number(sm2DueTotal) || 0));

  if (!streakEnabled || (remaining === 0 && due === 0)) {
    return {
      shouldNotify: false,
      kind: 'none',
      title: '',
      body: '',
      deepLinkHref: '/hub/training',
    };
  }

  if (streak > 0 && remaining > 0) {
    return {
      shouldNotify: true,
      kind: 'streak_at_risk',
      title: `Protect Your ${streak}-Day Study Streak`,
      body: sanitizeAsciiText(
        `Complete ${remaining} more ${remaining === 1 ? 'hand' : 'hands'} today to hit your ${goal?.tierLabel || 'Daily'} goal${due > 0 ? ` (${due} SM-2 reviews due)` : ''}.`,
        200,
      ),
      deepLinkHref: '/hub/training/arena/cash-002?source=streak_reminder',
    };
  }

  return {
    shouldNotify: true,
    kind: 'sm2_due',
    title: 'Spaced-Repetition Reviews Ready',
    body: sanitizeAsciiText(
      `You have ${due} due SM-2 leak ${due === 1 ? 'review' : 'reviews'} queued for rapid retention.`,
      200,
    ),
    deepLinkHref: '/hub/training/arena/cash-002?source=sm2_due',
  };
}

export function buildWeeklyProgressJsonSnapshot({
  weeklyDigest = null,
  dailyStudyGoal = null,
  heatmap = null,
} = {}) {
  const digest = weeklyDigest && typeof weeklyDigest === 'object' ? weeklyDigest : {};
  const goal = dailyStudyGoal && typeof dailyStudyGoal === 'object' ? dailyStudyGoal : null;
  const map = heatmap && typeof heatmap === 'object' ? heatmap : null;

  return JSON.stringify({
    schemaVersion: 'training.progress.snapshot.v1',
    exportedAt: new Date().toISOString(),
    piiFree: true,
    windowDays: digest.windowDays ?? 7,
    decisionsInWindow: digest.decisionsInWindow ?? 0,
    accuracyPct: digest.accuracyPct ?? null,
    sm2DueTotal: digest.sm2DueTotal ?? 0,
    calibration: digest.calibration || null,
    dailyStudyGoal: goal ? {
      tierId: goal.tierId,
      targetHands: goal.targetHands,
      handsToday: goal.handsToday,
      progressPct: goal.progressPct,
      currentStreak: goal.currentStreak,
    } : null,
    topLeaks: Array.isArray(digest.topLeaks)
      ? digest.topLeaks.slice(0, 25).map((l) => ({
        gameId: sanitizeAsciiText(l.gameId || '', 64),
        position: sanitizeAsciiText(l.position || 'ANY', 16),
        street: sanitizeAsciiText(l.street || 'general', 24),
        missCount: Number(l.missCount) || 0,
        avgEvLossBb: l.avgEvLossBb ?? null,
      }))
      : [],
    hotCells: Array.isArray(map?.cells)
      ? map.cells.filter((c) => c.missCount > 0).map((c) => ({
        position: c.position,
        street: c.street,
        missCount: c.missCount,
        avgEvLossBb: c.avgEvLossBb,
      }))
      : [],
  }, null, 2);
}

export function buildSpoilerFreeSpotCardUrl({
  gameId = 'cash-002',
  street = 'flop',
  heroPosition = 'BTN',
  villainPosition = 'BB',
  stackDepth = 100,
  boardCards = [],
} = {}) {
  const params = new URLSearchParams();
  params.set('gameId', sanitizeAsciiText(gameId, 64));
  params.set('street', sanitizeAsciiText(street, 20));
  params.set('spot', sanitizeAsciiText(`${heroPosition} vs ${villainPosition} ${stackDepth}BB`, 64));
  if (Array.isArray(boardCards) && boardCards.length > 0) {
    params.set('board', boardCards.slice(0, 5).map((c) => sanitizeAsciiText(c, 4)).join(' '));
  }
  params.set('spoilerFree', '1');
  return `/api/og/training-daily-card?${params.toString()}`;
}

// ============================================================================
// WAVE U - JARVIS ADAPTIVE 3-STEP STUDY CURRICULUM & QUICK COACHING PROMPTS
// ============================================================================

const STREET_FOCUS_MAP = Object.freeze({
  preflop: {
    conceptTitle: 'Preflop Opening And 3-Bet Range Geometry',
    conceptSummary: 'Review baseline open-raise thresholds, blocker selection, and stack-depth adjustments before drilling.',
    promptFocus: 'preflop range construction and 3-bet/call thresholds',
  },
  flop: {
    conceptTitle: 'Flop C-Bet Frequency And Board Texture Mechanics',
    conceptSummary: 'Compare range advantage vs nut advantage across dry, paired, and connected flop textures.',
    promptFocus: 'flop continuation-bet sizing, range advantage, and check-back protection',
  },
  turn: {
    conceptTitle: 'Turn Polarization And Equity Denial',
    conceptSummary: 'Study how geometric turn sizing polarizes value and bluffs when pot-to-stack ratios compress.',
    promptFocus: 'turn barrel selection, card-removal blockers, and pot geometry',
  },
  river: {
    conceptTitle: 'River Bluff-Catching And Minimum Defense Frequency',
    conceptSummary: 'Anchor river decisions around pot odds, blocker effects, and unexploitable bluff-to-value ratios.',
    promptFocus: 'river bluff-catching indifference, blocker priority, and value-bet thinness',
  },
});

export function buildJarvisStudyCurriculum({
  topLeak = null,
  hasVerifiedLeak = false,
  drillHref = '/hub/training/arena/cash-002',
} = {}) {
  const leak = topLeak && typeof topLeak === 'object' ? topLeak : {};
  const variant = sanitizeAsciiText(String(leak.variant || 'nlh').toUpperCase(), 16) || 'NLH';
  const streetKey = String(leak.street || 'flop').toLowerCase().trim();
  const streetInfo = STREET_FOCUS_MAP[streetKey] || STREET_FOCUS_MAP.flop;
  const streetLabel = streetKey.charAt(0).toUpperCase() + streetKey.slice(1);
  const position = sanitizeAsciiText(String(leak.position || 'BTN').toUpperCase(), 12) || 'BTN';
  const gameId = sanitizeAsciiText(String(leak.gameId || 'cash-002'), 64) || 'cash-002';
  const avgEvLossBb = Number.isFinite(Number(leak.avgEvLossBb)) ? Number(Number(leak.avgEvLossBb).toFixed(2)) : 0;
  const safeDrillHref = typeof drillHref === 'string' && drillHref.startsWith('/') ? drillHref : `/hub/training/arena/${encodeURIComponent(gameId)}`;

  const steps = [
    {
      stepNumber: 1,
      id: 'concept',
      phaseLabel: 'Concept Study',
      title: streetInfo.conceptTitle,
      summary: streetInfo.conceptSummary,
      href: '/hub/training/glossary?section=methodology',
      ctaLabel: 'Open Math Reference',
    },
    {
      stepNumber: 2,
      id: 'range',
      phaseLabel: 'Range Inspection',
      title: `Inspect ${position} ${streetLabel} 13x13 Solver Matrix`,
      summary: `Compare exact PioSOLVER frequencies, equity distribution, and nut share for ${variant} ${position} ${streetLabel} nodes.`,
      href: `/hub/training/spot-lab?street=${encodeURIComponent(streetKey)}&position=${encodeURIComponent(position)}`,
      ctaLabel: 'Open Spot Lab',
    },
    {
      stepNumber: 3,
      id: 'drill',
      phaseLabel: 'Targeted Drill',
      title: `Drill ${variant} ${position} ${streetLabel} (${gameId})`,
      summary: hasVerifiedLeak
        ? `Target your verified ${avgEvLossBb} BB/hand leak with immediate server-graded EV feedback.`
        : 'Complete 10 calibrated hands to establish your verified position-by-street baseline.',
      href: safeDrillHref,
      ctaLabel: 'Launch Targeted Drill',
    },
  ];

  const quickPrompts = [
    {
      id: 'principles',
      label: `Top 3 ${position} ${streetLabel} Principles`,
      prompt: `Break down the top 3 GTO principles for ${variant} ${position} ${streetLabel} play, focusing on ${streetInfo.promptFocus}.`,
    },
    {
      id: 'blockers',
      label: `${streetLabel} Blocker Priority`,
      prompt: `Which suit and rank blockers matter most when choosing between betting, calling, and folding from ${position} on the ${streetLabel} in ${variant}?`,
    },
    {
      id: 'mistakes',
      label: 'Common Pool Leaks',
      prompt: `What are the most costly mistakes players make from ${position} on the ${streetLabel} in ${variant}, and how should I verify my adjustments without over-folding or over-bluffing?`,
    },
  ];

  return {
    basis: hasVerifiedLeak ? 'verified-history' : 'baseline-calibration',
    variant,
    street: streetKey,
    position,
    gameId,
    steps,
    quickPrompts,
  };
}

// ============================================================================
// WAVE V - DAILY CHALLENGE 7-DAY CONSISTENCY STRIP
// ============================================================================

const WEEKDAY_SHORT = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

export function buildDailyConsistencyStrip({
  completedDays = [],
  todayDateKey = null,
  days = 7,
} = {}) {
  const safeDays = Math.min(14, Math.max(1, Number.parseInt(days, 10) || 7));
  const completedSet = new Set(
    (Array.isArray(completedDays) ? completedDays : [])
      .map((entry) => {
        if (typeof entry === 'string') return entry.slice(0, 10);
        if (entry && typeof entry === 'object') {
          const raw = entry.daily_id || entry.dailyId || entry.date || entry.completed_at || '';
          return String(raw).slice(0, 10);
        }
        return '';
      })
      .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)),
  );

  const anchorStr = typeof todayDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayDateKey.slice(0, 10))
    ? todayDateKey.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const [y, m, d] = anchorStr.split('-').map((n) => Number.parseInt(n, 10));
  const anchorUtc = Date.UTC(y, m - 1, d);

  const slots = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dt = new Date(anchorUtc - offset * 86_400_000);
    const key = dt.toISOString().slice(0, 10);
    slots.push({
      dateKey: key,
      dayLabel: WEEKDAY_SHORT[dt.getUTCDay()],
      completed: completedSet.has(key),
      isToday: offset === 0,
    });
  }

  const completedCount = slots.filter((s) => s.completed).length;
  const consistencyPct = Math.round((completedCount / safeDays) * 100);

  return {
    days: safeDays,
    completedCount,
    consistencyPct,
    slots,
  };
}

// ============================================================================
// WAVE Y - CATEGORY SKILL RATINGS & PERSONAL HAND TAKEAWAY NOTES
// ============================================================================

const SKILL_CATEGORIES = Object.freeze([
  { id: 'cash', label: 'Cash Games', prefix: 'cash-' },
  { id: 'mtt', label: 'Tournaments (MTT)', prefix: 'mtt-' },
  { id: 'spins', label: 'Spins & SNG', prefix: 'spins-' },
  { id: 'mental', label: 'Mental Game', prefix: 'psy-' },
]);

function inferSkillCategory(gameId) {
  const id = String(gameId || '').toLowerCase();
  if (id.startsWith('mtt-')) return 'mtt';
  if (id.startsWith('spins-') || id.startsWith('sng-')) return 'spins';
  if (id.startsWith('psy-')) return 'mental';
  return 'cash';
}

export function buildCategorySkillRatings({ sessions = [] } = {}) {
  const list = Array.isArray(sessions) ? sessions : [];
  const buckets = new Map(SKILL_CATEGORIES.map((cat) => [cat.id, []]));

  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const acc = Number(s.accuracy ?? s.verifiedAccuracy);
    if (!Number.isFinite(acc)) continue;
    const catId = inferSkillCategory(s.game_id || s.gameId);
    const hands = Math.max(1, Number(s.hands_played ?? s.handsPlayed ?? 10) || 10);
    buckets.get(catId).push({
      accuracy: Math.min(100, Math.max(0, acc)),
      hands,
      ts: new Date(s.created_at || s.createdAt || 0).getTime() || 0,
    });
  }

  const categories = SKILL_CATEGORIES.map((cat) => {
    const entries = (buckets.get(cat.id) || []).sort((a, b) => b.ts - a.ts);
    if (entries.length === 0) {
      return {
        id: cat.id,
        label: cat.label,
        sessionsCount: 0,
        handsTotal: 0,
        accuracyPct: null,
        trainingIndex: 1000,
        trend: 'Calibrating',
      };
    }

    const totalHands = entries.reduce((sum, e) => sum + e.hands, 0);
    const weightedAcc = entries.reduce((sum, e) => sum + e.accuracy * e.hands, 0) / Math.max(1, totalHands);
    const roundedAcc = Math.round(weightedAcc);
    const volumeBonus = Math.min(180, Math.round(Math.log2(entries.length + 1) * 45));
    const rawIndex = Math.round(1000 + (roundedAcc - 65) * 14 + volumeBonus);
    const trainingIndex = Math.min(2200, Math.max(800, rawIndex));

    let trend = 'Steady';
    if (entries.length >= 4) {
      const recentAvg = entries.slice(0, 2).reduce((s, e) => s + e.accuracy, 0) / 2;
      const priorAvg = entries.slice(2, 4).reduce((s, e) => s + e.accuracy, 0) / 2;
      if (recentAvg - priorAvg >= 5) trend = 'Improving';
      else if (priorAvg - recentAvg >= 5) trend = 'Needs Focus';
    } else if (roundedAcc < 65) {
      trend = 'Needs Focus';
    }

    return {
      id: cat.id,
      label: cat.label,
      sessionsCount: entries.length,
      handsTotal: totalHands,
      accuracyPct: roundedAcc,
      trainingIndex,
      trend,
    };
  });

  const active = categories.filter((c) => c.sessionsCount > 0);
  const overallIndex = active.length > 0
    ? Math.round(active.reduce((sum, c) => sum + c.trainingIndex, 0) / active.length)
    : 1000;

  return {
    overallIndex,
    activeCategoryCount: active.length,
    categories,
  };
}

export const HAND_NOTE_TAGS = Object.freeze([
  '#overbluff',
  '#thin-value',
  '#icm-fold',
  '#blocker-miss',
  '#sizing-tell',
]);

export function buildPersonalHandNoteRecord({
  gameId = 'cash-002',
  questionId = '',
  tag = '#blocker-miss',
  note = '',
} = {}) {
  const cleanNote = sanitizeAsciiText(note, 220);
  const safeTag = HAND_NOTE_TAGS.includes(tag) ? tag : '#blocker-miss';
  return {
    id: `${sanitizeAsciiText(gameId, 64)}::${sanitizeAsciiText(questionId || 'spot', 120)}`,
    gameId: sanitizeAsciiText(gameId, 64) || 'cash-002',
    questionId: sanitizeAsciiText(questionId, 120),
    tag: safeTag,
    note: cleanNote,
    savedAt: new Date().toISOString(),
  };
}

export function personalHandNotesStorageKey(userId) {
  const cleanOwner = sanitizeAsciiText(userId || 'anon', 80) || 'anon';
  return `sp_training_hand_notes_v1::${cleanOwner}`;
}

export function readPersonalHandNotes(userId, storage = null) {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || typeof store.getItem !== 'function') return [];
  try {
    const raw = JSON.parse(store.getItem(personalHandNotesStorageKey(userId)) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.gameId === 'string')
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function savePersonalHandNote(userId, input, storage = null) {
  const record = buildPersonalHandNoteRecord(input);
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readPersonalHandNotes(userId, store);
  const next = [record, ...existing.filter((entry) => entry.id !== record.id)].slice(0, 100);
  if (store && typeof store.setItem === 'function') {
    try {
      store.setItem(personalHandNotesStorageKey(userId), JSON.stringify(next));
    } catch {
      // Storage quota or private browsing - return in-memory list cleanly.
    }
  }
  return { record, notes: next };
}

export function deletePersonalHandNote(userId, noteId, storage = null) {
  const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readPersonalHandNotes(userId, store);
  const next = existing.filter((entry) => entry.id !== noteId);
  if (store && typeof store.setItem === 'function') {
    try {
      store.setItem(personalHandNotesStorageKey(userId), JSON.stringify(next));
    } catch {
      // Ignore storage write refusal.
    }
  }
  return next;
}

export function buildPersonalHandNotesExportCsv(notes = []) {
  const safeCell = (raw) => {
    let text = sanitizeAsciiText(raw, 240);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = ['SavedAt', 'GameId', 'QuestionId', 'Tag', 'Note'].join(',');
  const rows = (Array.isArray(notes) ? notes : [])
    .filter((entry) => entry && typeof entry === 'object')
    .slice(0, 100)
    .map((entry) => [
      safeCell(entry.savedAt || ''),
      safeCell(entry.gameId || ''),
      safeCell(entry.questionId || ''),
      safeCell(entry.tag || ''),
      safeCell(entry.note || ''),
    ].join(','));
  return [header, ...rows].join('\n');
}

export function buildPersonalHandNotesAnkiTsv(notes = []) {
  const safeField = (raw) => {
    let text = sanitizeAsciiText(raw, 240).replace(/[\t\r\n]+/g, ' ').trim();
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return text;
  };
  return (Array.isArray(notes) ? notes : [])
    .filter((entry) => entry && typeof entry === 'object')
    .slice(0, 100)
    .map((entry) => {
      const game = safeField(entry.gameId || 'training');
      const tag = safeField(entry.tag || 'Study');
      const qid = safeField(entry.questionId || '');
      const front = qid ? `${game} (${qid}) [${tag}]` : `${game} [${tag}]`;
      const back = safeField(entry.note || '');
      const ankiTag = tag.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return `${front}\t${back}\tsmarter_poker ${ankiTag}`;
    })
    .join('\n');
}

export function buildPersonalHandNotesMarkdown(notes = []) {
  const safeText = (raw) => sanitizeAsciiText(raw, 240).replace(/[\r\n]+/g, ' ').trim();
  const list = (Array.isArray(notes) ? notes : [])
    .filter((entry) => entry && typeof entry === 'object')
    .slice(0, 100);
  const lines = ['# Smarter.Poker Personal Hand Notes', ''];
  for (const entry of list) {
    const game = safeText(entry.gameId || 'training');
    const tag = safeText(entry.tag || 'Study');
    const saved = safeText(entry.savedAt || '');
    const note = safeText(entry.note || '');
    lines.push(`- **[${tag}] ${game}**${saved ? ` (${saved.slice(0, 10)})` : ''}: ${note}`);
  }
  return lines.join('\n');
}

export function mergePersonalHandNotes(localNotes = [], remoteNotes = []) {
  const byId = new Map();
  const ingest = (list) => {
    for (const entry of Array.isArray(list) ? list : []) {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id) continue;
      const prev = byId.get(entry.id);
      const prevTs = prev?.savedAt ? Date.parse(prev.savedAt) : -1;
      const nextTs = entry.savedAt ? Date.parse(entry.savedAt) : 0;
      if (!prev || (Number.isFinite(nextTs) ? nextTs : 0) >= (Number.isFinite(prevTs) ? prevTs : -1)) {
        byId.set(entry.id, entry);
      }
    }
  };
  ingest(localNotes);
  ingest(remoteNotes);
  return [...byId.values()]
    .sort((a, b) => (Date.parse(b.savedAt || 0) || 0) - (Date.parse(a.savedAt || 0) || 0))
    .slice(0, 100);
}
