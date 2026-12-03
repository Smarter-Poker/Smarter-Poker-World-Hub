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
  fetchClubArenaThemeFromSupabase,
  getClubArenaTheme,
  onClubArenaThemeChange,
} from '../clubArenaTheme';

export function useClubArenaTableTheme(gameType = 'ALL') {
  const [theme, setTheme] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const syncLocal = () => {
      if (!cancelled) {
        setTheme(getClubArenaTheme(gameType));
      }
    };

    syncLocal();

    fetchClubArenaThemeFromSupabase(gameType)
      .then((liveTheme) => {
        if (!cancelled && liveTheme) {
          setTheme(liveTheme);
        }
      })
      .catch(() => {
        /* keep local/default theme silently */
      });

    const unsubscribeStorage = onClubArenaThemeChange((nextTheme) => {
      if (!cancelled) {
        setTheme(nextTheme);
      }
    }, gameType);

    if (typeof window !== 'undefined') {
      window.addEventListener('ca-theme-updated', syncLocal);
    }

    return () => {
      cancelled = true;
      unsubscribeStorage();
      if (typeof window !== 'undefined') {
        window.removeEventListener('ca-theme-updated', syncLocal);
      }
    };
  }, [gameType]);

  return theme;
}

export default useClubArenaTableTheme;
