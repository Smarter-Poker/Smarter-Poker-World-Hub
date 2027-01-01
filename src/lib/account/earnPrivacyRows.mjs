import { removePlayerPhotos } from '../poker-near-me/venuePhotos.mjs';
import { forgetWeeklyGamesSubscriber } from '../retention/weeklyGamesDigest.mjs';

/**
 * Survey answers, Earn Diamonds profile, and consent rows are personal data.
 * Closing an account soft-deletes Auth, so ON DELETE CASCADE never runs.
 * These deletes are idempotent and run after the account is closed.
 *
 * Offerwall ledger and postback rows stay: they are payment records used for
 * fraud and partner reconciliation, keyed by an id that no longer names a person.
 */

export const EARN_PRIVACY_TABLES = Object.freeze([
  'player_profile_survey_attempts',
  'player_profile_survey',
  'offerwall_player_profile',
  'earn_diamonds_consent',
  'micro_task_device_test_evidence',
  'micro_task_comeback_nudges',
  'micro_task_chip_conversions',
]);

export async function eraseEarnPrivacyRows(supabase, userId) {
  if (!supabase || !userId) return { ok: false, error: 'missing_user' };
  const removed = {};
  for (const table of EARN_PRIVACY_TABLES) {
    const { error } = await supabase.from(table).delete().eq('user_id', userId);
    if (error) {
      const missing = error.code === '42P01' || error.code === 'PGRST205';
      if (missing && (table === 'earn_diamonds_consent' || table === 'micro_task_device_test_evidence' || table === 'micro_task_comeback_nudges' || table === 'micro_task_chip_conversions')) {
        removed[table] = 0;
        continue;
      }
      return { ok: false, error: error.message, table };
    }
    removed[table] = true;
  }
  try {
    await forgetWeeklyGamesSubscriber(supabase, userId);
  } catch (error) {
    return { ok: false, error: error.message, table: 'weekly_games_subscriptions' };
  }
  try {
    await removePlayerPhotos(supabase, userId);
  } catch (error) {
    return { ok: false, error: error.message, table: 'pnm_venue_photos' };
  }
  return { ok: true, removed };
}
