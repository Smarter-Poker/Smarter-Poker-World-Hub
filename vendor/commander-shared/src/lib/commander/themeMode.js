/**
 * Shared venue theme cache helper used by `useClubBranding` inside `commander-shared`.
 * Persists `theme_config` and optional venue timezone safely in browser `localStorage`.
 */

export const VENUE_THEME_CACHE_KEY = 'commander_venue_theme';

export function writeCachedVenueTheme(themeConfig, timezone = null) {
  if (!themeConfig || typeof themeConfig !== 'object') return false;
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(
      VENUE_THEME_CACHE_KEY,
      JSON.stringify({
        theme_config: themeConfig,
        timezone: typeof timezone === 'string' && timezone.trim() ? timezone.trim() : null,
        updated_at: Date.now(),
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function readCachedVenueTheme() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(VENUE_THEME_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
