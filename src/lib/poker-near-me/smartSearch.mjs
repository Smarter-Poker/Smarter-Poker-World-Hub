/**
 * Smart Natural-Language & Poker Room Nickname Search Helper.
 * Resolves common player nicknames ("The Bike", "TCH", "Lodge", "Borgata")
 * and extracts structured intent filters ("under $150", "24 hour", "PLO", "tonight").
 */

export const POKER_ROOM_NICKNAMES = {
  'bike': 'Parkwest Bicycle Casino',
  'the bike': 'Parkwest Bicycle Casino',
  'bikes': 'Parkwest Bicycle Casino',
  'bicycle': 'Parkwest Bicycle Casino',
  'tch': 'Texas Card House',
  'lodge': 'The Lodge Card Club',
  'the lodge': 'The Lodge Card Club',
  'commerce': 'Commerce Casino',
  'gardens': 'The Gardens Casino',
  'hustler': 'Hustler Casino',
  'bay 101': 'Bay 101 Casino',
  'bay101': 'Bay 101 Casino',
  'borgata': 'Borgata Hotel Casino & Spa',
  'parx': 'Parx Casino',
  'wynn': 'Wynn Las Vegas',
  'encore': 'Encore Boston Harbor',
  'aria': 'ARIA Resort & Casino',
  'bellagio': 'Bellagio',
  'venetian': 'The Venetian Resort',
  'mgm nh': 'MGM National Harbor',
  'national harbor': 'MGM National Harbor',
  'hard rock': 'Seminole Hard Rock',
  'seminole': 'Seminole Hard Rock',
  'bestbet': 'bestbet Jacksonville',
  'foxwoods': 'Foxwoods Resort Casino',
  'mohegan': 'Mohegan Sun',
  'thunder valley': 'Thunder Valley Casino Resort',
  'champions': 'Champions Club',
  'prime social': 'Prime Social',
  'lucky chances': 'Lucky Chances Casino',
  'oaks': 'Oaks Card Club',
};

export function resolveNicknameQuery(rawQuery) {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return { original: '', resolved: '', matchedNickname: null };
  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (POKER_ROOM_NICKNAMES[lower]) {
    return { original: trimmed, resolved: POKER_ROOM_NICKNAMES[lower], matchedNickname: lower };
  }
  return { original: trimmed, resolved: trimmed, matchedNickname: null };
}

export function parseSmartDiscoveryQuery(rawQuery) {
  const { original, resolved, matchedNickname } = resolveNicknameQuery(rawQuery);
  const lower = original.toLowerCase();

  let maxBuyin = null;
  const underMatch = lower.match(/\b(?:under|below|max|<=?)\s*\$?(\d{2,5})\b/);
  if (underMatch) {
    const val = parseInt(underMatch[1], 10);
    if (val >= 10 && val <= 100000) maxBuyin = val;
  }

  let minGuaranteed = null;
  const gtdMatch = lower.match(/\b\$?(\d+(?:\.\d+)?)\s*(k|m)?\s*\+?\s*(?:gtd|guaranteed)\b/i)
    || lower.match(/\b(?:gtd|guaranteed)\s*\$?(\d+(?:\.\d+)?)\s*(k|m)?\+?\b/i);
  if (gtdMatch) {
    const mult = gtdMatch[2]?.toLowerCase() === 'm' ? 1_000_000 : gtdMatch[2]?.toLowerCase() === 'k' ? 1_000 : 1;
    minGuaranteed = Math.round(parseFloat(gtdMatch[1]) * mult);
  }

  let gameFamily = null;
  if (/\b(?:plo|pot[- ]?limit omaha|omaha)\b/i.test(lower)) gameFamily = 'PLO';
  else if (/\b(?:big\s*o|plo5|5[- ]?card)\b/i.test(lower)) gameFamily = 'BIG_O';
  else if (/\b(?:mixed|horse|stud|razz|o8|oe)\b/i.test(lower)) gameFamily = 'MIXED';
  else if (/\b(?:nlh|nlhe|no[- ]?limit|hold'?em)\b/i.test(lower)) gameFamily = 'NLH';

  const open24h = /\b(24\s*\/?\s*7|24\s*hours?|open\s*late|all\s*night)\b/i.test(lower);
  const openNow = /\b(open\s*now|running\s*now|tonight)\b/i.test(lower);
  const tournamentIntent = /\b(tournament|tournaments|tourney|tourneys|mtt|daily|gtd|guaranteed|deepstack|bounty|freeroll)\b/i.test(lower) || maxBuyin !== null || minGuaranteed !== null;

  let dayIntent = null;
  if (/\btonight\b/i.test(lower)) dayIntent = 'tonight';
  else if (/\btoday\b/i.test(lower)) dayIntent = 'today';
  else if (/\btomorrow\b/i.test(lower)) dayIntent = 'tomorrow';
  else if (/\bthis\s+weekend\b|\bweekend\b/i.test(lower)) dayIntent = 'weekend';
  else {
    const wd = lower.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
    if (wd) dayIntent = wd[1].charAt(0).toUpperCase() + wd[1].slice(1).toLowerCase();
  }

  const CORRIDOR_PATTERNS = [
    { re: /\b(?:las\s+vegas|vegas|strip)\b/i, corridor: 'Las Vegas', stateCode: 'NV' },
    { re: /\b(?:south\s+florida|miami|ft\.?\s*lauderdale|fort\s+lauderdale|hollywood\s+fl|pompano)\b/i, corridor: 'South Florida', stateCode: 'FL' },
    { re: /\b(?:tampa|st\.?\s*pete|sarasota)\b/i, corridor: 'Tampa Bay', stateCode: 'FL' },
    { re: /\b(?:austin|round\s+rock)\b/i, corridor: 'Austin', stateCode: 'TX' },
    { re: /\b(?:houston)\b/i, corridor: 'Houston', stateCode: 'TX' },
    { re: /\b(?:dallas|dfw|fort\s+worth)\b/i, corridor: 'Dallas / DFW', stateCode: 'TX' },
    { re: /\b(?:los\s+angeles|la\s+poker|in\s+la\b|near\s+la\b)\b/i, corridor: 'Los Angeles', stateCode: 'CA' },
    { re: /\b(?:bay\s+area|san\s+jose|san\s+francisco)\b/i, corridor: 'Bay Area', stateCode: 'CA' },
    { re: /\b(?:atlantic\s+city|in\s+ac\b)\b/i, corridor: 'Atlantic City', stateCode: 'NJ' },
    { re: /\b(?:phoenix|scottsdale)\b/i, corridor: 'Phoenix / Scottsdale', stateCode: 'AZ' },
    { re: /\b(?:boston|new\s+england)\b/i, corridor: 'Boston', stateCode: 'MA' },
    { re: /\b(?:chicago|chicagoland)\b/i, corridor: 'Chicago', stateCode: 'IL' },
  ];
  let corridor = null;
  let stateCode = null;
  for (const item of CORRIDOR_PATTERNS) {
    if (item.re.test(lower)) {
      corridor = item.corridor;
      stateCode = item.stateCode;
      break;
    }
  }
  if (!stateCode) {
    const stMatch = original.match(/\b(?:in|near)\s+([A-Z]{2})\b/);
    if (stMatch) stateCode = stMatch[1];
  }

  return {
    original,
    resolved,
    matchedNickname,
    maxBuyin,
    minGuaranteed,
    gameFamily,
    open24h,
    openNow,
    tournamentIntent,
    dayIntent,
    corridor,
    stateCode,
  };
}
