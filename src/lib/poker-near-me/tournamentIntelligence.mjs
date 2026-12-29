import { describeLateRegWindow } from './tournamentValue.mjs';

/**
 * Poker Near Me — Tournament Decision Intelligence & Natural-Language Query Parser
 * Pure, deterministic helpers shared across Daily Tournaments, Events Calendar, and Compare.
 */

const STATE_NAME_TO_ABBR = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND',
  ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
  wyoming: 'WY', 'washington dc': 'DC', 'district of columbia': 'DC',
};

const STATE_TZ_ABBR = {
  AL: 'CT', AK: 'AKT', AZ: 'MT', AR: 'CT', CA: 'PT', CO: 'MT', CT: 'ET', DE: 'ET',
  FL: 'ET', GA: 'ET', HI: 'HT', ID: 'MT', IL: 'CT', IN: 'ET', IA: 'CT', KS: 'CT',
  KY: 'ET', LA: 'CT', ME: 'ET', MD: 'ET', MA: 'ET', MI: 'ET', MN: 'CT', MS: 'CT',
  MO: 'CT', MT: 'MT', NE: 'CT', NV: 'PT', NH: 'ET', NJ: 'ET', NM: 'MT', NY: 'ET',
  NC: 'ET', ND: 'CT', OH: 'ET', OK: 'CT', OR: 'PT', PA: 'ET', RI: 'ET', SC: 'ET',
  SD: 'CT', TN: 'CT', TX: 'CT', UT: 'MT', VT: 'ET', VA: 'ET', WA: 'PT', WV: 'ET',
  WI: 'CT', WY: 'MT', DC: 'ET',
};

const IANA_TO_SHORT_TZ = {
  'America/Los_Angeles': 'PT',
  'America/Denver': 'MT',
  'America/Phoenix': 'MT',
  'America/Chicago': 'CT',
  'America/New_York': 'ET',
  'America/Anchorage': 'AKT',
  'Pacific/Honolulu': 'HT',
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Resolve a compact room-local timezone abbreviation (PT/MT/CT/ET/AKT/HT).
 */
export function formatRoomTimezoneAbbr(state, timezone) {
  if (typeof timezone === 'string' && timezone.trim()) {
    const tz = timezone.trim();
    if (IANA_TO_SHORT_TZ[tz]) return IANA_TO_SHORT_TZ[tz];
    if (/^(PT|MT|CT|ET|AKT|HT|PST|PDT|MST|MDT|CST|CDT|EST|EDT)$/i.test(tz)) {
      return tz.toUpperCase();
    }
    try {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date());
      const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || '';
      if (/^(EST|EDT)$/i.test(tzName)) return 'ET';
      if (/^(CST|CDT)$/i.test(tzName)) return 'CT';
      if (/^(MST|MDT)$/i.test(tzName)) return 'MT';
      if (/^(PST|PDT)$/i.test(tzName)) return 'PT';
      if (/^(AKST|AKDT)$/i.test(tzName)) return 'AKT';
      if (/^(HST|HDT)$/i.test(tzName)) return 'HT';
      if (tzName && !/^GMT/i.test(tzName)) return tzName;
    } catch {
      // Invalid IANA string — fall back to state map
    }
  }
  const st = typeof state === 'string' ? state.trim().toUpperCase() : '';
  return STATE_TZ_ABBR[st] || '';
}

/**
 * Parse a natural-language poker search query like:
 *   "PLO under $200 tonight in Texas"
 *   "$300 bounty Saturday"
 *   "NLH under 150 Friday"
 * Returns structured filters only when clear intent tokens are present;
 * leaves ordinary venue names untouched in `remainingText`.
 */
export function parseNaturalTournamentQuery(raw, nowDate = new Date()) {
  const input = String(raw || '').trim();
  if (!input) {
    return { matched: false, gameType: null, maxBuyin: null, minBuyin: null, day: null, state: null, format: null, remainingText: '' };
  }

  let working = input;
  let gameType = null;
  let maxBuyin = null;
  let minBuyin = null;
  let day = null;
  let state = null;
  let format = null;

  // 1. Buy-in cap: "under $200", "under 150", "<= $300", "max $500", "<250"
  const underMatch = working.match(/(?:\b(?:under|below|max)\b|<=?)\s*\$?\s*(\d{2,5})\b/i);
  if (underMatch) {
    const num = Number(underMatch[1]);
    if (Number.isFinite(num) && num >= 10 && num <= 50000) {
      maxBuyin = num;
      working = working.replace(underMatch[0], ' ');
    }
  }

  // 2. Buy-in floor: "over $500", "min $300", ">= $500", "$500+" (never "$100+20" fee notation)
  const overMatch = working.match(/(?:\b(?:over|above|min)\b|>=?)\s*\$?\s*(\d{2,5})\b/i) || working.match(/\$(\d{2,5})\+(?!\d)/);
  if (overMatch) {
    const num = Number(overMatch[1]);
    if (Number.isFinite(num) && num >= 10 && num <= 50000) {
      minBuyin = num;
      working = working.replace(overMatch[0], ' ');
    }
  }

  // 3. Standalone "$300" when accompanied by another poker intent token
  let bareDollarMatch = working.match(/(?:^|\s)\$(\d{2,5})(?=\s|$)/);

  // 4. Game type
  const gamePatterns = [
    { re: /\b(?:plo8|omaha\s*8|omaha\s*hi[\s/-]?lo|o8)\b/i, value: 'Omaha Hi-Lo' },
    { re: /\b(?:plo|pot[\s-]?limit\s*omaha|omaha)\b/i, value: 'PLO' },
    { re: /\b(?:nlh|nlhe|no[\s-]?limit\s*hold['’]?em|hold['’]?em)\b/i, value: 'NLH' },
    { re: /\b(?:mixed|horse|8[\s-]?game|stud)\b/i, value: 'Mixed' },
  ];
  for (const gp of gamePatterns) {
    const m = working.match(gp.re);
    if (m) {
      gameType = gp.value;
      working = working.replace(m[0], ' ');
      break;
    }
  }

  // 5. Format / special structure
  const formatPatterns = [
    { re: /\b(?:mystery\s*bounty)\b/i, value: 'Mystery Bounty' },
    { re: /\b(?:bounty|pko|knockout)\b/i, value: 'Bounty' },
    { re: /\b(?:deepstack|deep\s*stack)\b/i, value: 'Deepstack' },
    { re: /\b(?:turbo|hyper)\b/i, value: 'Turbo' },
    { re: /\b(?:satellite|satty)\b/i, value: 'Satellite' },
    { re: /\b(?:senior|seniors)\b/i, value: 'Seniors' },
    { re: /\b(?:ladies)\b/i, value: 'Ladies' },
  ];
  for (const fp of formatPatterns) {
    const m = working.match(fp.re);
    if (m) {
      format = fp.value;
      working = working.replace(m[0], ' ');
      break;
    }
  }

  // 6. Day of week / tonight / today / tomorrow / weekend
  const safeNow = nowDate instanceof Date && Number.isFinite(nowDate.getTime()) ? nowDate : new Date();
  if (/\b(?:tonight|today)\b/i.test(working)) {
    day = DAY_NAMES[safeNow.getDay()];
    working = working.replace(/\b(?:tonight|today)\b/gi, ' ');
  } else if (/\btomorrow\b/i.test(working)) {
    day = DAY_NAMES[(safeNow.getDay() + 1) % 7];
    working = working.replace(/\btomorrow\b/gi, ' ');
  } else if (/\bweekend\b/i.test(working)) {
    day = 'weekend';
    working = working.replace(/\bweekend\b/gi, ' ');
  } else {
    for (const dName of DAY_NAMES) {
      const re = new RegExp(`\\b${dName}s?\\b`, 'i');
      if (re.test(working)) {
        day = dName;
        working = working.replace(re, ' ');
        break;
      }
    }
  }

  // 7. State name ("in Texas", "in Nevada", "in Florida", or trailing 2-letter "in TX")
  for (const m of working.matchAll(/\bin(?=\s+([a-z]+(?:\s+[a-z]+)?)\b)/gi)) {
    const cand = m[1].toLowerCase().trim();
    const firstWord = cand.split(/\s+/)[0];
    if (STATE_NAME_TO_ABBR[cand]) {
      state = STATE_NAME_TO_ABBR[cand];
      working = working.replace(new RegExp(`\\bin\\s+${cand.replace(/\s+/g, '\\s+')}\\b`, 'i'), ' ');
      break;
    } else if (STATE_NAME_TO_ABBR[firstWord]) {
      state = STATE_NAME_TO_ABBR[firstWord];
      working = working.replace(new RegExp(`\\bin\\s+${firstWord}\\b`, 'i'), ' ');
      break;
    } else if (cand.length === 2 && STATE_TZ_ABBR[cand.toUpperCase()]) {
      state = cand.toUpperCase();
      working = working.replace(new RegExp(`\\bin\\s+${cand}\\b`, 'i'), ' ');
      break;
    }
  }

  // Promote bare "$300" to maxBuyin if another poker intent token was matched
  if (!maxBuyin && !minBuyin && bareDollarMatch && (gameType || format || day || state)) {
    const num = Number(bareDollarMatch[1]);
    if (Number.isFinite(num) && num >= 10 && num <= 50000) {
      maxBuyin = num;
      working = working.replace(bareDollarMatch[0], ' ');
    }
  }

  const remainingText = working
    .replace(/\b(?:in|for|at|on|with|poker|tournament|tournaments|event|events|games?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const matched = Boolean(gameType || maxBuyin != null || minBuyin != null || day || state || format);
  return {
    matched,
    gameType,
    maxBuyin,
    minBuyin,
    day,
    state,
    format,
    remainingText: matched ? remainingText : input,
  };
}

/**
 * Compute a 0-100 Structure Playability Score + tier label from starting stack,
 * blind level duration, and format cues.
 */
export function computeStructureScore(t) {
  if (!t || typeof t !== 'object') return { score: 0, label: null };
  const rawStack = String(t.starting_stack ?? t.starting_chips ?? '').replace(/,/g, '').trim();
  const stackNum = /^\d+(?:\.\d+)?$/.test(rawStack) ? Number(rawStack) : 0;
  const levelMins = Number(t.level_duration_minutes || 0);
  const fmt = `${t.format || ''} ${t.tournament_name || ''} ${t.structure_speed || ''}`.toLowerCase();

  let hasSignal = false;
  let score = 50;

  if (Number.isFinite(levelMins) && levelMins > 0) {
    hasSignal = true;
    if (levelMins >= 40) score += 28;
    else if (levelMins >= 30) score += 20;
    else if (levelMins >= 20) score += 10;
    else if (levelMins >= 15) score += 0;
    else score -= 18;
  }

  if (Number.isFinite(stackNum) && stackNum > 0) {
    hasSignal = true;
    if (stackNum >= 30000) score += 20;
    else if (stackNum >= 20000) score += 14;
    else if (stackNum >= 15000) score += 8;
    else if (stackNum >= 10000) score += 2;
    else score -= 10;
  }

  if (/hyper/.test(fmt)) { hasSignal = true; score -= 22; }
  else if (/turbo/.test(fmt)) { hasSignal = true; score -= 12; }
  else if (/deep\s*stack|deepstack|monster\s*stack/.test(fmt)) { hasSignal = true; score += 10; }

  if (!hasSignal) return { score: 0, label: null };
  const clamped = Math.max(10, Math.min(100, Math.round(score)));
  const label = clamped >= 78 ? 'Deep' : clamped >= 56 ? 'Standard' : clamped >= 38 ? 'Turbo' : 'Hyper';
  return { score: clamped, label };
}

/** Compact status for a time lookup, using the same venue clock as the cards. */
export function computeLateRegStatus(t, nowDate = new Date(), timezone = null) {
  const win = describeLateRegWindow(t, timezone, nowDate, {allowUndated:true});
  if (win.status !== 'late_reg_open' && !(win.status === 'starting_soon' && win.minutesRemaining <= 120)) return null;
  return {state:win.status, minutesRemaining:win.minutesRemaining, label:win.label};
}

/**
 * Build a 1-click Bankroll Manager pre-filled session handoff URL for any tournament card.
 * Matches pages/hub/bankroll-manager.js query prefill contract.
 */
export function buildBankrollSessionHandoffUrl(t) {
  const params = new URLSearchParams();
  params.set('view', 'log-session');
  params.set('category', 'poker_mtt');
  if (t?.venue_id != null && /^\d+$/.test(String(t.venue_id)) && Number(t.venue_id) > 0) {
    params.set('venue_id', String(t.venue_id));
  }
  if (t?.venue_name) params.set('venue_name', String(t.venue_name).slice(0, 120));
  if (t?.tournament_name) params.set('description', String(t.tournament_name).slice(0, 160));
  const buyInNum = Number(t?.buy_in);
  if (Number.isFinite(buyInNum) && buyInNum > 0) params.set('buy_in', String(Math.round(buyInNum)));
  if (t?.game_type) params.set('game_type', String(t.game_type).slice(0, 40));
  return `/hub/bankroll-manager?${params.toString()}`;
}
