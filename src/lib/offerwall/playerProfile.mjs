/**
 * Optional consented first-party Earn Diamonds profile.
 * Stores only the ranges the player chooses. Never stores partner-page input.
 */

export const PROFILE_BONUS_ACTION = 'offerwall_profile_bonus';
export const PROFILE_BONUS_DIAMONDS = 25;

const AGE_RANGES = new Set(['18-24', '25-34', '35-44', '45-54', '55-64', '65+']);
const DEVICES = new Set(['iphone', 'ipad', 'android', 'windows', 'macos', 'other']);
const TIME_CHOICES = new Set([5, 15, 30, 60]);

function cleanList(value, max = 8) {
  const rows = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(rows.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean))].slice(0, max);
}

export function normalizePlayerProfile(input = {}) {
  const ageRange = String(input.ageRange || input.age_range || '').trim();
  const country = String(input.country || '').trim().toUpperCase().slice(0, 2);
  const state = String(input.state || '').trim().slice(0, 40);
  const device = String(input.device || '').trim().toLowerCase();
  const timeAvailableMinutes = Number(input.timeAvailableMinutes || input.time_available_minutes);
  return {
    ageRange: AGE_RANGES.has(ageRange) ? ageRange : '',
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    state,
    device: DEVICES.has(device) ? device : '',
    interests: cleanList(input.interests),
    gameGenres: cleanList(input.gameGenres || input.game_genres),
    timeAvailableMinutes: TIME_CHOICES.has(timeAvailableMinutes) ? timeAvailableMinutes : null,
    consented: input.consented === true || input.consent === true,
  };
}

export async function loadPlayerProfile(supabase, userId) {
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('offerwall_player_profile')
      .select('age_range, country, state, device, interests, game_genres, time_available_minutes, consented_at, bonus_paid_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data || !data.consented_at) return null;
    return {
      ageRange: data.age_range || '',
      country: data.country || '',
      state: data.state || '',
      device: data.device || '',
      interests: Array.isArray(data.interests) ? data.interests : [],
      gameGenres: Array.isArray(data.game_genres) ? data.game_genres : [],
      timeAvailableMinutes: data.time_available_minutes,
      bonusPaid: Boolean(data.bonus_paid_at),
    };
  } catch {
    return null;
  }
}

export async function savePlayerProfile(supabase, userId, input) {
  const profile = normalizePlayerProfile(input);
  if (!profile.consented) return { ok: false, error: 'consent_required' };
  const row = {
    user_id: userId,
    age_range: profile.ageRange || null,
    country: profile.country || null,
    state: profile.state || null,
    device: profile.device || null,
    interests: profile.interests,
    game_genres: profile.gameGenres,
    time_available_minutes: profile.timeAvailableMinutes,
    consented_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('offerwall_player_profile').upsert(row, { onConflict: 'user_id' });
  if (error) return { ok: false, error: error.message };
  return { ok: true, profile };
}
