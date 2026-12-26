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

/** An eligibility answer that could not be read is never "eligible": the sweep asks again later. */
async function answerOf(query) {
  const { data, error } = await query;
  if (error) throw new Error(`eligibility_unread: ${error.message || error}`);
  return data;
}

export async function settleSurveyReferralChips(db, refereeId) {
  try {
    return await settleOne(db, refereeId);
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

async function settleOne(db, refereeId) {
  const referral = await answerOf(db
    .from('referrals')
    .select('referrer_id, referee_id, status')
    .eq('referee_id', refereeId)
    .maybeSingle());
  if (!referral?.referrer_id) return { ok: true, reason: 'no_referral' };
  if (referral.referrer_id === refereeId) return { ok: false, reason: 'self_referral' };

  const survey = await answerOf(db
    .from('player_profile_survey')
    .select('rewarded_at, quality_passed')
    .eq('user_id', referral.referrer_id)
    .maybeSingle());
  if (!survey?.rewarded_at) return { ok: true, reason: 'referrer_survey_unpaid' };

  const ids = [referral.referrer_id, refereeId];
  const profiles = await answerOf(db
    .from('profiles')
    .select('id, email, phone, phone_verified, email_verified, role, is_admin')
    // in-list: bounded to the referrer and the referee
    .in('id', ids.slice(0, 2)));
  const byId = Object.fromEntries((profiles || []).map((row) => [row.id, row]));
  const referrer = byId[referral.referrer_id] || {};
  const referee = byId[refereeId] || {};

  // Owner rule (2026-12-26): agents, super agents, sub agents, owners, co-owners, and admins
  // do not receive promo chips for referrals; their referrals join their downline only.
  if (
    referrer.is_admin === true ||
    ['admin', 'superadmin', 'god'].includes(String(referrer.role || '').trim().toLowerCase())
  ) {
    return { ok: true, reason: 'players_only' };
  }

  const referrerMemberships = await answerOf(db
    .from('club_members')
    .select('role, status, is_active')
    .eq('user_id', referral.referrer_id));
  const hasNonPlayerRole = (referrerMemberships || []).some(
    (m) =>
      m &&
      m.is_active !== false &&
      ['active', 'approved'].includes(m.status || 'active') &&
      String(m.role || 'player').trim().toLowerCase() !== 'player'
  );
  if (hasNonPlayerRole) {
    return { ok: true, reason: 'players_only' };
  }

  const unionOwned = await answerOf(db
    .from('unions')
    .select('id')
    .eq('owner_id', referral.referrer_id)
    .limit(1));
  if (Array.isArray(unionOwned) && unionOwned.length > 0) {
    return { ok: true, reason: 'players_only' };
  }

  if (referee.phone_verified !== true || referee.email_verified !== true) {
    return { ok: true, reason: 'waiting_verify' };
  }

  const member = await answerOf(db
    .from('club_members')
    .select('status, is_active')
    .eq('club_id', KINGS_CLUB_UUID)
    .eq('user_id', refereeId)
    .maybeSingle());
  const joined = member && member.is_active !== false && ['active', 'approved'].includes(member.status || 'active');
  if (!joined) return { ok: true, reason: 'waiting_join' };

  if (normPhone(referrer.phone) && normPhone(referrer.phone) === normPhone(referee.phone)) {
    return { ok: false, reason: 'self_referral_phone' };
  }
  if (normEmail(referrer.email) && normEmail(referrer.email) === normEmail(referee.email)) {
    return { ok: false, reason: 'self_referral_email' };
  }

  const blocked = await answerOf(db
    .from('club_invite_attributions')
    .select('status')
    .eq('user_id', refereeId)
    .eq('inviter_id', referral.referrer_id)
    .eq('status', 'blocked')
    .maybeSingle());
  if (blocked) return { ok: false, reason: 'self_referral_device' };

  const existing = await answerOf(db
    .from('player_survey_referral_chip_awards')
    .select('referee_id')
    .eq('referee_id', refereeId)
    .maybeSingle());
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

const PAGE = 100;

/** Referred players of rewarded referrers who have no chips recorded, up to `maxRows`. */
async function unpaidReferees(db, maxRows) {
  const pending = new Set();
  for (let from = 0; pending.size < maxRows; from += PAGE) {
    const surveys = await answerOf(db
      .from('player_profile_survey')
      .select('user_id')
      .not('rewarded_at', 'is', null)
      .order('user_id')
      .range(from, from + PAGE - 1));
    const referrers = [...new Set((surveys || []).map((row) => row?.user_id).filter(Boolean))];
    for (let at = 0; referrers.length && pending.size < maxRows; at += PAGE) {
      const referrals = await answerOf(db
        .from('referrals')
        .select('referrer_id, referee_id')
        // in-list: bounded by PAGE (100) referrers
        .in('referrer_id', referrers)
        .order('referee_id')
        .range(at, at + PAGE - 1));
      const referees = [...new Set((referrals || [])
        .filter((row) => row?.referee_id && row.referee_id !== row.referrer_id)
        .map((row) => row.referee_id))];
      const awards = referees.length ? await answerOf(db
        .from('player_survey_referral_chip_awards')
        .select('referee_id')
        // in-list: bounded by PAGE (100) referees
        .in('referee_id', referees)) : [];
      const paid = new Set((awards || []).map((row) => row.referee_id));
      for (const id of referees) if (!paid.has(id) && pending.size < maxRows) pending.add(id);
      if ((referrals || []).length < PAGE) break;
    }
    if ((surveys || []).length < PAGE) break;
  }
  return [...pending];
}

export async function settlePendingSurveyReferrals(db, { limit = 100 } = {}) {
  const maxRows = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 100)));
  let pendingReferees;
  try {
    pendingReferees = await unpaidReferees(db, maxRows);
  } catch (error) {
    return { ok: false, reason: error.message, checked: 0, paid: 0, results: [] };
  }

  const results = [];
  let paid = 0;
  for (const refereeId of pendingReferees) {
    const res = await settleSurveyReferralChips(db, refereeId);
    if (res?.reason === 'paid') paid += 1;
    results.push({ refereeId, ...res });
  }
  return { ok: true, checked: pendingReferees.length, paid, results };
}
