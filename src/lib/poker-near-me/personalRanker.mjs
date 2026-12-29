/**
 * Zero-Login "Top Picks For You Tonight" Personal Ranker & Portable PNM Setup Backup.
 * Persists lightweight player preferences in localStorage without requiring authentication.
 */

import {
  PNM_DISTANCE_UNIT_EVENT,
  PNM_DISTANCE_UNIT_STORAGE_KEY,
  normalizeDistanceUnit,
} from './constants.mjs';
import { HOME_MARKET_STORAGE_KEY } from './homeMarket.mjs';

export const PNM_PERSONAL_PREFS_KEY = 'sp_pnm_personal_prefs_v1';
export const PNM_PERSONAL_PREFS_EVENT = 'pnm-personal-prefs-changed';
export const PNM_HOME_MARKET_EVENT = 'pnm-home-market-changed';

export const DEFAULT_PERSONAL_PREFS = Object.freeze({
  preferredGame: 'ALL', // ALL | NLH | PLO | MIXED
  maxBuyin: 400,
  maxDistanceMi: 50,
});

export function parseMoneyNumber(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return NaN;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const cleaned = String(raw).replace(/[$,\s]/g, '').trim();
  if (!cleaned) return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

export function parseDistanceNumber(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return NaN;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : NaN;
  const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)/);
  if (!match) return NaN;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function normalizePersonalPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const game = String(src.preferredGame || 'ALL').toUpperCase();
  const preferredGame = ['ALL', 'NLH', 'PLO', 'MIXED'].includes(game) ? game : 'ALL';
  const maxBuyinNum = parseMoneyNumber(src.maxBuyin);
  const maxBuyin = Number.isFinite(maxBuyinNum) && maxBuyinNum >= 20 && maxBuyinNum <= 50000
    ? Math.round(maxBuyinNum)
    : DEFAULT_PERSONAL_PREFS.maxBuyin;
  const maxDistNum = parseDistanceNumber(src.maxDistanceMi);
  const maxDistanceMi = Number.isFinite(maxDistNum) && maxDistNum >= 5 && maxDistNum <= 500
    ? Math.round(maxDistNum)
    : DEFAULT_PERSONAL_PREFS.maxDistanceMi;
  return { preferredGame, maxBuyin, maxDistanceMi };
}

export function readPnmPersonalPrefs() {
  if (typeof window === 'undefined') return { ...DEFAULT_PERSONAL_PREFS };
  try {
    const raw = window.localStorage.getItem(PNM_PERSONAL_PREFS_KEY);
    return raw ? normalizePersonalPrefs(JSON.parse(raw)) : { ...DEFAULT_PERSONAL_PREFS };
  } catch {
    return { ...DEFAULT_PERSONAL_PREFS };
  }
}

export function writePnmPersonalPrefs(prefs) {
  const clean = normalizePersonalPrefs(prefs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PNM_PERSONAL_PREFS_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(PNM_PERSONAL_PREFS_EVENT, { detail: clean }));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  return clean;
}

// Only a named variant is evidence. Neither an unlabelled event nor a
// fixed-limit game can stand in for no-limit hold'em.
export function matchesPokerVariant(value, variant) {
  if (!variant || variant === 'ALL') return true;
  const text = String(value || '').toLowerCase();
  const mixed = /\b(mix(?:ed)?|h\.?o\.?r\.?s\.?e|stud|razz|o8|badugi|8.game|dealer.?s choice)\b/.test(text);
  if (variant === 'MIXED') return mixed;
  if (mixed) return false;
  const omaha = /\b(plo[4568]?|pot[ -]?limit omaha)\b/.test(text);
  if (variant === 'PLO') return omaha;
  return variant === 'NLH' && !omaha && /\b(nlhe?|no[ -]?limit hold.?em|hold.?em no[ -]?limit)\b/.test(text);
}

export function rankTopPicksTonight(tournaments = [], prefsInput = DEFAULT_PERSONAL_PREFS, limit = 5) {
  const prefs = normalizePersonalPrefs(prefsInput);
  const list = Array.isArray(tournaments) ? tournaments : [];
  const parsedLimit = Number(limit);
  const safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(50, Math.floor(parsedLimit)) : 5;
  const scored = [];

  for (const t of list) {
    if (!t || typeof t !== 'object') continue;
    let score = 50;
    const buyin = parseMoneyNumber(t.buy_in ?? t.buyin);
    const gtd = parseMoneyNumber(t.guaranteed ?? t.guarantee);
    const name = String(t.tournament_name || t.event_name || t.name || '').toLowerCase();
    const gameType = String(t.game_type || '').toLowerCase();
    const dist = parseDistanceNumber(t.distance_mi ?? t._distanceMi);

    if (!Number.isFinite(buyin) || buyin < 0 || buyin > prefs.maxBuyin) continue;
    if (Number.isFinite(dist) && dist > prefs.maxDistanceMi) continue;
    if (!matchesPokerVariant(name + ' ' + gameType,prefs.preferredGame)) continue;
    score += 25;

    if (Number.isFinite(gtd) && gtd > 0 && Number.isFinite(buyin) && buyin > 0) {
      const ratio = gtd / buyin;
      if (ratio >= 100) score += 20;
      else if (ratio >= 40) score += 10;
    }

    if (Number.isFinite(dist) && dist >= 0) {
      score += Math.max(0, 20 - Math.round(dist / 3));
    }

    scored.push({ tournament: t, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, safeLimit).map((s) => ({ ...s.tournament, _matchScore: s.score }));
}

const PORTABLE_KEYS = [
  PNM_PERSONAL_PREFS_KEY,
  PNM_DISTANCE_UNIT_STORAGE_KEY,
  HOME_MARKET_STORAGE_KEY,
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
      const rawVal = parsed.keys[key];
      if (typeof rawVal !== 'string') continue;

      if (key === PNM_PERSONAL_PREFS_KEY) {
        try {
          const cleanPrefs = normalizePersonalPrefs(JSON.parse(rawVal));
          storage.setItem(key, JSON.stringify(cleanPrefs));
          restored += 1;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(PNM_PERSONAL_PREFS_EVENT, { detail: cleanPrefs }));
          }
        } catch {
          // Skip malformed personal prefs JSON
        }
      } else if (key === PNM_DISTANCE_UNIT_STORAGE_KEY) {
        const cleanUnit = normalizeDistanceUnit(rawVal);
        storage.setItem(key, cleanUnit);
        restored += 1;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(PNM_DISTANCE_UNIT_EVENT, { detail: { unit: cleanUnit } }));
        }
      } else if (key === HOME_MARKET_STORAGE_KEY) {
        try {
          const hm = JSON.parse(rawVal);
          if (hm && typeof hm === 'object' && !Array.isArray(hm)) {
            storage.setItem(key, JSON.stringify(hm));
            restored += 1;
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent(PNM_HOME_MARKET_EVENT, { detail: hm }));
            }
          }
        } catch {
          // Skip malformed home market JSON
        }
      }
    }
    return { ok: restored > 0, restored };
  } catch {
    return { ok: false, restored: 0 };
  }
}
