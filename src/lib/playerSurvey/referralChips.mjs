import { createHash } from 'node:crypto';
import {
  KINGS_CLUB_UUID,
  MIDWAY_UNION_UUID,
  REFERRAL_CHIP_AMOUNT,
} from './constants.mjs';

function deterministicUuid(text) {
  const hex = createHash('sha256').update(String(text)).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function normEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function normPhone(value) {
  return String(value || '').replace(/\D/g, '');
}

export async function settleSurveyReferralChips(db, refereeId) {
  const { data: referral } = await db
    .from('referrals')
    .select('referrer_id, referee_id, status')
    .eq('referee_id', refereeId)
    .maybeSingle();
  if (!referral?.referrer_id) return { ok: true, reason: 'no_referral' };
  if (referral.referrer_id === refereeId) return { ok: false, reason: 'self_referral' };

  const { data: survey } = await db
    .from('player_profile_survey')
    .select('rewarded_at, quality_passed')
    .eq('user_id', referral.referrer_id)
    .maybeSingle();
  if (!survey?.rewarded_at) return { ok: true, reason: 'referrer_survey_unpaid' };

  const ids = [referral.referrer_id, refereeId];
  const { data: profiles } = await db
    .from('profiles')
    .select('id, email, phone, phone_verified, email_verified')
    // in-list: bounded to the referrer and the referee
    .in('id', ids.slice(0, 2));
  const byId = Object.fromEntries((profiles || []).map((row) => [row.id, row]));
  const referrer = byId[referral.referrer_id] || {};
  const referee = byId[refereeId] || {};

  if (referee.phone_verified !== true || referee.email_verified !== true) {
    return { ok: true, reason: 'waiting_verify' };
  }

  const { data: member } = await db
    .from('club_members')
    .select('status, is_active')
    .eq('club_id', KINGS_CLUB_UUID)
    .eq('user_id', refereeId)
    .maybeSingle();
  const joined = member && member.is_active !== false && ['active', 'approved'].includes(member.status || 'active');
  if (!joined) return { ok: true, reason: 'waiting_join' };

  if (normPhone(referrer.phone) && normPhone(referrer.phone) === normPhone(referee.phone)) {
    return { ok: false, reason: 'self_referral_phone' };
  }
  if (normEmail(referrer.email) && normEmail(referrer.email) === normEmail(referee.email)) {
    return { ok: false, reason: 'self_referral_email' };
  }

  const { data: blocked } = await db
    .from('club_invite_attributions')
    .select('status')
    .eq('user_id', refereeId)
    .eq('inviter_id', referral.referrer_id)
    .eq('status', 'blocked')
    .maybeSingle();
  if (blocked) return { ok: false, reason: 'self_referral_device' };

  const { data: existing } = await db
    .from('player_survey_referral_chip_awards')
    .select('referee_id')
    .eq('referee_id', refereeId)
    .maybeSingle();
  if (existing) return { ok: true, reason: 'already_paid' };

  const opId = deterministicUuid(`player-survey-referral-chips:${refereeId}`);
  const { data: chipRes, error: chipErr } = await db.rpc('fn_promo_disburse', {
    p_source_kind: 'union',
    p_source_id: MIDWAY_UNION_UUID,
    p_target_kind: 'player',
    p_target_id: referral.referrer_id,
    p_amount: REFERRAL_CHIP_AMOUNT,
    p_note: 'Player Survey Referral: 10 Chips',
    p_club_id: KINGS_CLUB_UUID,
    p_op_id: opId,
  });
  if (chipErr || !chipRes?.success) {
    return { ok: false, reason: chipErr?.message || chipRes?.error || 'chip_credit_failed' };
  }

  const { error: insertErr } = await db.from('player_survey_referral_chip_awards').insert({
    referee_id: refereeId,
    referrer_id: referral.referrer_id,
    chips: REFERRAL_CHIP_AMOUNT,
    op_id: opId,
  });
  if (insertErr && insertErr.code !== '23505') {
    return { ok: false, reason: insertErr.message };
  }
  return { ok: true, reason: 'paid', chips: REFERRAL_CHIP_AMOUNT };
}

export async function settlePendingSurveyReferrals(db, { limit = 100 } = {}) {
  const maxRows = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 100)));

  const { data: rewardedSurveys, error: surveyErr } = await db
    .from('player_profile_survey')
    .select('user_id')
    .not('rewarded_at', 'is', null)
    .order('rewarded_at', { ascending: false })
    .limit(maxRows);
  if (surveyErr) return { ok: false, reason: surveyErr.message, checked: 0, paid: 0, results: [] };

  const referrerIds = [...new Set((rewardedSurveys || []).map((row) => row?.user_id).filter(Boolean))].slice(0, maxRows);
  if (referrerIds.length === 0) return { ok: true, checked: 0, paid: 0, results: [] };

  const { data: referrals, error: refErr } = await db
    .from('referrals')
    .select('referrer_id, referee_id')
    // in-list: bounded by maxRows (<= 200)
    .in('referrer_id', referrerIds)
    .limit(maxRows * 2);
  if (refErr) return { ok: false, reason: refErr.message, checked: 0, paid: 0, results: [] };

  const candidateReferees = [...new Set(
    (referrals || [])
      .filter((row) => row?.referee_id && row.referee_id !== row.referrer_id)
      .map((row) => row.referee_id),
  )].slice(0, maxRows);
  if (candidateReferees.length === 0) return { ok: true, checked: 0, paid: 0, results: [] };

  const { data: awards, error: awardErr } = await db
    .from('player_survey_referral_chip_awards')
    .select('referee_id')
    // in-list: bounded by maxRows (<= 200)
    .in('referee_id', candidateReferees);
  if (awardErr) return { ok: false, reason: awardErr.message, checked: 0, paid: 0, results: [] };

  const alreadyAwarded = new Set((awards || []).map((row) => row?.referee_id).filter(Boolean));
  const pendingReferees = candidateReferees.filter((id) => !alreadyAwarded.has(id)).slice(0, maxRows);

  const results = [];
  let paid = 0;
  for (const refereeId of pendingReferees) {
    const res = await settleSurveyReferralChips(db, refereeId);
    if (res?.reason === 'paid') paid += 1;
    results.push({ refereeId, ...res });
  }
  return { ok: true, checked: pendingReferees.length, paid, results };
}
