/**
 * /api/health/signup — Signup-Flow Health Check
 * ═══════════════════════════════════════════════════════════════════════════
 * Read-only endpoint backed by public.signup_health_view. Returns:
 *   - new_users in the last 15m / 1h / 24h
 *   - trigger errors in the last 1h / 24h
 *   - timestamp of the last successful signup
 *   - timestamp of the last trigger error
 *
 * STATUS DECISION
 * ═══════════════
 *   degraded → no new signups in the last 24h OR any trigger error in 1h
 *   warn     → no new signups in the last 1h
 *   ok       → at least 1 new signup in the last 1h, no trigger errors in 1h
 *
 * Background: between 2026-04-24 and 2026-05-03, ZERO real users signed up
 * because /auth/* paths were geo-blocked at the edge. The auth audit log
 * was empty so every dashboard returned green. This endpoint exists so a
 * cron-triggered probe — and any future status page — can detect that exact
 * class of silent failure within minutes instead of weeks.
 *
 * No CRON_SECRET required: this is a read-only public health probe (no PII
 * surfaced). Same posture as /api/health.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '@supabase/supabase-js';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
    loadRecentSignupAttribution,
    summarizeSignupAttribution,
} from '../../../src/lib/acquisition/attributionSummary.mjs';
import { loadSeoFunnelRollup } from '../../../src/lib/acquisition/seoFunnelRollup.mjs';
import { evaluateAuthDoors } from '../../../src/lib/acquisition/authDoorProbe.mjs';

function unavailableSeoFunnel(reason = 'fetch_error', windowDays = 7) {
    return {
        available: false,
        reason,
        window_days: windowDays,
        events: {},
        stages: null,
        rates: null,
    };
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co').trim();
        const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
        if (!key) {
            // Bail clearly — this endpoint is useless without service-role
            // (the view is service-role gated by design).
            return null;
        }
        _supabase = createClient(url, key, { auth: { persistSession: false } });
    }
    return _supabase;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    try {
        if (req.method !== 'GET') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        const sb = getSupabase();
        if (!sb) {
            return res.status(500).json({
                status: 'unconfigured',
                error: 'SUPABASE_SERVICE_ROLE_KEY missing - health probe cannot read signup_health_view.',
            });
        }

        const start = Date.now();
        const safeAdOfferHealth = async () => {
            try {
                const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
                const [settingsRes, unionRes, offersRes] = await Promise.all([
                    sb
                        .from('sp_digest_settings')
                        .select('key, value')
                        .in('key', [
                            'kings_club_ad_offer_daily_cap',
                            'kings_club_ad_offer_min_promo_wallet',
                            'kings_club_ad_offer_paused_all',
                            'kings_club_ad_offer_paused_chips25',
                            'kings_club_ad_offer_paused_ticket35',
                        ]),
                    sb
                        .from('union_wallets')
                        .select('promo_wallet')
                        .eq('union_id', 'fade0000-0000-0000-0000-000000000001')
                        .maybeSingle(),
                    sb
                        .from('club_invite_promo_offers')
                        .select('status, offer_source, hold_reason, claimed_at')
                        .gte('created_at', since24h)
                        .limit(200),
                ]);
                const sm = {};
                for (const r of settingsRes?.data || []) {
                    if (r?.key) sm[r.key] = Number(r.value);
                }
                const rows = Array.isArray(offersRes?.data) ? offersRes.data : [];
                const promoWalletChips = unionRes?.data?.promo_wallet != null ? Math.floor(Number(unionRes.data.promo_wallet)) : null;
                const pendingRows = rows.filter((r) => r.status === 'pending');
                const pendingPhoneVerify24h = pendingRows.filter(
                    (r) => !r.hold_reason || r.hold_reason === 'waiting_phone_verification' || r.hold_reason === 'waiting_phone_and_email',
                ).length;
                return {
                    available: true,
                    pausedAll: Number(sm.kings_club_ad_offer_paused_all || 0) >= 1,
                    pausedChips25: Number(sm.kings_club_ad_offer_paused_chips25 || 0) >= 1,
                    pausedTicket35: Number(sm.kings_club_ad_offer_paused_ticket35 || 0) >= 1,
                    dailyCap: Number.isFinite(sm.kings_club_ad_offer_daily_cap) ? sm.kings_club_ad_offer_daily_cap : 50,
                    promoWalletFloor: Number.isFinite(sm.kings_club_ad_offer_min_promo_wallet) ? sm.kings_club_ad_offer_min_promo_wallet : 5000,
                    promoWalletChips,
                    walletLowWarning: promoWalletChips !== null && promoWalletChips < 10000,
                    paidLast24h: rows.filter((r) => r.status === 'auto_issued').length,
                    pendingLast24h: pendingRows.length,
                    pendingPhoneVerify24h,
                    manualReviewLast24h: rows.filter((r) => r.status === 'manual_review').length,
                };
            } catch {
                return { available: false };
            }
        };
        const [viewRes, attributionRes, seoFunnelRes, adOfferAutoPayout] = await Promise.all([
            sb.from('signup_health_view').select('*').maybeSingle(),
            loadRecentSignupAttribution(sb, { windowDays: 7, maxPages: 10, timeoutMs: 2500 })
                .catch(() => ({ available: false, truncated: false, window_days: 7, ...summarizeSignupAttribution([]) })),
            (typeof loadSeoFunnelRollup === 'function'
                ? Promise.resolve().then(() => loadSeoFunnelRollup({ windowDays: 7, timeoutMs: 3000 }))
                : Promise.resolve(unavailableSeoFunnel('unconfigured', 7)))
                .catch(() => unavailableSeoFunnel('fetch_error', 7)),
            safeAdOfferHealth(),
        ]);
        const { data, error } = viewRes;

        if (error) {
            return res.status(500).json({
                status: 'degraded',
                error: 'health view query failed',
                detail: error.message,
                latency_ms: Date.now() - start,
            });
        }

        // ── Decide status from the row ─────────────────────────────────────
        // Prefer canonical real-human counts (excludes soft-deleted PostDeploy/
        // crest_cert test users, horses, and @probe.smarter.* accounts) whenever
        // the complete Auth scan succeeded; fall back to signup_health_view.
        const useRealCounts = Boolean(
            attributionRes?.available === true &&
            attributionRes?.truncated === false &&
            attributionRes?.realCounts &&
            Number(attributionRes.realCounts.excludedSyntheticCount || 0) > 0 &&
            Number.isFinite(attributionRes.realCounts.new_users_24h)
        );
        const new24h = useRealCounts ? Number(attributionRes.realCounts.new_users_24h) : Number(data?.new_users_24h ?? 0);
        const new1h = useRealCounts ? Number(attributionRes.realCounts.new_users_1h) : Number(data?.new_users_1h ?? 0);
        const new15m = useRealCounts ? Number(attributionRes.realCounts.new_users_15m) : Number(data?.new_users_15m ?? 0);
        const lastSignupAt = useRealCounts
            ? (attributionRes.realCounts.last_signup_at || data?.last_signup_at || null)
            : (data?.last_signup_at || null);
        const errors1h = Number(data?.errors_1h ?? 0);
        const errors24h = Number(data?.errors_24h ?? 0);

        let chicagoHour = 12;
        try {
            chicagoHour = Number(
                new Intl.DateTimeFormat('en-US', {
                    timeZone: 'America/Chicago',
                    hour: 'numeric',
                    hour12: false,
                }).format(new Date()),
            );
        } catch {
            chicagoHour = 12;
        }
        const isDaytimeCentral = chicagoHour >= 9 && chicagoHour < 23;

        let status = 'ok';
        const reasons = [];
        if (new24h === 0) {
            status = 'degraded';
            reasons.push('no signups in 24h');
        } else if (new1h === 0 && (new24h < 5 || isDaytimeCentral)) {
            status = 'warn';
            reasons.push('no signups in 1h');
        }
        if (errors1h > 0) {
            status = 'degraded';
            reasons.push(`${errors1h} trigger errors in 1h`);
        }

        // [2026-07-25] Status-code honesty: external uptime monitors key on
        // HTTP codes, not response bodies. Returning 200 while degraded is
        // how "zero signups for 9 days" stayed invisible. warn stays 200 so
        // low-traffic hours don't page anyone.
        return res.status(status === 'degraded' ? 503 : 200).json({
            status,
            reasons,
            counts: {
                new_users_15m: new15m,
                new_users_1h: new1h,
                new_users_24h: new24h,
                trigger_errors_1h: errors1h,
                trigger_errors_24h: errors24h,
            },
            timestamps: {
                last_signup_at: lastSignupAt,
                last_error_at: data?.last_error_at || null,
                checked_at: new Date().toISOString(),
            },
            attribution: attributionRes || {
                available: false,
                truncated: false,
                window_days: 7,
                ...summarizeSignupAttribution([]),
            },
            seoFunnel: seoFunnelRes || unavailableSeoFunnel('fetch_error', 7),
            authDoors: typeof evaluateAuthDoors === 'function'
                ? evaluateAuthDoors({ env: process.env, attribution: attributionRes })
                : null,
            adOfferAutoPayout,
            latency_ms: Date.now() - start,
            version: (process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_COMMIT_SHA || 'local').substring(0, 8),
        });
    } catch (err) {
        try { reportApiError(err, req); } catch (_) { /* ignore */ }
        return res.status(500).json({ status: 'error', error: err?.message || 'unknown' });
    }
}
