/**
 * Canonical Cash-Game & Stakes Taxonomy for Poker Near Me.
 *
 * Normalizes messy live cash-game strings across PokerAtlas, Bravo, and Club Commander
 * (e.g. "1/2 NL", "$1/$3 No-Limit Hold'em ($100-$500)", "2-5 PLO Bomb Pot", "4/8 Limit O8")
 * into one deterministic, filterable structure so stake and game filters never miss rooms
 * due to source formatting differences.
 *
 * Pure module: zero external dependencies.
 */

export const GAME_FAMILIES = Object.freeze([
  'NLH',
  'PLO',
  'PLO8',
  'BIG_O',
  'LHE',
  'LIMIT_OMAHA',
  'STUD',
  'STUD8',
  'RAZZ',
  'HORSE',
  'MIXED',
  'DRAW',
  'SHORT_DECK',
  'OTHER',
]);

const FAMILY_LABELS = Object.freeze({
  NLH: 'NLH',
  PLO: 'PLO',
  PLO8: 'PLO8',
  BIG_O: 'Big O',
  LHE: "Limit Hold'em",
  LIMIT_OMAHA: 'Limit Omaha',
  STUD: '7-Card Stud',
  STUD8: 'Stud Hi-Lo',
  RAZZ: 'Razz',
  HORSE: 'HORSE',
  MIXED: 'Mixed',
  DRAW: 'Draw',
  SHORT_DECK: 'Short Deck',
  OTHER: 'Poker',
});

const FILTER_FAMILY_MAP = Object.freeze({
  nlh: new Set(['NLH']),
  holdem: new Set(['NLH', 'LHE']),
  'no-limit-holdem': new Set(['NLH']),
  'limit-holdem': new Set(['LHE']),
  lhe: new Set(['LHE']),
  plo: new Set(['PLO', 'PLO8', 'BIG_O']),
  'pot-limit-omaha': new Set(['PLO', 'PLO8', 'BIG_O']),
  omaha: new Set(['PLO', 'PLO8', 'BIG_O', 'LIMIT_OMAHA']),
  'limit-omaha': new Set(['LIMIT_OMAHA']),
  'big-o': new Set(['BIG_O']),
  bigo: new Set(['BIG_O']),
  stud: new Set(['STUD', 'STUD8', 'RAZZ']),
  'seven-card-stud': new Set(['STUD', 'STUD8']),
  mixed: new Set(['MIXED', 'HORSE', 'STUD', 'STUD8', 'RAZZ', 'DRAW', 'BIG_O', 'PLO8', 'LIMIT_OMAHA', 'SHORT_DECK']),
  'mixed-games': new Set(['MIXED', 'HORSE', 'STUD', 'STUD8', 'RAZZ', 'DRAW', 'BIG_O', 'PLO8', 'LIMIT_OMAHA', 'SHORT_DECK']),
  horse: new Set(['HORSE', 'MIXED']),
  draw: new Set(['DRAW']),
});

function parseDollarNumber(raw) {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/[$,\s]/g, '').trim();
  if (!cleaned) return null;
  if (/^\d+(?:\.\d+)?k$/i.test(cleaned)) {
    const n = Number.parseFloat(cleaned.slice(0, -1));
    return Number.isFinite(n) ? Math.round(n * 1000) : null;
  }
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseBuyinRange(text) {
  if (!text) return { minBuyin: null, maxBuyin: null };
  const s = String(text);
  // Range like "$100-$500", "$100 - $1,000", "$300 to $1k", "Min $100 Max $500"
  const rangeMatch = s.match(/\$?\s*(\d[\d,]*(?:\.\d+)?k?)\s*(?:-|to|–|—)\s*\$?\s*(\d[\d,]*(?:\.\d+)?k?)/i);
  if (rangeMatch) {
    const min = parseDollarNumber(rangeMatch[1]);
    const max = parseDollarNumber(rangeMatch[2]);
    if (min != null && max != null && max >= min && max >= 20) {
      return { minBuyin: min, maxBuyin: max };
    }
  }
  const minOnly = s.match(/\bmin(?:imum)?\s*\$?\s*(\d[\d,]*(?:\.\d+)?k?)/i);
  const maxOnly = s.match(/\bmax(?:imum)?\s*\$?\s*(\d[\d,]*(?:\.\d+)?k?)/i);
  const min = minOnly ? parseDollarNumber(minOnly[1]) : null;
  const max = maxOnly ? parseDollarNumber(maxOnly[1]) : null;
  if (min != null || max != null) return { minBuyin: min, maxBuyin: max };
  // Uncapped buy-in like "$300+ (No Max)" or "$500+"
  const uncapped = s.match(/\$(\d[\d,]*(?:\.\d+)?k?)\s*\+/i);
  if (uncapped) {
    const val = parseDollarNumber(uncapped[1]);
    if (val != null && val >= 20) return { minBuyin: val, maxBuyin: null };
  }
  return { minBuyin: null, maxBuyin: null };
}

function detectFamily(text) {
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return { family: 'OTHER', limitType: 'unknown', isHighLow: false };

  const isHighLow = /\b(hi[\s/-]?lo|h\/l|o8|plo8|stud\s*8|8[\s/-]?or[\s/-]?better|split)\b/i.test(s);
  const isPotLimit = /\b(plo\d*|pot[\s-]?limit|pl\s*omaha)\b/i.test(s);
  const isNoLimit = /\b(nlh|nlhe|nl\b|no[\s-]?limit)\b/i.test(s);
  const isFixedLimit = !isNoLimit && !isPotLimit && /\b(limit|lhe|flhe|fixed[\s-]?limit)\b/i.test(s);

  if (/\b(short[\s-]?deck|6\+|six\s*plus)\b/i.test(s)) {
    return { family: 'SHORT_DECK', limitType: isPotLimit ? 'pot_limit' : 'no_limit', isHighLow: false };
  }
  if (/\b(big[\s-]?o|5[\s-]?card\s*plo8|plo5\s*hi[\s/-]?lo)\b/i.test(s)) {
    return { family: 'BIG_O', limitType: isFixedLimit ? 'fixed_limit' : 'pot_limit', isHighLow: true };
  }
  if (/\b(plo\s*8|plo8|plo\s*hi[\s/-]?lo|pot[\s-]?limit\s*omaha\s*(?:8|hi[\s/-]?lo))\b/i.test(s)) {
    return { family: 'PLO8', limitType: 'pot_limit', isHighLow: true };
  }
  if (/\b(plo|plo4|plo5|plo6|pot[\s-]?limit\s*omaha)\b/i.test(s) || (isPotLimit && /\bomaha\b/i.test(s))) {
    return { family: isHighLow ? 'PLO8' : 'PLO', limitType: 'pot_limit', isHighLow };
  }
  if (/\b(horse|h\.o\.r\.s\.e\.?)\b/i.test(s)) {
    return { family: 'HORSE', limitType: 'fixed_limit', isHighLow: true };
  }
  if (/\b(mixed|mix\b|dealer'?s?\s*choice|8[\s-]?game|10[\s-]?game|oe\b|torse|sho?e\b)\b/i.test(s)) {
    return { family: 'MIXED', limitType: isPotLimit ? 'pot_limit' : (isNoLimit ? 'no_limit' : 'mixed'), isHighLow };
  }
  if (/\brazz\b/i.test(s)) {
    return { family: 'RAZZ', limitType: 'fixed_limit', isHighLow: false };
  }
  if (/\b(stud\s*8|stud\s*hi[\s/-]?lo|7[\s-]?card\s*stud\s*(?:8|hi[\s/-]?lo))\b/i.test(s)) {
    return { family: 'STUD8', limitType: 'fixed_limit', isHighLow: true };
  }
  if (/\b(7[\s-]?stud|7[\s-]?card\s*stud|stud)\b/i.test(s)) {
    return { family: isHighLow ? 'STUD8' : 'STUD', limitType: 'fixed_limit', isHighLow };
  }
  if (/\b(2-7|triple\s*draw|single\s*draw|badugi|badacey|badeucey|5[\s-]?card\s*draw|draw)\b/i.test(s)) {
    return { family: 'DRAW', limitType: isNoLimit ? 'no_limit' : 'fixed_limit', isHighLow };
  }
  if (/\b(omaha|o8|omaha\s*hi[\s/-]?lo|omaha\s*8)\b/i.test(s)) {
    if (isFixedLimit || /\bo8\b/i.test(s)) {
      return { family: 'LIMIT_OMAHA', limitType: 'fixed_limit', isHighLow: isHighLow || /\bo8\b/i.test(s) };
    }
    return { family: isHighLow ? 'PLO8' : 'PLO', limitType: isNoLimit ? 'no_limit' : 'pot_limit', isHighLow };
  }
  if (isNoLimit || /\b(nlh|nlhe|no[\s-]?limit\s*hold'?em)\b/i.test(s)) {
    return { family: 'NLH', limitType: 'no_limit', isHighLow: false };
  }
  if (isFixedLimit || /\b(lhe|limit\s*hold'?em)\b/i.test(s)) {
    return { family: 'LHE', limitType: 'fixed_limit', isHighLow: false };
  }
  if (/\bhold'?em\b/i.test(s)) {
    return { family: 'NLH', limitType: 'no_limit', isHighLow: false };
  }
  // Bare stakes like "3/6" or "4/8" without NL/PLO default to LHE in live poker shorthand,
  // while "1/2", "1/3", "2/5", "5/10" without qualifiers are overwhelmingly NLH.
  return { family: 'OTHER', limitType: 'unknown', isHighLow };
}

function formatBlind(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return `$${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.00$/, '')}`;
}

/**
 * Parse a live cash game name + optional buy-in range into a canonical taxonomy object.
 */
export function parseCanonicalCashGame(gameName, buyinRange = null) {
  const raw = String(gameName || '').trim();
  const isBombPot = /\b(bomb\s*pot|double[\s-]?board|dbbp)\b/i.test(raw);
  const isStraddle = /\b(straddle|rock|mandatory)\b/i.test(raw);

  // Extract parenthesized buy-in embedded in game name (e.g. "$1/$3 NLH ($100-$500)")
  let nameWithoutParens = raw;
  let embeddedBuyin = null;
  const parenMatch = raw.match(/\(([^)]*\$[^)]*|\d+\s*-\s*\d+[^)]*)\)/);
  if (parenMatch) {
    embeddedBuyin = parenMatch[1];
    nameWithoutParens = raw.replace(parenMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  // Extract 2- or 3-blind stake pattern (e.g. "$1/$2", "$1/$3/$5", "2-5", "1/2/5")
  let smallBlind = null;
  let bigBlind = null;
  let thirdBlind = null;
  const blindMatch = nameWithoutParens.match(/\$?\s*(\d+(?:\.\d+)?)\s*[\/\-]\s*\$?\s*(\d+(?:\.\d+)?)(?:\s*[\/\-]\s*\$?\s*(\d+(?:\.\d+)?))?/);
  if (blindMatch) {
    const a = Number.parseFloat(blindMatch[1]);
    const b = Number.parseFloat(blindMatch[2]);
    const c = blindMatch[3] != null ? Number.parseFloat(blindMatch[3]) : null;
    if (Number.isFinite(a) && Number.isFinite(b) && b >= a && a <= 5000 && b <= 20000) {
      smallBlind = a;
      bigBlind = b;
      if (c != null && Number.isFinite(c) && c >= b && c <= 50000) {
        thirdBlind = c;
      }
    }
  }

  let { family, limitType, isHighLow } = detectFamily(nameWithoutParens);
  if (family === 'OTHER' && smallBlind != null && bigBlind != null) {
    // Classic limit stakes (3/6, 4/8, 6/12, 8/16, 15/30, 20/40, 30/60, 40/80)
    const isClassicLimitRatio = bigBlind === smallBlind * 2 && [3, 4, 6, 8, 10, 15, 20, 30, 40, 50, 75, 100].includes(smallBlind) && smallBlind >= 3;
    family = isClassicLimitRatio ? 'LHE' : 'NLH';
    limitType = isClassicLimitRatio ? 'fixed_limit' : 'no_limit';
  }

  const buyin = parseBuyinRange(buyinRange || embeddedBuyin);
  // A spread game's two numbers are the least and the most a player may bet, not two blinds.
  const isSpread = /\bspread\b/i.test(raw);
  const stakesLabel = smallBlind != null && bigBlind != null
    ? (thirdBlind != null
      ? `${formatBlind(smallBlind)}/${formatBlind(bigBlind)}/${formatBlind(thirdBlind)}`
      : `${formatBlind(smallBlind)}/${formatBlind(bigBlind)}`)
    : null;
  const familyLabel = FAMILY_LABELS[family] || 'Poker';
  const canonicalLabel = [
    isSpread && stakesLabel ? stakesLabel.replaceAll('/', '-') : stakesLabel,
    isSpread ? 'Spread' : null,
    familyLabel,
    family === 'LIMIT_OMAHA' && /8\/b|\bo8\b|8[\s-]?or[\s-]?better/i.test(raw) ? '8/b' : null,
    isBombPot ? 'Bomb Pot' : null,
  ].filter(Boolean).join(' ');

  return {
    raw,
    family,
    familyLabel,
    limitType,
    smallBlind,
    bigBlind,
    thirdBlind,
    stakesLabel,
    minBuyin: buyin.minBuyin,
    maxBuyin: buyin.maxBuyin,
    isBombPot,
    isHighLow,
    isStraddle,
    canonicalLabel: canonicalLabel || raw,
  };
}

/**
 * Determine whether a game string (or pre-parsed canonical object) satisfies a user filter.
 * @param {string|object} gameOrParsed
 * @param {{ family?: string, maxBigBlind?: number, minBigBlind?: number, bombPotOnly?: boolean }} filter
 */
export function matchesCanonicalGameFilter(gameOrParsed, filter = {}) {
  const opts = typeof filter === 'string' ? { family: filter } : (filter || {});
  const parsed = typeof gameOrParsed === 'string'
    ? parseCanonicalCashGame(gameOrParsed)
    : (gameOrParsed?.family ? gameOrParsed : parseCanonicalCashGame(gameOrParsed?.game || gameOrParsed?.game_name || '', gameOrParsed?.buyin || gameOrParsed?.buyin_range || null));

  if (opts.family && opts.family !== 'all') {
    const key = String(opts.family).toLowerCase().trim();
    const allowed = FILTER_FAMILY_MAP[key];
    if (allowed) {
      if (!allowed.has(parsed.family)) return false;
    } else if (parsed.family.toLowerCase() !== key) {
      return false;
    }
  }
  if (opts.minBigBlind != null && Number.isFinite(Number(opts.minBigBlind))) {
    if (parsed.bigBlind == null || parsed.bigBlind < Number(opts.minBigBlind)) return false;
  }
  if (opts.maxBigBlind != null && Number.isFinite(Number(opts.maxBigBlind))) {
    if (parsed.bigBlind == null || parsed.bigBlind > Number(opts.maxBigBlind)) return false;
  }
  if (opts.bombPotOnly && !parsed.isBombPot) return false;
  return true;
}

/**
 * Group an array of game strings/objects by canonical family for clean display & counts.
 */
export function groupGamesByFamily(games = []) {
  const grouped = {};
  for (const item of games || []) {
    const parsed = typeof item === 'string'
      ? parseCanonicalCashGame(item)
      : parseCanonicalCashGame(item?.game || item?.game_name || '', item?.buyin || item?.buyin_range || null);
    if (!grouped[parsed.family]) grouped[parsed.family] = [];
    grouped[parsed.family].push(parsed);
  }
  return grouped;
}
