/**
 * Server-side Reddit Welcome Bonus (30 Days VIP, 500 Diamonds, 25 Chips).
 *
 * Granted ONLY on signups that arrived through /start with utm_source=reddit
 * (first-touch landing_path === '/start'), once per account, using the exact
 * existing VIP, Mint (fn_ca_mint), and Club Arena promo (fn_join_club_atomic +
 * fn_promo_disburse) paths.
 *
 * Normal signups and /i/ invites never call this module and receive nothing new.
 */

import crypto from 'node:crypto';
import antiAbuse from '../antiAbuse.js';
import {
  deterministicUuid,
  KINGS_CLUB_CODE,
  KINGS_CLUB_UUID,
  MIDWAY_UNION_UUID,
} from '../promoCampaigns/welcomeBackOffer.mjs';

const { isDisposableEmail, normalizeEmail, hashEmail } = antiAbuse;

export const REDDIT_START_VIP_DAYS = 30;
export const REDDIT_START_DIAMONDS = 500;
export const REDDIT_START_CHIPS = 25;
export const IP_GRANT_LIMIT_24H = 2;
export const DEVICE_GRANT_LIMIT_24H = 1;
export const RATE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function sha256Hex(value) {
  const clean = String(value || '').trim();
  if (!clean) return null;
  return crypto.createHash('sha256').update(clean).digest('hex');
}

export function normalizeLandingPath(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const withoutQuery = s.split(/[?#]/)[0];
  if (withoutQuery.length > 1) return withoutQuery.replace(/\/+$/, '');
  return withoutQuery;
}

function cleanShort(value, max = 128) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * Extract normalized acquisition fields from first-touch metadata + query.
 */
export function extractAcquisition({ firstTouch = {}, query = {} } = {}) {
  const ft = firstTouch && typeof firstTouch === 'object' ? firstTouch : {};
  const q = query && typeof query === 'object' ? query : {};
  const utmSource = cleanShort(
    String(ft.acquisition_utm_source || ft.utm_source || q.utm_source || '').toLowerCase(),
    64,
  );
  const utmMedium = cleanShort(
    String(ft.acquisition_utm_medium || ft.utm_medium || q.utm_medium || '').toLowerCase(),
    64,
  );
  const utmCampaign = cleanShort(
    String(ft.acquisition_utm_campaign || ft.utm_campaign || q.utm_campaign || '').toLowerCase(),
    64,
  );
  const utmContent = cleanShort(
    String(ft.acquisition_utm_content || ft.utm_content || q.utm_content || '').toLowerCase(),
    64,
  );
  const rdtCid = cleanShort(
    String(ft.acquisition_rdt_cid || ft.rdt_cid || q.rdt_cid || ''),
    256,
  );
  const landingPath = normalizeLandingPath(
    ft.acquisition_landing_path || ft.landing_path || '',
  );
  return {
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    rdtCid,
    landingPath: landingPath || null,
  };
}

/**
 * Strict eligibility: signup must have first-touch landing_path /start and
 * utm_source=reddit.
 */
export function isRedditStartBonusEligible({ firstTouch = {}, query = {} } = {}) {
  const acq = extractAcquisition({ firstTouch, query });
  return acq.utmSource === 'reddit' && acq.landingPath === '/start';
}

/**
 * Pure abuse precheck evaluator (exported for unit tests).
 */
export function evaluateBonusPrechecks({
  email = '',
  eligible = false,
  recentIpGrants = 0,
  recentDeviceGrants = 0,
} = {}) {
  if (!eligible) {
    return { allow: false, status: 'withheld_ineligible', reason: 'not_reddit_start' };
  }
  if (isDisposableEmail(email)) {
    return { allow: false, status: 'withheld_disposable', reason: 'disposable_email' };
  }
  if (Number(recentDeviceGrants) >= DEVICE_GRANT_LIMIT_24H) {
    return { allow: false, status: 'withheld_rate_limit_device', reason: 'device_rate_limit' };
  }
  if (Number(recentIpGrants) >= IP_GRANT_LIMIT_24H) {
    return { allow: false, status: 'withheld_rate_limit_ip', reason: 'ip_rate_limit' };
  }
  return { allow: true, status: 'pending', reason: null };
}

async function countRecentGrants(supabaseAdmin, column, hash, cutoffIso) {
  if (!hash) return 0;
  const { count, error } = await supabaseAdmin
    .from('reddit_welcome_grants')
    .select('id', { count: 'exact', head: true })
    .eq(column, hash)
    .in('status', ['pending', 'granted'])
    .gte('created_at', cutoffIso);
  if (error) return 0;
  return Number(count || 0);
}

/**
 * Idempotently grant the Reddit Welcome Bonus (30 Days VIP, 500 Diamonds,
 * 25 Chips) using the existing canonical VIP, Mint, and Promo Disburse paths.
 */
export async function grantRedditStartWelcomeBonus(
  supabaseAdmin,
  {
    userId,
    email,
    accessToken = '',
    firstTouch = {},
    query = {},
    clientIp = '',
    deviceFingerprint = '',
    userSupabaseFactory = null,
    nowMs = Date.now(),
  } = {},
) {
  if (!userId || !email) {
    return { eligible: false, granted: false, status: 'withheld_ineligible', reason: 'missing_identity' };
  }

  const acq = extractAcquisition({ firstTouch, query });
  const eligible = acq.utmSource === 'reddit' && acq.landingPath === '/start';
  const normalized = normalizeEmail(email);
  const emailHash = hashEmail(normalized || email);
  const cleanIp = clientIp && clientIp !== 'unknown' ? String(clientIp).trim() : '';
  const ipHash = cleanIp ? sha256Hex(`reddit-welcome-ip:${cleanIp}`) : null;
  const fpClean = typeof deviceFingerprint === 'string' ? deviceFingerprint.trim().slice(0, 256) : '';
  const deviceHash = fpClean ? sha256Hex(`reddit-welcome-fp:${fpClean}`) : null;

  // 1. Idempotency check by user_id
  const { data: existing } = await supabaseAdmin
    .from('reddit_welcome_grants')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    if (existing.status === 'granted') {
      return {
        eligible: true,
        granted: true,
        alreadyGranted: true,
        status: 'granted',
        vipDays: Number(existing.vip_days || REDDIT_START_VIP_DAYS),
        vipExpiresAt: existing.vip_expires_at || null,
        diamonds: Number(existing.diamonds_awarded || REDDIT_START_DIAMONDS),
        chips: Number(existing.chips_awarded || REDDIT_START_CHIPS),
        clubId: existing.club_id || KINGS_CLUB_UUID,
        clubCode: KINGS_CLUB_CODE,
      };
    }
    return {
      eligible,
      granted: false,
      alreadyRecorded: true,
      status: existing.status,
      reason: existing.status,
      vipDays: 0,
      diamonds: 0,
      chips: 0,
    };
  }

  // 2. Abuse prechecks (eligibility, disposable email, 24h IP & device rate limits)
  const cutoffIso = new Date(nowMs - RATE_WINDOW_MS).toISOString();
  let recentIpGrants = 0;
  let recentDeviceGrants = 0;
  if (eligible && !isDisposableEmail(email)) {
    [recentIpGrants, recentDeviceGrants] = await Promise.all([
      countRecentGrants(supabaseAdmin, 'ip_hash', ipHash, cutoffIso),
      countRecentGrants(supabaseAdmin, 'device_fingerprint_hash', deviceHash, cutoffIso),
    ]);
  }

  const precheck = evaluateBonusPrechecks({
    email,
    eligible,
    recentIpGrants,
    recentDeviceGrants,
  });

  const baseAuditRow = {
    user_id: userId,
    normalized_email_hash: emailHash,
    ip_hash: ipHash,
    device_fingerprint_hash: deviceHash,
    utm_source: acq.utmSource,
    utm_medium: acq.utmMedium,
    utm_campaign: acq.utmCampaign,
    utm_content: acq.utmContent,
    rdt_cid: acq.rdtCid,
    landing_path: acq.landingPath,
  };

  if (!precheck.allow) {
    if (eligible && emailHash) {
      try {
        await supabaseAdmin
          .from('reddit_welcome_grants')
          .insert({ ...baseAuditRow, status: precheck.status });
      } catch (_) {
        /* best effort audit row */
      }
    }
    return {
      eligible,
      granted: false,
      status: precheck.status,
      reason: precheck.reason,
      vipDays: 0,
      diamonds: 0,
      chips: 0,
    };
  }

  // 3. Acquire atomic lock row (enforces unique user_id AND unique normalized_email_hash)
  const { error: lockErr } = await supabaseAdmin
    .from('reddit_welcome_grants')
    .insert({ ...baseAuditRow, status: 'pending' });

  if (lockErr) {
    if (lockErr.code === '23505') {
      const { data: raced } = await supabaseAdmin
        .from('reddit_welcome_grants')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (raced) {
        return {
          eligible: true,
          granted: raced.status === 'granted',
          alreadyGranted: raced.status === 'granted',
          status: raced.status,
          vipDays: Number(raced.vip_days || 0),
          vipExpiresAt: raced.vip_expires_at || null,
          diamonds: Number(raced.diamonds_awarded || 0),
          chips: Number(raced.chips_awarded || 0),
          clubId: raced.club_id || KINGS_CLUB_UUID,
          clubCode: KINGS_CLUB_CODE,
        };
      }
      // Unique conflict came from reddit_welcome_grants_email_active_uidx
      await supabaseAdmin
        .from('reddit_welcome_grants')
        .insert({ ...baseAuditRow, status: 'withheld_duplicate_email' });
      return {
        eligible: true,
        granted: false,
        status: 'withheld_duplicate_email',
        reason: 'duplicate_normalized_email',
        vipDays: 0,
        diamonds: 0,
        chips: 0,
      };
    }
    throw lockErr;
  }

  try {
    // 4. Ensure KINGS CLUB (25450) membership so promotional chips land in the club wallet
    let hasActiveKingsMembership = false;
    const { data: existingMember } = await supabaseAdmin
      .from('club_members')
      .select('club_id, status, is_active, membership_lifecycle_status')
      .eq('club_id', KINGS_CLUB_UUID)
      .eq('user_id', userId)
      .maybeSingle();

    if (
      existingMember &&
      existingMember.is_active !== false &&
      ['active', 'approved'].includes(existingMember.status || 'active') &&
      (existingMember.membership_lifecycle_status || 'active') === 'active'
    ) {
      hasActiveKingsMembership = true;
    } else if (typeof userSupabaseFactory === 'function' && accessToken) {
      const userSb = userSupabaseFactory(accessToken);
      const { data: joinData, error: joinErr } = await userSb.rpc('fn_join_club_atomic', {
        p_identifier: KINGS_CLUB_CODE,
        p_request_id: deterministicUuid(`reddit-start-join-kings:${userId}`),
      });
      if (!joinErr && joinData?.success) {
        hasActiveKingsMembership = true;
      }
    }

    // 5. Disburse 25 Chips via sanctioned fn_promo_disburse (deterministic op_id = idempotent)
    const chipOpId = deterministicUuid(`reddit-welcome-chips:${userId}`);
    const { data: chipRes, error: chipErr } = await supabaseAdmin.rpc('fn_promo_disburse', {
      p_source_kind: 'union',
      p_source_id: MIDWAY_UNION_UUID,
      p_target_kind: 'player',
      p_target_id: userId,
      p_amount: REDDIT_START_CHIPS,
      p_note: 'Reddit Welcome Bonus: 25 Chips',
      p_club_id: hasActiveKingsMembership ? KINGS_CLUB_UUID : null,
      p_op_id: chipOpId,
    });
    if (chipErr || !chipRes?.success) {
      throw new Error(chipErr?.message || chipRes?.error || 'Unable to credit 25 bonus chips.');
    }

    // 6. Mint 500 Diamonds via sanctioned fn_ca_mint under signup:<uid> so later
    //    phone verification cannot double-dip the 500 welcome diamonds.
    const diamondOpId = `signup:${userId}`;
    const { data: diamondRes, error: diamondErr } = await supabaseAdmin.rpc('fn_ca_mint', {
      p_asset: 'diamonds',
      p_destination: 'player',
      p_target_id: userId,
      p_amount: REDDIT_START_DIAMONDS,
      p_reason: 'Reddit Welcome Bonus: 500 Diamonds',
      p_op_id: diamondOpId,
      p_class: 'promotional',
    });
    if (diamondErr || !(diamondRes?.ok || diamondRes?.replayed)) {
      throw new Error(diamondErr?.message || diamondRes?.reason || 'Unable to mint 500 bonus diamonds.');
    }

    // 7. Activate 30-Day VIP on public.profiles (never overwrite Lifetime VIP)
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('is_vip, vip_tier, vip_expires_at')
      .eq('id', userId)
      .maybeSingle();

    const isLifetimeVip = profile?.vip_tier === 'lifetime' || (profile?.is_vip === true && profile?.vip_expires_at === null);
    let nextVipExpiresAt = profile?.vip_expires_at || null;
    if (!isLifetimeVip) {
      const existingExpMs = profile?.vip_expires_at ? Date.parse(String(profile.vip_expires_at)) : 0;
      const baseMs = Number.isFinite(existingExpMs) && existingExpMs > nowMs ? existingExpMs : nowMs;
      nextVipExpiresAt = new Date(baseMs + REDDIT_START_VIP_DAYS * 86_400_000).toISOString();

      const { data: vipRows, error: vipErr } = await supabaseAdmin
        .from('profiles')
        .update({
          is_vip: true,
          vip_tier: profile?.vip_tier || 'monthly',
          vip_expires_at: nextVipExpiresAt,
        })
        .eq('id', userId)
        .select('id');

      if (vipErr || !vipRows || vipRows.length === 0) {
        throw new Error(vipErr?.message || 'Unable to activate 30-day VIP access.');
      }

      // 0-diamond audit trail row matching pages/api/sms/verify-otp.js
      await supabaseAdmin
        .from('diamond_transactions')
        .insert({
          user_id: userId,
          amount: 0,
          transaction_type: 'bonus',
          description: 'Reddit Welcome Bonus: 30 Days Free VIP',
          metadata: {
            source: 'reddit_welcome_bonus',
            vip_expires_at: nextVipExpiresAt,
            trial_days: REDDIT_START_VIP_DAYS,
          },
          balance_after: Number(diamondRes?.balance_after ?? REDDIT_START_DIAMONDS),
        });
    }

    const grantedAt = new Date(nowMs).toISOString();
    const clubId = chipRes?.club_id || KINGS_CLUB_UUID;

    await supabaseAdmin
      .from('reddit_welcome_grants')
      .update({
        status: 'granted',
        vip_days: REDDIT_START_VIP_DAYS,
        vip_expires_at: nextVipExpiresAt,
        diamonds_awarded: REDDIT_START_DIAMONDS,
        chips_awarded: REDDIT_START_CHIPS,
        diamond_op_id: diamondOpId,
        chip_op_id: chipOpId,
        chip_transaction_id: chipRes?.transaction_id || null,
        club_id: clubId,
        granted_at: grantedAt,
        error_message: null,
      })
      .eq('user_id', userId);

    return {
      eligible: true,
      granted: true,
      alreadyGranted: false,
      status: 'granted',
      vipDays: REDDIT_START_VIP_DAYS,
      vipExpiresAt: nextVipExpiresAt,
      diamonds: REDDIT_START_DIAMONDS,
      chips: REDDIT_START_CHIPS,
      clubId,
      clubCode: KINGS_CLUB_CODE,
      chipTransactionId: chipRes?.transaction_id || null,
      diamondOpId,
      grantedAt,
    };
  } catch (err) {
    await supabaseAdmin
      .from('reddit_welcome_grants')
      .update({
        status: 'failed',
        error_message: String(err?.message || err || 'grant_failed').slice(0, 400),
      })
      .eq('user_id', userId);
    return {
      eligible: true,
      granted: false,
      status: 'failed',
      reason: 'grant_error',
      vipDays: 0,
      diamonds: 0,
      chips: 0,
    };
  }
}
