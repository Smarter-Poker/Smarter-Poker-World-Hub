/**
 * SSR-safe React hook for Club Arena table theme synchronization inside Poker Academy.
 *
 * Starts with `null` during SSR (never touches localStorage at module scope or
 * during server rendering), hydrates synchronously from localStorage on mount,
 * refreshes from Supabase `user_theme_settings` when authenticated, and reacts
 * to cross-tab `storage` updates plus same-tab `ca-theme-updated` events.
 */
import { useEffect, useState } from 'react';
import {
  applyColorBlindOverride,
  fetchClubArenaThemeFromSupabase,
  getClubArenaTheme,
  onClubArenaThemeChange,
} from '../clubArenaTheme';
import { loadAcademyPrefs } from './academyPrefs';

export function useClubArenaTableTheme(gameType = 'ALL') {
  const [theme, setTheme] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const withA11y = (nextTheme) => {
      if (!nextTheme) return nextTheme;
      const prefs = loadAcademyPrefs();
      return applyColorBlindOverride(nextTheme, Boolean(prefs?.colorBlindHighContrast));
    };

    const syncLocal = () => {
      if (!cancelled) {
        setTheme(withA11y(getClubArenaTheme(gameType)));
      }
    };

    syncLocal();

    fetchClubArenaThemeFromSupabase(gameType)
      .then((liveTheme) => {
        if (!cancelled && liveTheme) {
          setTheme(withA11y(liveTheme));
        }
      })
      .catch(() => {
        /* keep local/default theme silently */
      });

    const unsubscribeStorage = onClubArenaThemeChange((nextTheme) => {
      if (!cancelled) {
        setTheme(withA11y(nextTheme));
      }
    }, gameType);

    if (typeof window !== 'undefined') {
      window.addEventListener('ca-theme-updated', syncLocal);
      window.addEventListener('sp-academy-prefs-updated', syncLocal);
    }

    return () => {
      cancelled = true;
      unsubscribeStorage();
      if (typeof window !== 'undefined') {
        window.removeEventListener('ca-theme-updated', syncLocal);
        window.removeEventListener('sp-academy-prefs-updated', syncLocal);
      }
    };
  }, [gameType]);

  return theme;
}

export default useClubArenaTableTheme;
