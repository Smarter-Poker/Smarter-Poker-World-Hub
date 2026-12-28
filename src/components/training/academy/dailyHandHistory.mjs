// The Study tab and the daily puzzle use the same local record. Signing in
// can clear the guest transfer queue without erasing a solved hand.
export const DAILY_HAND_STORAGE_KEY = 'sp_academy_daily_hand_v1';

export function loadSavedDailyMap(read) {
  const raw = read(DAILY_HAND_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function savedDailyHand(read, dateKey) {
  const saved = loadSavedDailyMap(read)[dateKey];
  if (!saved?.handId || !Array.isArray(saved.picks) || saved.picks.length !== 3) return null;
  return saved.picks.every(pick => typeof pick === 'string' && pick.trim()) ? saved : null;
}
