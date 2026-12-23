/**
 * 📊 REWARDS PROGRESS — Diamond Rewards Standard v2 (READ-ONLY)
 * ═══════════════════════════════════════════════════════════════════════════
 * GET /api/rewards/progress
 *
 * Feeds the "today's progress" UI panel: how much of the daily/monthly diamond
 * allowance the caller has already burned, their true login streak, their
 * multiplier and their VIP status.
 *
 * RULES THIS FILE OBEYS
 *   • userId comes from the VERIFIED Bearer token, never from the query or body.
 *   • Service-role client — diamond_transactions is service-role-only.
 *   • Every window (day AND month) is anchored to America/Chicago, exactly like
 *     award_diamonds_v2 does with `AT TIME ZONE 'America/Chicago'`.
 *   • Limits and use come from the database (fn_ca_daily_bonus_caps), the same row and
 *     count that award_diamonds_v2 pays against. The catalog copy is shown only when
 *     that read fails, with `partial: true`.
 *   • NEVER 500s on a data problem. This panel must not be able to break the
 *     page, so a failed query degrades to zeros + `partial: true`.
 *
 * NOTE ON `earned*`: activity only (check-in, missions, Challenges, trivia, social,
 * repeatable training, easter eggs). One-time grants, referrals, purchases, PvP and
 * transfers are outside the cap. earnedThisMonth and monthlyCap are 30 rolling days.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import {
    DAILY_CAP,
    MONTHLY_CAP,
    CATALOG_VERSION,
    REWARD_TIMEZONE,
} from '../../../src/config/diamondRewards';
import { streakFromRows, nextLoginReward } from '../../../src/lib/rewards/loginStreak.mjs';

// ── Service-role client — diamond_transactions is GRANTed to service_role only ──
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('rewards/progress');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const TZ = REWARD_TIMEZONE || 'America/Chicago';
const LOGIN_ACTION = 'daily_login';

/* ─────────────────────────── Chicago time helpers ─────────────────────────── */

/** YYYY-MM-DD in America/Chicago — the anchor timezone for every diamond day. */
function chicagoDate(d = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
}

/* ──────────────────────────────── VIP + caps ──────────────────────────────── */

/**
 * is_vip alone is NOT enough — expiry is enforced, exactly as award_diamonds_v2
 * does it. A lifetime tier stays VIP with a NULL expiry; anything else needs a
 * future vip_expires_at.
 */
function resolveIsVip(profile, now = new Date()) {
    if (!profile || profile.is_vip !== true) return false;
    if (profile.vip_tier === 'lifetime') return true;
    if (!profile.vip_expires_at) return false;
    const exp = new Date(profile.vip_expires_at);
    return Number.isFinite(exp.getTime()) && exp.getTime() > now.getTime();
}

/* ──────────────────────────────── Ledger reads ────────────────────────────── */

/**
 * TRUE consecutive-day run of daily_login awards, anchored America/Chicago.
 * If today is already claimed the run ends today; otherwise the run ending
 * yesterday is still alive and is what the next claim will extend.
 * Returns null on failure (caller degrades).
 *
 * 2026-09-13: returns `{ streak, claimedToday }`. This function always knew
 * whether today was claimed (`days.has(today)` below) and threw the answer
 * away, so the Club Arena wallet's Earn pane offered an enabled "Claim Daily
 * Diamonds" button to a player who had already claimed, and only the click
 * told them. A read-only endpoint that knows the answer reports it.
 */
async function loadLoginStreak(supabase, userId, now) {
    const since = new Date(now.getTime() - 400 * 86400000).toISOString();
    const { data, error } = await supabase
        .from('diamond_transactions')
        .select('created_at')
        .eq('user_id', userId)
        .eq('transaction_type', LOGIN_ACTION)
        .gt('amount', 0)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(500);

    if (error) {
        console.warn('[RewardsProgress] Streak read failed:', error.message || error);
        return null;
    }

    return streakFromRows(data, now);
}


/* ──────────────────────────────── The handler ─────────────────────────────── */

export default async function handler(req, res) {
  try {
    setPrivateCommerceResponse(res);
    if (req.method !== 'GET') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const supabase = getSupabase();

    // ── Auth: the user id ALWAYS comes from the verified token ──
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'Auth required' });
    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    const authUser = authData?.user;
    if (authErr || !authUser) return res.status(401).json({ success: false, error: 'Invalid token' });
    const userId = authUser.id;

    const now = new Date();
    const today = chicagoDate(now);
    let partial = false;

    // ── Profile: VIP resolution + multiplier ──
    let profile = null;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('id, is_vip, vip_tier, vip_expires_at, diamond_multiplier')
            .eq('id', userId)
            .maybeSingle();
        if (error) {
            console.warn('[RewardsProgress] Profile read failed:', error.message || error);
            partial = true;
        } else {
            profile = data || null;
        }
    } catch (profileErr) {
        console.warn('[RewardsProgress] Profile read threw:', profileErr?.message || profileErr);
        partial = true;
    }

    const isVip = resolveIsVip(profile, now);
    let multiplier = Number(profile?.diamond_multiplier);
    if (!Number.isFinite(multiplier) || multiplier <= 0) multiplier = 1.0;

    // ── The combined activity cap: limits and use, from the row that enforces them ──
    // fn_ca_daily_bonus_caps reads smarter_private.diamond_activity_terms and the count the
    // journal trigger keeps, so this panel cannot disagree with what an award pays. Its
    // monthly keys carry the rolling 30-day window.
    let dailyCap = Number((isVip ? DAILY_CAP?.vip : DAILY_CAP?.free) || 0);
    let monthlyCap = Number((isVip ? MONTHLY_CAP?.vip : MONTHLY_CAP?.free) || 0);
    let earnedToday = 0;
    let earnedThisMonth = 0;
    try {
        const { data: caps, error } = await supabase
            .rpc('fn_ca_daily_bonus_caps', { p_user_id: userId, p_is_vip: isVip });
        const read = [caps?.daily_cap, caps?.daily_used, caps?.monthly_cap, caps?.monthly_used];
        if (error || !read.every((n) => Number.isFinite(n))) {
            console.warn('[RewardsProgress] Cap read failed:', error?.message || 'unreadable answer');
            partial = true;
        } else {
            [dailyCap, earnedToday, monthlyCap, earnedThisMonth] = read;
        }
    } catch (capErr) {
        console.warn('[RewardsProgress] Cap read threw:', capErr?.message || capErr);
        partial = true;
    }

    // ── Login streak ──
    let loginStreak = 0;
    // null = could not tell (10.86): never coerced into "not claimed".
    let loginClaimedToday = null;
    try {
        const login = await loadLoginStreak(supabase, userId, now);
        if (login === null) partial = true;
        else {
            loginStreak = login.streak;
            loginClaimedToday = login.claimedToday;
        }
    } catch (streakErr) {
        console.warn('[RewardsProgress] Streak threw:', streakErr?.message || streakErr);
        partial = true;
    }

    return res.status(200).json({
        success: true,
        earnedToday,
        dailyCap,
        dailyRemaining: Math.max(0, dailyCap - earnedToday),
        earnedThisMonth,
        monthlyCap,
        monthlyRemaining: Math.max(0, monthlyCap - earnedThisMonth),
        loginStreak,
        loginClaimedToday,
        nextLoginReward: nextLoginReward(loginStreak),
        multiplier,
        isVip,
        catalogVersion: CATALOG_VERSION,
        partial,
        timezone: TZ,
        day: today,
        month: today.substring(0, 7)
    });

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
      console.warn('[API Error]', err);
      // This panel must never break the page — degrade instead of 500.
      if (!res.headersSent) {
          return res.status(200).json({
              success: true,
              partial: true,
              earnedToday: 0,
              dailyCap: Number(DAILY_CAP?.free || 0),
              dailyRemaining: Number(DAILY_CAP?.free || 0),
              earnedThisMonth: 0,
              monthlyCap: Number(MONTHLY_CAP?.free || 0),
              monthlyRemaining: Number(MONTHLY_CAP?.free || 0),
              loginStreak: 0,
              loginClaimedToday: null,
              nextLoginReward: nextLoginReward(0),
              multiplier: 1.0,
              isVip: false,
              catalogVersion: CATALOG_VERSION,
              timezone: TZ
          });
      }
  }
}
