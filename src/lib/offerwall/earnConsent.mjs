/**
 * Earn Diamonds consent: terms before the first partner offer, and a separate
 * opt-in before any Player Survey attribute is sent to a survey partner.
 *
 * The Player Survey reward and rules are unchanged. Survey consent_at still
 * gates starting the survey. Matching is never implied by taking the survey.
 */

export const DIAMONDS_TERMS_VERSION = '2026-12-27';

export const EMPTY_EARN_CONSENT = Object.freeze({
  diamondsTermsAccepted: false,
  diamondsTermsVersion: '',
  surveyMatchOptIn: false,
  privacyAcknowledged: false,
  leaderboardOptOut: false,
  comebackOptOut: false,
});

function missingTable(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  return code === '42P01' || code === 'PGRST205' || /earn_diamonds_consent/i.test(message);
}

export function publicEarnConsent(row) {
  if (!row) return { ...EMPTY_EARN_CONSENT };
  return {
    diamondsTermsAccepted: Boolean(row.diamonds_terms_accepted_at)
      && String(row.diamonds_terms_version || '') === DIAMONDS_TERMS_VERSION,
    diamondsTermsVersion: String(row.diamonds_terms_version || ''),
    surveyMatchOptIn: row.survey_match_opt_in === true,
    privacyAcknowledged: Boolean(row.privacy_acknowledged_at),
    leaderboardOptOut: row.leaderboard_opt_out === true,
    comebackOptOut: row.comeback_opt_out === true,
  };
}

export async function loadEarnConsent(supabase, userId) {
  if (!supabase || !userId) return { ...EMPTY_EARN_CONSENT, known: false };
  try {
    let { data, error } = await supabase
      .from('earn_diamonds_consent')
      .select('diamonds_terms_accepted_at, diamonds_terms_version, survey_match_opt_in, privacy_acknowledged_at, leaderboard_opt_out, comeback_opt_out')
      .eq('user_id', userId)
      .maybeSingle();
    if (error?.code === '42703') {
      ({ data, error } = await supabase
        .from('earn_diamonds_consent')
        .select('diamonds_terms_accepted_at, diamonds_terms_version, survey_match_opt_in, privacy_acknowledged_at')
        .eq('user_id', userId)
        .maybeSingle());
    }
    if (error) {
      if (missingTable(error)) return { ...EMPTY_EARN_CONSENT, known: false, tableMissing: true };
      return { ...EMPTY_EARN_CONSENT, known: false };
    }
    return { ...publicEarnConsent(data), known: true };
  } catch (error) {
    if (missingTable(error)) return { ...EMPTY_EARN_CONSENT, known: false, tableMissing: true };
    return { ...EMPTY_EARN_CONSENT, known: false };
  }
}

async function readConsentRow(supabase, userId) {
  const { data, error } = await supabase
    .from('earn_diamonds_consent')
      .select('diamonds_terms_accepted_at, diamonds_terms_version, survey_match_opt_in, survey_match_opt_in_at, privacy_acknowledged_at, leaderboard_opt_out, comeback_opt_out')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function saveEarnConsent(supabase, userId, input = {}) {
  if (!supabase || !userId) return { ok: false, error: 'consent_unwritable' };
  try {
    const existing = await readConsentRow(supabase, userId);
    const now = new Date().toISOString();
    const row = {
      user_id: userId,
      diamonds_terms_accepted_at: input.diamondsTerms === true
        ? now
        : (existing?.diamonds_terms_accepted_at || null),
      diamonds_terms_version: input.diamondsTerms === true
        ? DIAMONDS_TERMS_VERSION
        : (existing?.diamonds_terms_version || null),
      survey_match_opt_in: input.surveyMatchOptIn === true
        ? true
        : input.surveyMatchOptIn === false
          ? false
          : existing?.survey_match_opt_in === true,
      survey_match_opt_in_at: input.surveyMatchOptIn === true
        ? now
        : input.surveyMatchOptIn === false
          ? null
          : (existing?.survey_match_opt_in_at || null),
      privacy_acknowledged_at: input.privacyAcknowledged === true
        ? now
        : (existing?.privacy_acknowledged_at || null),
      updated_at: now,
    };
    const { error } = await supabase.from('earn_diamonds_consent').upsert(row, { onConflict: 'user_id' });
    if (error) return { ok: false, error: error.message };
    const saved = await loadEarnConsent(supabase, userId);
    return { ok: true, consent: saved };
  } catch (error) {
    return { ok: false, error: error.message || 'consent_unwritable' };
  }
}

export const TERMS_REQUIRED = Object.freeze({
  ok: false,
  code: 'terms_required',
  error: 'Accept The Diamonds Terms Before Opening A Partner Offer.',
});

export function isFirstPartyOffer(provider) {
  return ['smarter', 'smarterpoker'].includes(String(provider || '').trim().toLowerCase());
}
