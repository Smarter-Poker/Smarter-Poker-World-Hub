/**
 * Multilingual 5-Language Player Locale Hook (#19)
 *
 * Persists player's chosen locale ('en' | 'es' | 'vi' | 'zh' | 'ko') in
 * localStorage key `sp_commander_player_locale` with SSR-safe `'en'` initial
 * state so server and initial client hydration never mismatch.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  SUPPORTED_PLAYER_LOCALES,
  PLAYER_LOCALE_OPTIONS,
  normalizePlayerLocale,
  tPlayer,
} from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

export const PLAYER_LOCALE_STORAGE_KEY = 'sp_commander_player_locale';
export const PLAYER_LOCALE_CHANGE_EVENT = 'sp:commander-player-locale-change';

export function usePlayerLocale() {
  // Always start on 'en' for SSR and initial hydration parity
  const [locale, setLocaleState] = useState('en');

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(PLAYER_LOCALE_STORAGE_KEY);
        if (saved) {
          setLocaleState(normalizePlayerLocale(saved));
        }
      }
    } catch {
      /* storage access restricted */
    }

    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }

    const handleCustomChange = (event) => {
      const next = normalizePlayerLocale(event?.detail?.locale);
      setLocaleState(next);
    };

    const handleStorageChange = (event) => {
      if (event?.key === PLAYER_LOCALE_STORAGE_KEY) {
        setLocaleState(normalizePlayerLocale(event.newValue || 'en'));
      }
    };

    window.addEventListener(PLAYER_LOCALE_CHANGE_EVENT, handleCustomChange);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener(PLAYER_LOCALE_CHANGE_EVENT, handleCustomChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const setLocale = useCallback((rawLocale) => {
    const normalized = normalizePlayerLocale(rawLocale);
    setLocaleState(normalized);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PLAYER_LOCALE_STORAGE_KEY, normalized);
      }
    } catch {
      /* ignore quota / privacy errors */
    }
    try {
      if (
        typeof window !== 'undefined'
        && typeof window.dispatchEvent === 'function'
        && typeof CustomEvent === 'function'
      ) {
        window.dispatchEvent(
          new CustomEvent(PLAYER_LOCALE_CHANGE_EVENT, { detail: { locale: normalized } })
        );
      }
    } catch {
      /* ignore synthetic environments without CustomEvent */
    }
  }, []);

  const t = useCallback(
    (key, vars = null) => tPlayer(key, locale, vars),
    [locale]
  );

  return {
    locale,
    setLocale,
    t,
    options: PLAYER_LOCALE_OPTIONS,
    supportedLocales: SUPPORTED_PLAYER_LOCALES,
  };
}

export default usePlayerLocale;
