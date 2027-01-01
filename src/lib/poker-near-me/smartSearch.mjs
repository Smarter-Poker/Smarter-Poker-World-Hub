/**
 * Smart Natural-Language & Poker Room Nickname Search Helper.
 * Resolves common player nicknames ("The Bike", "TCH", "Lodge", "Borgata")
 * and extracts structured intent filters ("under $150", "24 hour", "PLO", "tonight").
 */

import { normalizeUsStateCode, US_STATE_NAME_TO_CODE } from './constants.mjs';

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
  'caesars': 'Caesars Palace',
  'horseshoe': 'Horseshoe Las Vegas',
  'ballys': 'Horseshoe Las Vegas',
  'resorts world': 'Resorts World Las Vegas',
  'south point': 'South Point',
  'orleans': 'The Orleans',
  'playground': 'Playground Poker Club',
};

export function levenshteinDistance(a, b) {
  const s = String(a || '').toLowerCase();
  const t = String(b || '').toLowerCase();
  if (s === t) return 0;
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

export function resolveFuzzyRoomNickname(rawQuery) {
  const lower = String(rawQuery || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!lower || lower.length < 4) return null;
  const maxDist = lower.length <= 5 ? 1 : 2;
  let best = null;
  for (const [nick, target] of Object.entries(POKER_ROOM_NICKNAMES)) {
    if (nick.length < 4) continue;
    if (Math.abs(nick.length - lower.length) > maxDist) continue;
    const d = levenshteinDistance(lower, nick);
    if (d > 0 && d <= maxDist && (!best || d < best.distance)) {
      best = { nickname: nick, resolved: target, distance: d };
    }
  }
  return best;
}

export function suggestDidYouMean(rawQuery, extraCandidates = [], limit = 3) {
  const lower = String(rawQuery || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!lower || lower.length < 3) return [];
  const maxDist = lower.length <= 5 ? 2 : 3;
  const seen = new Set();
  const scored = [];
  const addCandidate = (label, matchKey) => {
    const lbl = String(label || '').trim();
    const key = String(matchKey || lbl).trim().toLowerCase();
    if (!lbl || !key || seen.has(lbl.toLowerCase())) return;
    const d = levenshteinDistance(lower, key);
    if (d > 0 && d <= maxDist) {
      seen.add(lbl.toLowerCase());
      scored.push({ label: lbl, distance: d });
    }
  };
  for (const [nick, target] of Object.entries(POKER_ROOM_NICKNAMES)) {
    addCandidate(target, nick);
    addCandidate(target, target);
  }
  for (const cand of Array.isArray(extraCandidates) ? extraCandidates : []) {
    if (typeof cand === 'string') addCandidate(cand, cand);
    else if (cand && cand.label) addCandidate(cand.label, cand.key || cand.label);
  }
  scored.sort((a, b) => a.distance - b.distance || a.label.localeCompare(b.label));
  return scored.slice(0, limit).map((s) => s.label);
}

export function resolveNicknameQuery(rawQuery) {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return { original: '', resolved: '', matchedNickname: null, fuzzyMatched: false };
  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (POKER_ROOM_NICKNAMES[lower]) {
    return { original: trimmed, resolved: POKER_ROOM_NICKNAMES[lower], matchedNickname: lower, fuzzyMatched: false };
  }
  const fuzzy = resolveFuzzyRoomNickname(lower);
  if (fuzzy) {
    return { original: trimmed, resolved: fuzzy.resolved, matchedNickname: fuzzy.nickname, fuzzyMatched: true };
  }
  return { original: trimmed, resolved: trimmed, matchedNickname: null, fuzzyMatched: false };
}

export function parseSmartDiscoveryQuery(rawQuery) {
  const { original, resolved, matchedNickname } = resolveNicknameQuery(rawQuery);
  const lower = original.toLowerCase();

  let maxBuyin = null;
  const underMatch = lower.match(/(?:\b(?:under|below|max)|<=?)\s*\$?(\d{2,5})\b(?!\s*(?:gtd|guarantee(?:d)?)\b)/);
  if (underMatch) {
    const val = parseInt(underMatch[1], 10);
    if (val >= 10 && val <= 100000) maxBuyin = val;
  }

  let minGuaranteed = null;
  const gtdMatch = lower.match(/(?:^|\s)\$?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|m)?\s*\+?\s*(?:gtd|guarantee(?:d)?)\b/i)
    || lower.match(/\b(?:gtd|guarantee(?:d)?)\s*\$?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|m)?\+?\b/i);
  if (gtdMatch) {
    const mult = gtdMatch[2]?.toLowerCase() === 'm' ? 1_000_000 : gtdMatch[2]?.toLowerCase() === 'k' ? 1_000 : 1;
    minGuaranteed = Math.round(parseFloat(gtdMatch[1].replace(/,/g, '')) * mult);
  }

  let gameFamily = null;
  if (/\b(?:plo|pot[- ]?limit omaha|omaha)\b/i.test(lower)) gameFamily = 'PLO';
  else if (/\b(?:big\s*o|plo5|5[- ]?card)\b/i.test(lower)) gameFamily = 'BIG_O';
  else if (/\b(?:mixed|horse|stud|razz|o8|oe)\b/i.test(lower)) gameFamily = 'MIXED';
  else if (/\b(?:nlh|nlhe|no[- ]?limit|hold'?em)\b/i.test(lower)) gameFamily = 'NLH';

  const open24h = /\b(24\s*\/?\s*7|24\s*hours?|open\s*late|all\s*night)\b/i.test(lower);
  const openNow = /\b(open\s*now|running\s*now|tonight)\b/i.test(lower);
  const tournamentIntent = /\b(tournament|tournaments|tourney|tourneys|mtt|daily|gtd|guaranteed|deepstack|bounty|freeroll)\b/i.test(lower) || maxBuyin !== null || minGuaranteed !== null;

  let openAfterMinutes = null;
  const afterMatch = lower.match(/\b(?:open\s+)?after\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (afterMatch) {
    let h = parseInt(afterMatch[1], 10);
    const m = afterMatch[2] ? parseInt(afterMatch[2], 10) : 0;
    const mer = afterMatch[3].toLowerCase();
    if (mer === 'pm' && h !== 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) openAfterMinutes = h * 60 + m;
  }

  let sortBy = null;
  if (/\b(?:biggest|largest|highest|top)\s+(?:gtd|guarantee|guaranteed|prize\s*pool)\b/i.test(lower)) {
    sortBy = 'guaranteed_desc';
  } else if (/\b(?:cheapest|lowest)\s+(?:buy[-\s]?in|tournament|entry)\b/i.test(lower)) {
    sortBy = 'buyin_asc';
  } else if (/\bworth (?:the|a) (?:drive|trip)\b/i.test(lower)) {
    sortBy = 'worth_the_drive';
  }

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
    { re: /\b(?:las\s+vegas|vegas|the\s+strip|las\s+vegas\s+strip|downtown\s+vegas|fremont|strip)\b/i, corridor: 'Las Vegas', stateCode: 'NV' },
    { re: /\b(?:south\s+florida|miami|ft\.?\s*lauderdale|fort\s+lauderdale|hollywood\s+fl|pompano|hard\s+rock\s+hollywood)\b/i, corridor: 'South Florida', stateCode: 'FL' },
    { re: /\b(?:tampa|tampa\s+bay|st\.?\s*pete|sarasota)\b/i, corridor: 'Tampa Bay', stateCode: 'FL' },
    { re: /\b(?:austin|round\s+rock)\b/i, corridor: 'Austin', stateCode: 'TX' },
    { re: /\b(?:houston|katy|gulf\s+coast)\b/i, corridor: 'Houston', stateCode: 'TX' },
    { re: /\b(?:dallas|dfw|fort\s+worth|metroplex)\b/i, corridor: 'Dallas / DFW', stateCode: 'TX' },
    { re: /\b(?:los\s+angeles|la\s+poker|in\s+la\b|near\s+la\b|inland\s+empire|orange\s+county|so\s*cal)\b/i, corridor: 'Los Angeles', stateCode: 'CA' },
    { re: /\b(?:bay\s+area|san\s+jose|san\s+francisco|silicon\s+valley|south\s+bay|east\s+bay)\b/i, corridor: 'Bay Area', stateCode: 'CA' },
    { re: /\b(?:atlantic\s+city|boardwalk|in\s+ac\b)\b/i, corridor: 'Atlantic City', stateCode: 'NJ' },
    { re: /\b(?:phoenix|scottsdale|valley\s+of\s+the\s+sun)\b/i, corridor: 'Phoenix / Scottsdale', stateCode: 'AZ' },
    { re: /\b(?:boston|new\s+england|foxwoods|mohegan)\b/i, corridor: 'Boston', stateCode: 'MA' },
    { re: /\b(?:chicago|chicagoland)\b/i, corridor: 'Chicago', stateCode: 'IL' },
    { re: /\b(?:denver|black\s+hawk|front\s+range)\b/i, corridor: 'Black Hawk / Denver', stateCode: 'CO' },
    { re: /\b(?:dmv|dc\s+area|maryland\s+live|national\s+harbor)\b/i, corridor: 'DC / Maryland', stateCode: 'MD' },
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
    if (stMatch && Object.values(US_STATE_NAME_TO_CODE).includes(stMatch[1])) stateCode = stMatch[1];
  }
  if (!stateCode) {
    const fullStMatch = lower.match(/\b(?:in|near)\s+([a-z]+)(?:\s+([a-z]+))?\b/);
    if (fullStMatch) {
      const twoWord = fullStMatch[2] ? `${fullStMatch[1]} ${fullStMatch[2]}` : null;
      // Bare two-letter words such as “me” must never redirect nearby searches to Maine.
      const resolvedSt = (twoWord && normalizeUsStateCode(twoWord))
        || (fullStMatch[1].length > 2 && normalizeUsStateCode(fullStMatch[1]));
      if (resolvedSt) stateCode = resolvedSt;
    }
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
    openAfterMinutes,
    sortBy,
    tournamentIntent,
    dayIntent,
    corridor,
    stateCode,
  };
}
