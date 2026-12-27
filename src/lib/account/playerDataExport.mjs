/**
 * Server-side player data export. The browser cannot read survey answers
 * (owner RLS was removed), so Settings must ask this module, not PostgREST.
 */

const EXPORT_TABLES = Object.freeze([
  ['profile', 'profiles', 'id'],
  ['playerSurvey', 'player_profile_survey', 'user_id'],
  ['playerSurveyAttempts', 'player_profile_survey_attempts', 'user_id'],
  ['earnProfile', 'offerwall_player_profile', 'user_id'],
  ['earnConsent', 'earn_diamonds_consent', 'user_id'],
  ['offerwallActivity', 'offerwall_user_activity', 'user_id'],
  ['offerwallLedger', 'offerwall_ledger', 'user_id'],
]);

async function readOwn(supabase, table, column, userId) {
  const { data, error } = await supabase.from(table).select('*').eq(column, userId);
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw new Error(`${table}: ${error.message}`);
  }
  return Array.isArray(data) ? data : [];
}

export async function buildPlayerDataExport(supabase, user) {
  const userId = user?.id;
  if (!supabase || !userId) throw new Error('export_requires_user');
  const payload = {
    exportedAt: new Date().toISOString(),
    userId,
    email: user.email || null,
  };
  for (const [key, table, column] of EXPORT_TABLES) {
    payload[key] = await readOwn(supabase, table, column, userId);
  }
  return payload;
}
