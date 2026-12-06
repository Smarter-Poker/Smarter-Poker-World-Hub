/**
 * Zero-Login "Top Picks For You Tonight" Personal Ranker & Portable PNM Setup Backup.
 * Persists lightweight player preferences in localStorage without requiring authentication.
 */

export const PNM_PERSONAL_PREFS_KEY = 'sp_pnm_personal_prefs_v1';

export const DEFAULT_PERSONAL_PREFS = Object.freeze({
  preferredGame: 'ALL', // ALL | NLH | PLO | MIXED
  maxBuyin: 400,
  maxDistanceMi: 50,
});

export function normalizePersonalPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const game = String(src.preferredGame || 'ALL').toUpperCase();
  const preferredGame = ['ALL', 'NLH', 'PLO', 'MIXED'].includes(game) ? game : 'ALL';
  const maxBuyinNum = Number(src.maxBuyin);
  const maxBuyin = Number.isFinite(maxBuyinNum) && maxBuyinNum >= 20 && maxBuyinNum <= 50000
    ? Math.round(maxBuyinNum)
    : DEFAULT_PERSONAL_PREFS.maxBuyin;
  const maxDistNum = Number(src.maxDistanceMi);
  const maxDistanceMi = Number.isFinite(maxDistNum) && maxDistNum >= 5 && maxDistNum <= 500
    ? Math.round(maxDistNum)
    : DEFAULT_PERSONAL_PREFS.maxDistanceMi;
  return { preferredGame, maxBuyin, maxDistanceMi };
}

export function readPnmPersonalPrefs() {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PERSONAL_PREFS };
  try {
    const raw = window.localStorage.getItem(PNM_PERSONAL_PREFS_KEY);
    return raw ? normalizePersonalPrefs(JSON.parse(raw)) : { ...DEFAULT_PERSONAL_PREFS };
  } catch {
    return { ...DEFAULT_PERSONAL_PREFS };
  }
}

export function writePnmPersonalPrefs(prefs) {
  const clean = normalizePersonalPrefs(prefs);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(PNM_PERSONAL_PREFS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  return clean;
}

export function rankTopPicksTonight(tournaments = [], prefsInput = DEFAULT_PERSONAL_PREFS, limit = 5) {
  const prefs = normalizePersonalPrefs(prefsInput);
  const list = Array.isArray(tournaments) ? tournaments : [];
  const scored = [];

  for (const t of list) {
    if (!t || typeof t !== 'object') continue;
    let score = 50;
    const buyin = Number(t.buy_in ?? t.buyin ?? 0);
    const gtd = Number(t.guaranteed ?? t.guarantee ?? 0);
    const name = String(t.tournament_name || t.event_name || t.name || '').toLowerCase();
    const gameType = String(t.game_type || '').toLowerCase();
    const dist = Number(t.distance_mi ?? t._distanceMi ?? NaN);

    if (Number.isFinite(buyin) && buyin > 0) {
      if (buyin <= prefs.maxBuyin) score += 25;
      else if (buyin <= prefs.maxBuyin * 1.35) score += 5;
      else score -= 35;
    }

    if (prefs.preferredGame !== 'ALL') {
      const text = `${name} ${gameType}`;
      const isPlo = /\bplo\b|omaha/.test(text);
      const isMixed = /\bmixed\b|\bhorse\b|\bstud\b|\brazz\b|\bo8\b/.test(text);
      const isNlh = !isPlo && !isMixed;
      if (
        (prefs.preferredGame === 'PLO' && isPlo) ||
        (prefs.preferredGame === 'MIXED' && isMixed) ||
        (prefs.preferredGame === 'NLH' && isNlh)
      ) {
        score += 30;
      } else {
        score -= 25;
      }
    }

    if (Number.isFinite(gtd) && gtd > 0 && Number.isFinite(buyin) && buyin > 0) {
      const ratio = gtd / buyin;
      if (ratio >= 100) score += 20;
      else if (ratio >= 40) score += 10;
    }

    if (Number.isFinite(dist)) {
      if (dist <= prefs.maxDistanceMi) score += Math.max(0, 20 - Math.round(dist / 3));
      else score -= 30;
    }

    scored.push({ tournament: t, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit)).map((s) => ({ ...s.tournament, _matchScore: s.score }));
}

const PORTABLE_KEYS = [
  PNM_PERSONAL_PREFS_KEY,
  'sp_pnm_distance_unit_v1',
  'sp_pnm_home_market_v1',
];

export function exportPnmSetup(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  const payload = { version: 1, exportedAt: new Date().toISOString(), keys: {} };
  if (!storage) return JSON.stringify(payload, null, 2);
  for (const key of PORTABLE_KEYS) {
    try {
      const val = storage.getItem(key);
      if (val !== null) payload.keys[key] = val;
    } catch {
      // Ignore read errors
    }
  }
  return JSON.stringify(payload, null, 2);
}

export function importPnmSetup(jsonString, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage || typeof jsonString !== 'string') return { ok: false, restored: 0 };
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || parsed.version !== 1 || !parsed.keys || typeof parsed.keys !== 'object') {
      return { ok: false, restored: 0 };
    }
    let restored = 0;
    for (const key of PORTABLE_KEYS) {
      if (typeof parsed.keys[key] === 'string' && parsed.keys[key].length <= 4096) {
        storage.setItem(key, parsed.keys[key]);
        restored += 1;
      }
    }
    return { ok: true, restored };
  } catch {
    return { ok: false, restored: 0 };
  }
}
