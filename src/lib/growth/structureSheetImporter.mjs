/**
 * Phase 19 Instant Tournament Structure / Flyer Importer &
 * Hyper-Local 25-Mile Active Player Demand Estimator
 *
 * Pure, deterministic, zero-dependency module safe for both SSR and client bundles.
 */

const MAX_RAW_TEXT_LENGTH = 25000;
const DEFAULT_FALLBACK_MINUTES = 20;
const DEFAULT_BREAK_MINUTES = 10;

const METRO_DEMAND_CATALOG = Object.freeze([
  { keys: ['las vegas', 'henderson', 'summerlin', 'paradise'], state: 'NV', label: 'Las Vegas, NV', basePlayers: 5800, searchMult: 3.1 },
  { keys: ['reno', 'sparks'], state: 'NV', label: 'Reno, NV', basePlayers: 1450, searchMult: 2.6 },
  { keys: ['austin', 'round rock', 'cedar park', 'pflugerville'], state: 'TX', label: 'Austin, TX', basePlayers: 2650, searchMult: 2.9 },
  { keys: ['houston', 'katy', 'sugar land', 'spring', 'the woodlands', 'cypress'], state: 'TX', label: 'Houston, TX', basePlayers: 3400, searchMult: 2.95 },
  { keys: ['dallas', 'fort worth', 'arlington', 'plano', 'frisco', 'irving'], state: 'TX', label: 'Dallas-Fort Worth, TX', basePlayers: 3250, searchMult: 2.9 },
  { keys: ['san antonio', 'new braunfels'], state: 'TX', label: 'San Antonio, TX', basePlayers: 1950, searchMult: 2.75 },
  { keys: ['corpus christi', 'lubbock', 'el paso', 'midland', 'odessa', 'waco', 'tyler'], state: 'TX', label: null, basePlayers: 1150, searchMult: 2.55 },
  { keys: ['los angeles', 'commerce', 'bell gardens', 'gardena', 'inglewood', 'hawaiian gardens'], state: 'CA', label: 'Los Angeles, CA', basePlayers: 4600, searchMult: 3.0 },
  { keys: ['san jose', 'san francisco', 'oakland', 'san bruno', 'colma', 'livermore', 'petaluma'], state: 'CA', label: 'Bay Area, CA', basePlayers: 2950, searchMult: 2.8 },
  { keys: ['san diego', 'chula vista', 'oceanside', 'jamul', 'el cajon'], state: 'CA', label: 'San Diego, CA', basePlayers: 2350, searchMult: 2.75 },
  { keys: ['sacramento', 'lincoln', 'rancho cordova', 'elk grove'], state: 'CA', label: 'Sacramento, CA', basePlayers: 1750, searchMult: 2.65 },
  { keys: ['miami', 'hollywood', 'fort lauderdale', 'hialeah', 'dania', 'pompano', 'coconut creek', 'west palm beach'], state: 'FL', label: 'South Florida, FL', basePlayers: 3900, searchMult: 3.0 },
  { keys: ['tampa', 'st petersburg', 'saint petersburg', 'clearwater', 'sarasota', 'bradenton'], state: 'FL', label: 'Tampa Bay, FL', basePlayers: 2600, searchMult: 2.85 },
  { keys: ['jacksonville', 'orange park', 'st augustine'], state: 'FL', label: 'Jacksonville, FL', basePlayers: 1850, searchMult: 2.7 },
  { keys: ['orlando', 'daytona', 'melbourne', 'sanford', 'ocala'], state: 'FL', label: 'Central Florida, FL', basePlayers: 2100, searchMult: 2.75 },
  { keys: ['atlantic city'], state: 'NJ', label: 'Atlantic City, NJ', basePlayers: 2500, searchMult: 2.9 },
  { keys: ['newark', 'jersey city', 'meadowlands', 'hoboken'], state: 'NJ', label: 'North Jersey, NJ', basePlayers: 2400, searchMult: 2.75 },
  { keys: ['philadelphia', 'bensalem', 'chester', 'king of prussia'], state: 'PA', label: 'Philadelphia Metro, PA', basePlayers: 2850, searchMult: 2.85 },
  { keys: ['pittsburgh', 'washington'], state: 'PA', label: 'Pittsburgh, PA', basePlayers: 1650, searchMult: 2.6 },
  { keys: ['chicago', 'des plaines', 'elgin', 'aurora', 'joliet', 'rockford'], state: 'IL', label: 'Chicagoland, IL', basePlayers: 2900, searchMult: 2.8 },
  { keys: ['detroit', 'ann arbor', 'livonia', 'utica', 'grand rapids'], state: 'MI', label: 'Metro Detroit, MI', basePlayers: 2300, searchMult: 2.7 },
  { keys: ['columbus', 'cleveland', 'cincinnati', 'toledo', 'dayton'], state: 'OH', label: null, basePlayers: 1900, searchMult: 2.65 },
  { keys: ['phoenix', 'scottsdale', 'tempe', 'mesa', 'chandler', 'glendale'], state: 'AZ', label: 'Phoenix Metro, AZ', basePlayers: 2450, searchMult: 2.8 },
  { keys: ['tucson'], state: 'AZ', label: 'Tucson, AZ', basePlayers: 1250, searchMult: 2.55 },
  { keys: ['denver', 'black hawk', 'aurora', 'boulder', 'colorado springs'], state: 'CO', label: 'Denver-Black Hawk, CO', basePlayers: 1950, searchMult: 2.7 },
  { keys: ['seattle', 'tacoma', 'tukwila', 'auburn', 'everett', 'bellevue'], state: 'WA', label: 'Seattle-Tacoma, WA', basePlayers: 2050, searchMult: 2.7 },
  { keys: ['portland', 'hillsboro', 'beaverton'], state: 'OR', label: 'Portland, OR', basePlayers: 1600, searchMult: 2.65 },
  { keys: ['boston', 'everett', 'springfield', 'worcester'], state: 'MA', label: 'Greater Boston, MA', basePlayers: 2200, searchMult: 2.75 },
  { keys: ['nashua', 'manchester', 'salem', 'hampton', 'concord'], state: 'NH', label: 'Southern New Hampshire, NH', basePlayers: 1650, searchMult: 2.7 },
  { keys: ['baltimore', 'hanover', 'national harbor', 'oxon hill', 'silver spring'], state: 'MD', label: 'Baltimore-DC Corridor, MD', basePlayers: 2700, searchMult: 2.85 },
  { keys: ['washington'], state: 'DC', label: 'Washington, DC', basePlayers: 2550, searchMult: 2.8 },
  { keys: ['tulsa', 'oklahoma city', 'thackerville', 'durant', 'norman'], state: 'OK', label: null, basePlayers: 1850, searchMult: 2.7 },
  { keys: ['new orleans', 'baton rouge', 'lake charles', 'shreveport'], state: 'LA', label: null, basePlayers: 1650, searchMult: 2.65 },
  { keys: ['biloxi', 'tunica'], state: 'MS', label: null, basePlayers: 1550, searchMult: 2.75 },
  { keys: ['charlotte', 'cherokee', 'raleigh', 'durham'], state: 'NC', label: null, basePlayers: 1600, searchMult: 2.6 },
  { keys: ['atlanta', 'marietta', 'alpharetta'], state: 'GA', label: 'Atlanta, GA', basePlayers: 2100, searchMult: 2.7 },
  { keys: ['new york', 'brooklyn', 'queens', 'manhattan', 'verona', 'schenectady', 'monticello'], state: 'NY', label: null, basePlayers: 2750, searchMult: 2.85 },
  { keys: ['uncasville', 'mashantucket', 'hartford', 'stamford'], state: 'CT', label: 'Connecticut Corridor, CT', basePlayers: 2150, searchMult: 2.8 },
  { keys: ['minneapolis', 'st paul', 'shakopee', 'hinckley'], state: 'MN', label: 'Twin Cities, MN', basePlayers: 1900, searchMult: 2.7 },
  { keys: ['st louis', 'saint louis', 'kansas city', 'maryland heights'], state: 'MO', label: null, basePlayers: 1750, searchMult: 2.65 },
  { keys: ['indianapolis', 'elizabeth', 'hammond', 'shelbyville'], state: 'IN', label: null, basePlayers: 1650, searchMult: 2.6 },
  { keys: ['louisville', 'lexington', 'florence'], state: 'KY', label: null, basePlayers: 1450, searchMult: 2.6 },
  { keys: ['council bluffs', 'des moines', 'riverside'], state: 'IA', label: null, basePlayers: 1200, searchMult: 2.5 },
]);

const STATE_BASELINE_PLAYERS = Object.freeze({
  NV: 2600,
  TX: 2200,
  CA: 2400,
  FL: 2300,
  PA: 1900,
  NJ: 2050,
  NY: 2100,
  IL: 1850,
  MI: 1750,
  OH: 1650,
  MD: 1950,
  MA: 1800,
  AZ: 1750,
  WA: 1650,
  CO: 1600,
  OK: 1550,
  OR: 1450,
  LA: 1450,
  CT: 1700,
  NH: 1450,
  MN: 1500,
  MO: 1450,
  IN: 1400,
  NC: 1400,
  GA: 1500,
  VA: 1500,
  KY: 1300,
  MS: 1350,
  WI: 1300,
  IA: 1100,
  DC: 2200,
});

function toTitleCaseWords(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function parseNumericWithMultiplier(token) {
  if (typeof token !== 'string' && typeof token !== 'number') return null;
  const cleaned = String(token)
    .trim()
    .replace(/^\$/, '')
    .replace(/,/g, '');
  const m = /^(\d+(?:\.\d+)?)\s*([kKmM])?$/.exec(cleaned);
  if (!m) return null;
  const base = Number(m[1]);
  if (!Number.isFinite(base) || base < 0) return null;
  const suffix = (m[2] || '').toLowerCase();
  const mult = suffix === 'm' ? 1_000_000 : suffix === 'k' ? 1_000 : 1;
  return Math.round(base * mult);
}

function parseBuyInDollars(text) {
  const patterns = [
    /\$\s*(\d[\d,]*(?:\.\d+)?)\s*(?:\+\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*)?(?:buy[-\s]?in|entry(?:\s+fee)?)\b/i,
    /\b(?:buy[-\s]?in|entry\s+fee|suggested\s+entry)\s*[:=-]?\s*\$\s*(\d[\d,]*(?:\.\d+)?)(?:\s*\+\s*\$?\s*(\d[\d,]*(?:\.\d+)?))?/i,
    /\b(?:buy[-\s]?in)\s*[:=-]\s*(\d[\d,]*(?:\.\d+)?)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const main = parseNumericWithMultiplier(m[1]);
      const fee = m[2] ? parseNumericWithMultiplier(m[2]) : 0;
      if (Number.isFinite(main) && main > 0 && main <= 250000) {
        return main + (Number.isFinite(fee) && fee > 0 ? fee : 0);
      }
    }
  }
  return null;
}

function parseGuaranteeDollars(text) {
  const patterns = [
    /\$\s*(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)\s*(?:guaranteed|gtd|guarantee)\b/i,
    /\b(?:guaranteed|guarantee|gtd)(?:\s+prize\s+pool)?\s*[:=-]?\s*\$\s*(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const val = parseNumericWithMultiplier(m[1]);
      if (Number.isFinite(val) && val >= 100 && val <= 100_000_000) {
        return val;
      }
    }
  }
  return null;
}

function parseStartingChips(text) {
  const patterns = [
    /(\d[\d,]*(?:\.\d+)?\s*[kK]?)\s*(?:starting\s+(?:chips|stack)|chip\s+stack)\b/i,
    /\b(?:starting\s+(?:chips|stack)|initial\s+stack)\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?\s*[kK]?)\b/i,
    /\bstack\s*[:=-]\s*(\d[\d,]*(?:\.\d+)?\s*[kK]?)\s*(?:chips)?\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const val = parseNumericWithMultiplier(m[1]);
      if (Number.isFinite(val) && val >= 500 && val <= 50_000_000) {
        return val;
      }
    }
  }
  return null;
}

function parsePayoutPercentages(text) {
  const ordinalMatches = [
    ...text.matchAll(
      /\b(\d{1,2})(?:st|nd|rd|th)(?:\s+place)?\s*[:=-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi
    ),
  ];
  if (ordinalMatches.length > 0) {
    const byPlace = new Map();
    for (const m of ordinalMatches) {
      const place = Number(m[1]);
      const pct = Number(m[2]);
      if (place >= 1 && place <= 27 && Number.isFinite(pct) && pct > 0 && pct <= 100) {
        if (!byPlace.has(place)) byPlace.set(place, Number(pct.toFixed(2)));
      }
    }
    const ordered = [...byPlace.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, pct]) => pct);
    if (ordered.length > 0) return ordered;
  }

  const slashPayoutLine = /\bpayout(?:s|\s+split)?\s*[:=-]?\s*(\d{1,3}(?:\.\d+)?(?:\s*[/,|-]\s*\d{1,3}(?:\.\d+)?)+)\s*%/i.exec(
    text
  );
  if (slashPayoutLine) {
    const nums = slashPayoutLine[1]
      .split(/[/,|-]/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 100);
    if (nums.length > 0) return nums;
  }

  return [];
}

function parseGlobalDurationHint(text) {
  const patterns = [
    /\b(\d{1,3})\s*(?:[-\s]?(?:minute|min)|m)\s+(?:blind\s+)?levels\b/i,
    /\blevel\s+(?:duration|length|time)\s*[:=-]?\s*(\d{1,3})\s*(?:minutes?|mins?|m)?\b/i,
    /\blevels\s*[:=-]\s*(\d{1,3})\s*(?:minutes?|mins?|m)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const mins = Number(m[1]);
      if (Number.isFinite(mins) && mins >= 3 && mins <= 180) {
        return Math.round(mins);
      }
    }
  }
  return null;
}

function extractLineDurationMinutes(remainderText) {
  if (!remainderText) return null;
  const m = /(?:^|[\s\-|,(])(\d{1,3})\s*(?:minutes?|mins?|m)\b(?!\s*\/)/i.exec(remainderText);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val < 1 || val > 180) return null;
  return Math.round(val);
}

function tryParseBreakLine(line, fallbackBreakMinutes = DEFAULT_BREAK_MINUTES) {
  if (!/\bbreak\b/i.test(line)) return null;
  // Ignore lines that also define a standard SB/BB slash blind pair
  if (/\d\s*\/\s*\d/.test(line)) return null;
  if (/\b(?:no\s+breaks?|break\s+even|tie[-\s]?break)\b/i.test(line)) return null;

  let mins = extractLineDurationMinutes(line);
  if (!mins) {
    const csvTokens = line
      .split(/[,\t|]/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (let i = csvTokens.length - 1; i >= 0; i -= 1) {
      if (/^\d{1,3}$/.test(csvTokens[i])) {
        const candidate = Number(csvTokens[i]);
        if (candidate >= 3 && candidate <= 120) {
          mins = candidate;
          break;
        }
      }
    }
  }
  return {
    level: null,
    smallBlind: 0,
    bigBlind: 0,
    bigBlindAnte: 0,
    durationMinutes: mins || fallbackBreakMinutes,
    isBreak: true,
  };
}

function tryParseSlashBlindLine(line) {
  if (/https?:\/\//i.test(line)) return null;
  // Avoid matching percentage payout splits like 50/30/20% or calendar dates like 12/31/2026
  if (/\d+\s*\/\s*\d+\s*\/\s*\d{4}\b/.test(line)) return null;
  if (/\d+\s*\/\s*\d+\s*%/.test(line)) return null;

  const blindMatch = /(\d[\d,]*(?:\.\d+)?[kKmM]?)\s*\/\s*(\d[\d,]*(?:\.\d+)?[kKmM]?)(?:\s*\/\s*(\d[\d,]*(?:\.\d+)?[kKmM]?))?/.exec(
    line
  );
  if (!blindMatch) return null;

  const sb = parseNumericWithMultiplier(blindMatch[1]);
  const bb = parseNumericWithMultiplier(blindMatch[2]);
  if (!Number.isFinite(sb) || !Number.isFinite(bb) || sb <= 0 || bb < sb) {
    return null;
  }

  const prefix = line.slice(0, blindMatch.index);
  let suffix = line.slice(blindMatch.index + blindMatch[0].length);

  // Extract explicit level number if present before blinds
  let explicitLevel = null;
  const lvlMatch = /(?:^|\b)(?:level|lvl|round|rd|#)\s*(\d{1,3})\b/i.exec(prefix) || /^\s*(\d{1,3})\s*[:.)\-|]\s*$/.exec(prefix);
  if (lvlMatch) {
    const n = Number(lvlMatch[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 200) explicitLevel = n;
  }

  // Extract ante: third slash value, parenthesized value, or labeled BBA/Ante
  let ante = 0;
  if (blindMatch[3]) {
    const thirdVal = parseNumericWithMultiplier(blindMatch[3]);
    if (Number.isFinite(thirdVal) && thirdVal >= 0) {
      ante = thirdVal;
    }
  } else {
    const parenAnte = /^\s*\(\s*(?:bba|bb\s*ante|ante)?\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?[kKmM]?)\s*(?:bba|bb\s*ante|ante)?\s*\)/i.exec(
      suffix
    );
    if (parenAnte) {
      const parsedAnte = parseNumericWithMultiplier(parenAnte[1]);
      if (Number.isFinite(parsedAnte) && parsedAnte >= 0) {
        ante = parsedAnte;
        suffix = suffix.slice(parenAnte[0].length);
      }
    } else {
      const labeledAnte =
        /\b(?:bba|bb\s*ante|big\s*blind\s*ante|ante)\s*[:=-]?\s*(\d[\d,]*(?:\.\d+)?[kKmM]?)\b/i.exec(suffix) ||
        /(?:^|[\s,+|(-])(\d[\d,]*(?:\.\d+)?[kKmM]?)\s*(?:bba|bb\s*ante|ante)\b/i.exec(suffix);
      if (labeledAnte) {
        const parsedAnte = parseNumericWithMultiplier(labeledAnte[1]);
        if (Number.isFinite(parsedAnte) && parsedAnte >= 0) {
          ante = parsedAnte;
          suffix = suffix.replace(labeledAnte[0], ' ');
        }
      }
    }
  }

  const durationMinutes =
    extractLineDurationMinutes(suffix) || extractLineDurationMinutes(prefix) || null;

  return {
    level: explicitLevel,
    smallBlind: sb,
    bigBlind: bb,
    bigBlindAnte: ante,
    durationMinutes,
    isBreak: false,
  };
}

function tryParseCsvBlindLine(line) {
  if (!/[,\t|]/.test(line) || /\//.test(line)) return null;
  if (/\b(?:level|lvl|small|big|blind|buy|guaranteed|payout|1st|2nd|3rd)\b/i.test(line) && !/^\s*(?:level|lvl)\s*\d+/i.test(line)) {
    return null;
  }

  const rawCols = line
    .split(/[,\t|]/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  if (rawCols.length < 2 || rawCols.length > 6) return null;

  const firstLvlMatch = /^(?:level|lvl|#)?\s*(\d{1,3})$/i.exec(rawCols[0]);
  const stripMin = (tok) => {
    const dm = /^(\d{1,3})\s*(?:minutes?|mins?|m)?$/i.exec(tok);
    return dm ? Number(dm[1]) : null;
  };

  if (rawCols.length >= 5 && firstLvlMatch) {
    const lvl = Number(firstLvlMatch[1]);
    const sb = parseNumericWithMultiplier(rawCols[1]);
    const bb = parseNumericWithMultiplier(rawCols[2]);
    const ante = rawCols[3] === '-' ? 0 : parseNumericWithMultiplier(rawCols[3]);
    const dur = stripMin(rawCols[4]);
    if (lvl >= 1 && sb > 0 && bb >= sb && Number.isFinite(ante) && dur >= 1 && dur <= 180) {
      return {
        level: lvl,
        smallBlind: sb,
        bigBlind: bb,
        bigBlindAnte: ante,
        durationMinutes: dur,
        isBreak: false,
      };
    }
  }

  if (rawCols.length === 4) {
    const c0 = parseNumericWithMultiplier(rawCols[0].replace(/^(?:level|lvl|#)\s*/i, ''));
    const c1 = parseNumericWithMultiplier(rawCols[1]);
    const c2 = parseNumericWithMultiplier(rawCols[2]);
    const c3Dur = stripMin(rawCols[3]);
    const c3Num = parseNumericWithMultiplier(rawCols[3]);

    // Case A: [level, sb, bb, duration]
    if (firstLvlMatch && c0 >= 1 && c0 <= 100 && c1 > 0 && c2 >= c1 && c1 > c0 && c3Dur >= 1 && c3Dur <= 180) {
      return {
        level: c0,
        smallBlind: c1,
        bigBlind: c2,
        bigBlindAnte: 0,
        durationMinutes: c3Dur,
        isBreak: false,
      };
    }
    // Case B: [sb, bb, ante, duration]
    if (c0 > 0 && c1 >= c0 && Number.isFinite(c2) && c3Dur >= 1 && c3Dur <= 180) {
      return {
        level: null,
        smallBlind: c0,
        bigBlind: c1,
        bigBlindAnte: c2,
        durationMinutes: c3Dur,
        isBreak: false,
      };
    }
    // Case C: [level, sb, bb, ante]
    if (firstLvlMatch && c0 >= 1 && c1 > 0 && c2 >= c1 && Number.isFinite(c3Num)) {
      return {
        level: c0,
        smallBlind: c1,
        bigBlind: c2,
        bigBlindAnte: c3Num,
        durationMinutes: null,
        isBreak: false,
      };
    }
  }

  if (rawCols.length === 3) {
    const c0 = parseNumericWithMultiplier(rawCols[0].replace(/^(?:level|lvl|#)\s*/i, ''));
    const c1 = parseNumericWithMultiplier(rawCols[1]);
    const c2Dur = stripMin(rawCols[2]);
    const c2Num = parseNumericWithMultiplier(rawCols[2]);

    // [sb, bb, duration]
    if (c0 >= 5 && c1 >= c0 && c2Dur >= 1 && c2Dur <= 180 && c2Dur < c1) {
      return {
        level: null,
        smallBlind: c0,
        bigBlind: c1,
        bigBlindAnte: 0,
        durationMinutes: c2Dur,
        isBreak: false,
      };
    }
    // [level, sb, bb]
    if (firstLvlMatch && c0 >= 1 && c0 <= 100 && c1 >= 5 && c2Num >= c1) {
      return {
        level: c0,
        smallBlind: c1,
        bigBlind: c2Num,
        bigBlindAnte: 0,
        durationMinutes: null,
        isBreak: false,
      };
    }
  }

  if (rawCols.length === 2) {
    const sb = parseNumericWithMultiplier(rawCols[0]);
    const bb = parseNumericWithMultiplier(rawCols[1]);
    if (sb >= 5 && bb >= sb) {
      return {
        level: null,
        smallBlind: sb,
        bigBlind: bb,
        bigBlindAnte: 0,
        durationMinutes: null,
        isBreak: false,
      };
    }
  }

  return null;
}

function tryParsePartialSingleBlindLine(line) {
  // Partial line fallback: e.g. "Level 1: 100" or "Lvl 2 - BB 400 (15m)"
  const m = /^\s*(?:level|lvl|round)\s*(\d{1,3})\s*[:.\-|]\s*(?:(sb|bb)\s*)?(\d[\d,]*(?:\.\d+)?[kK]?)\b(.*)$/i.exec(
    line
  );
  if (!m) return null;
  const lvl = Number(m[1]);
  const kind = (m[2] || 'sb').toLowerCase();
  const amount = parseNumericWithMultiplier(m[3]);
  if (!Number.isFinite(lvl) || lvl < 1 || !Number.isFinite(amount) || amount < 5) {
    return null;
  }
  const sb = kind === 'bb' ? Math.max(1, Math.round(amount / 2)) : amount;
  const bb = kind === 'bb' ? amount : amount * 2;
  const dur = extractLineDurationMinutes(m[4] || '');
  return {
    level: lvl,
    smallBlind: sb,
    bigBlind: bb,
    bigBlindAnte: 0,
    durationMinutes: dur,
    isBreak: false,
  };
}

/**
 * Deterministically parses pasted tournament flyers, blind sheets, CSV rows,
 * or PokerAtlas / Tournament Director schedule text into structured levels and metadata.
 */
export function parseTournamentStructureText(rawText) {
  const safeText =
    typeof rawText === 'string'
      ? rawText.replace(/\u0000/g, '').slice(0, MAX_RAW_TEXT_LENGTH)
      : '';
  const trimmed = safeText.trim();

  if (!trimmed) {
    return {
      levels: [],
      defaultLevelMinutes: DEFAULT_FALLBACK_MINUTES,
      buyInDollars: null,
      guaranteeDollars: null,
      startingChips: null,
      payoutPercentages: [],
      parsedLevelCount: 0,
      summaryLabel: 'Paste A Tournament Flyer Or Blind Sheet To Auto-Configure Levels',
    };
  }

  const buyInDollars = parseBuyInDollars(trimmed);
  const guaranteeDollars = parseGuaranteeDollars(trimmed);
  const startingChips = parseStartingChips(trimmed);
  const payoutPercentages = parsePayoutPercentages(trimmed);
  const globalDurationHint = parseGlobalDurationHint(trimmed);

  const lines = trimmed
    .split(/\r?\n|;\s+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rawRows = [];
  for (const line of lines) {
    const brk = tryParseBreakLine(line, DEFAULT_BREAK_MINUTES);
    if (brk) {
      rawRows.push(brk);
      continue;
    }
    const slashBlind = tryParseSlashBlindLine(line);
    if (slashBlind) {
      rawRows.push(slashBlind);
      continue;
    }
    const csvBlind = tryParseCsvBlindLine(line);
    if (csvBlind) {
      rawRows.push(csvBlind);
      continue;
    }
    const partialBlind = tryParsePartialSingleBlindLine(line);
    if (partialBlind) {
      rawRows.push(partialBlind);
    }
  }

  const observedDurations = rawRows
    .filter((r) => !r.isBreak && Number.isFinite(r.durationMinutes) && r.durationMinutes > 0)
    .map((r) => r.durationMinutes);

  let defaultLevelMinutes = globalDurationHint || DEFAULT_FALLBACK_MINUTES;
  if (observedDurations.length > 0) {
    const freq = new Map();
    for (const d of observedDurations) {
      freq.set(d, (freq.get(d) || 0) + 1);
    }
    let bestDur = observedDurations[0];
    let bestCnt = 0;
    for (const [dur, cnt] of freq.entries()) {
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestDur = dur;
      }
    }
    defaultLevelMinutes = bestDur;
  }

  let runningLevel = 0;
  const levels = rawRows.map((row) => {
    if (row.isBreak) {
      return {
        level: null,
        smallBlind: 0,
        bigBlind: 0,
        bigBlindAnte: 0,
        durationMinutes: Math.max(1, Math.min(180, Number(row.durationMinutes) || DEFAULT_BREAK_MINUTES)),
        isBreak: true,
      };
    }
    runningLevel += 1;
    const assignedLevel =
      Number.isInteger(row.level) && row.level >= runningLevel ? row.level : runningLevel;
    runningLevel = assignedLevel;
    const sb = Math.max(1, Math.round(Number(row.smallBlind) || 25));
    const bb = Math.max(sb, Math.round(Number(row.bigBlind) || sb * 2));
    const bba = Math.max(0, Math.round(Number(row.bigBlindAnte) || 0));
    const dur = Math.max(
      1,
      Math.min(180, Math.round(Number(row.durationMinutes) || defaultLevelMinutes))
    );
    return {
      level: assignedLevel,
      smallBlind: sb,
      bigBlind: bb,
      bigBlindAnte: bba,
      durationMinutes: dur,
      isBreak: false,
    };
  });

  const parsedLevelCount = levels.filter((l) => !l.isBreak).length;
  const breakCount = levels.filter((l) => l.isBreak).length;

  const summaryParts = [];
  if (parsedLevelCount > 0) {
    summaryParts.push(
      `${parsedLevelCount} Blind Level${parsedLevelCount === 1 ? '' : 's'} (${defaultLevelMinutes}m)`
    );
  }
  if (breakCount > 0) {
    summaryParts.push(`${breakCount} Break${breakCount === 1 ? '' : 's'}`);
  }
  if (buyInDollars) {
    summaryParts.push(`$${buyInDollars.toLocaleString()} Buy-In`);
  }
  if (guaranteeDollars) {
    summaryParts.push(`$${guaranteeDollars.toLocaleString()} GTD`);
  }
  if (startingChips) {
    summaryParts.push(`${startingChips.toLocaleString()} Chips`);
  }
  if (payoutPercentages.length > 0) {
    summaryParts.push(`Payouts ${payoutPercentages.join('/')}%`);
  }

  const summaryLabel =
    summaryParts.length > 0
      ? summaryParts.join(' - ')
      : 'No Structured Blind Rows Detected Yet - Paste SB/BB Lines Like 100/200 (200) 20m';

  return {
    levels,
    defaultLevelMinutes,
    buyInDollars,
    guaranteeDollars,
    startingChips,
    payoutPercentages,
    parsedLevelCount,
    summaryLabel,
  };
}

/**
 * Converts parsed flyer levels into playable `/tv/<CODE>` clock blind levels
 * (`{ level, smallBlind, bigBlind, ante, bigBlindAnte, minutes, durationMinutes }`),
 * attaching any scheduled break after the preceding blind level.
 */
export function convertImportedLevelsToClockBlinds(parsed) {
  const rows = Array.isArray(parsed?.levels) ? parsed.levels : [];
  const fallbackMins = Number(parsed?.defaultLevelMinutes) > 0 ? Number(parsed.defaultLevelMinutes) : DEFAULT_FALLBACK_MINUTES;
  const out = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (row.isBreak) {
      if (out.length > 0) {
        out[out.length - 1] = {
          ...out[out.length - 1],
          breakAfterMinutes: Number(row.durationMinutes) || DEFAULT_BREAK_MINUTES,
        };
      }
      continue;
    }
    const idx = out.length + 1;
    const sb = Math.max(1, Math.round(Number(row.smallBlind) || 25));
    const bb = Math.max(sb, Math.round(Number(row.bigBlind) || sb * 2));
    const ante = Math.max(0, Math.round(Number(row.bigBlindAnte ?? row.ante) || 0));
    const mins = Math.max(1, Math.min(180, Math.round(Number(row.durationMinutes ?? row.minutes) || fallbackMins)));
    out.push({
      level: Number.isInteger(row.level) && row.level >= 1 ? row.level : idx,
      smallBlind: sb,
      bigBlind: bb,
      ante,
      bigBlindAnte: ante,
      minutes: mins,
      durationMinutes: mins,
    });
  }

  return out;
}

/**
 * Deterministic, privacy-safe 25-mile local player demand estimator across US poker metros and states.
 * Framed transparently as Estimated Local Poker Reach Within 25 Miles (zero fabricated absolute claims).
 */
export function estimateMetroActivePlayerDemand({ city = '', state = '', tableCount = 8 } = {}) {
  const cleanCity = String(city || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const rawState = String(state || '')
    .trim()
    .toUpperCase()
    .slice(0, 2);
  const cleanState = /^[A-Z]{2}$/.test(rawState) ? rawState : '';
  const safeTables = Number.isFinite(Number(tableCount)) && Number(tableCount) > 0
    ? Math.max(1, Math.min(150, Math.round(Number(tableCount))))
    : 8;

  const normCityKey = cleanCity
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let matchedMetro = null;
  if (normCityKey) {
    matchedMetro =
      METRO_DEMAND_CATALOG.find(
        (m) =>
          (!cleanState || m.state === cleanState) &&
          m.keys.some((k) => normCityKey === k || normCityKey.includes(k))
      ) ||
      METRO_DEMAND_CATALOG.find((m) =>
        m.keys.some((k) => normCityKey === k || normCityKey.includes(k))
      ) ||
      null;
  }

  const resolvedState = cleanState || matchedMetro?.state || '';
  const basePlayers = matchedMetro
    ? matchedMetro.basePlayers
    : resolvedState && STATE_BASELINE_PLAYERS[resolvedState]
      ? STATE_BASELINE_PLAYERS[resolvedState]
      : 1250;
  const searchMultiplier = matchedMetro ? matchedMetro.searchMult : 2.65;

  // Bounded room-size gravity adjustment (larger card rooms draw wider 25-mile commuter traffic)
  const tableScale = 0.86 + Math.min(0.64, Math.sqrt(safeTables) * 0.08);
  const rawActivePlayers = Math.round((basePlayers * tableScale) / 25) * 25;
  const activePlayers25Mi = Math.max(350, rawActivePlayers);
  const monthlyRoomSearches25Mi = Math.max(
    900,
    Math.round((activePlayers25Mi * searchMultiplier) / 50) * 50
  );

  const prettyCity = cleanCity ? toTitleCaseWords(cleanCity) : '';
  const cityLabel =
    matchedMetro?.label && !prettyCity
      ? matchedMetro.label
      : prettyCity && resolvedState
        ? `${prettyCity}, ${resolvedState}`
        : prettyCity
          ? prettyCity
          : resolvedState
            ? `${resolvedState} Metro Area`
            : 'Your 25-Mile Metro Area';

  const demandHeadline = `Estimated Local Poker Reach Within 25 Miles Of ${cityLabel}: ${activePlayers25Mi.toLocaleString()} Active Players & ${monthlyRoomSearches25Mi.toLocaleString()} Monthly Room Searches`;

  return {
    activePlayers25Mi,
    monthlyRoomSearches25Mi,
    cityLabel,
    demandHeadline,
  };
}
