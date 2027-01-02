/**
 * /api/admin/auth-health-data — Data backend for the auth/signup dashboards
 * ═══════════════════════════════════════════════════════════════════════════
 * [2026-07-25] Why this exists: /admin/auth-health and /admin/signup-health
 * used to gate + fetch inside getServerSideProps by reading an
 * `Authorization: Bearer` HEADER — but browsers never attach Bearer headers
 * to document navigations, so every real admin was bounced into an infinite
 * login→redirect loop and the dashboards were unreachable except via curl.
 * The pages are now client-rendered shells that call THIS endpoint with the
 * token from localStorage.
 *
 * Auth (either):
 *   - x-admin-secret header matching ADMIN_ROUTE_SECRET (curl / scripts)
 *   - Bearer token whose user has profiles.is_admin = true
 *
 * GET ?view=auth   → { health: auth_health_view row, heartbeats[40] }
 * GET ?view=signup → { health: signup_health_view row, heartbeats[20], errors[50] }
 *
 * Note: middleware.ts already requires a Bearer header on /api/admin/* GETs
 * (unless x-admin-secret) — this handler does the full verification.
 */

import { withAdminSecondFactor, isPlatformAdminProfile } from '../../../src/lib/adminSecondFactor.js';
function isAuthorizedAdminProfile(profile) {
    if (typeof isPlatformAdminProfile === 'function') {
        return isPlatformAdminProfile(profile);
    }
    if (!profile || typeof profile !== 'object') return false;
    if (profile.is_admin === true) return true;
    const role = typeof profile.role === 'string' ? profile.role.trim().toLowerCase() : '';
    return role === 'admin' || role === 'superadmin' || role === 'god';
}
import { createClient } from '../../../src/lib/supabaseServerClient';
import { loadGrowthScorecard } from '../../../src/lib/acquisition/growthScorecard.mjs';
import { loadVenueInquiryReceipts } from '../../../src/lib/acquisition/venueInquiryReceipts.mjs';
import { evaluateSilentFunnelHealth } from '../../../src/lib/acquisition/ticketQueueReconcile.mjs';
import { buildAdIdRoiLeaderboard } from '../../../src/lib/meta/adCreativeRoi.mjs';
import {
    summarizeMetaLeadPipeline,
    summarizeClientAuthErrors,
    summarizeSmsOtpDelivery,
    summarizeFunnelByBrowser,
    filterActiveProbeHeartbeats,
} from '../../../src/lib/acquisition/metaLeadPipelineSummary.mjs';
import { loadRecentSignupAttribution, loadRealHumanSignupActivity } from '../../../src/lib/acquisition/attributionSummary.mjs';
import { loadSeoFunnelRollup } from '../../../src/lib/acquisition/seoFunnelRollup.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';

export const config = { maxDuration: 30 };

const SLOW_CACHE_TTL_MS = 2 * 60 * 1000;
const REAL_ACTIVITY_CACHE_TTL_MS = 15 * 1000;
let slowSignupCache = { data: null, expiresAt: 0, cachedAt: null };
let realActivityCache = { data: null, expiresAt: 0 };

export function resetSignupHealthCacheForTest() {
    slowSignupCache = { data: null, expiresAt: 0, cachedAt: null };
    realActivityCache = { data: null, expiresAt: 0 };
}

function buildDataSourcesStatus(env = process.env) {
    const trim = (v) => (typeof v === 'string' ? v.trim() : '');
    const posthogKey = trim(env?.POSTHOG_REPORTING_API_KEY);
    const posthogProj = trim(env?.POSTHOG_REPORTING_PROJECT_ID);
    const srKey = trim(env?.SUPABASE_SECRET_KEY) || trim(env?.SUPABASE_SERVICE_ROLE_KEY);
    return {
        supabase: Boolean(trim(env?.NEXT_PUBLIC_SUPABASE_URL) && trim(env?.NEXT_PUBLIC_SUPABASE_ANON_KEY) && srKey),
        posthog: Boolean(posthogKey && /^\d+$/.test(posthogProj)),
        guidePosthog: Boolean(trim(env?.NEXT_PUBLIC_GUIDE_POSTHOG_KEY)),
        imap: Boolean(trim(env?.SUPPORT_REPORTING_IMAP_PASSWORD)),
        resend: Boolean(trim(env?.RESEND_BULK_API_KEY) || trim(env?.RESEND_API_KEY)),
        twilio: Boolean(trim(env?.TWILIO_ACCOUNT_SID) && trim(env?.TWILIO_AUTH_TOKEN) && trim(env?.TWILIO_PHONE_NUMBER)),
    };
}

const SYNTHETIC_USER_RE = /^(deleted-|postdeploy|probe|smoke|crest[_-]?cert|certpost|certmiss|reels_qa|trivia_canary|codex-|synthetic|e2e)/i;

function isSyntheticProfileRow(row) {
    if (!row || typeof row !== 'object') return true;
    if (row.is_horse === true) return true;
    const username = typeof row.username === 'string' ? row.username.trim() : '';
    if (username && SYNTHETIC_USER_RE.test(username)) return true;
    return false;
}

function safePromise(promise, fallback) {
    return Promise.resolve()
        .then(() => promise)
        .catch((err) => {
            console.warn('[auth-health-data] isolated query error:', err?.message || err);
            return fallback;
        });
}

async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    res.setHeader('Cache-Control', 'no-store');

    try {
        if (req.method !== 'GET') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
        const srKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
        if (!url || !anonKey || !srKey) {
            return res.status(500).json({ error: 'Server misconfigured (missing Supabase env)' });
        }

        // ── Gate ───────────────────────────────────────────────────────────
        // [2026-12-10] Constant-time compare (authorizedAlert). Was `===`.
        const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');
        const adm = createClient(url, srKey, { auth: { persistSession: false } });

        if (!hasAdminSecret && !req.adminSecondFactor?.userId) {
            const auth = req.headers.authorization;
            if (!auth?.startsWith('Bearer ')) {
                return res.status(401).json({ error: 'Auth token required' });
            }
            const sb = createClient(url, anonKey, { auth: { persistSession: false } });
            const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
            if (uErr || !userData?.user) {
                return res.status(401).json({ error: 'Invalid or expired token' });
            }
            const { data: profile } = await adm
                .from('profiles')
                .select('is_admin, role')
                .eq('id', userData.user.id)
                .maybeSingle();
            if (!isAuthorizedAdminProfile(profile)) {
                return res.status(403).json({ error: 'Forbidden - admin only' });
            }
        }

        // ── Data ───────────────────────────────────────────────────────────
        if (req.query.view === 'join-report') {
            const { from, through, club = '', player = '', before = '', cursor = '' } = req.query;
            const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
                && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
            if (!validDate(from) || !validDate(through) || through < from || Date.parse(through) - Date.parse(from) > 92 * 86400000
                || [club, player].some(s => typeof s !== 'string' || s.length > 80)
                || typeof before !== 'string' || typeof cursor !== 'string'
                || ((before || cursor) && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+]00:00)$/.test(before)
                    || !Number.isFinite(Date.parse(before)) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cursor)))) {
                return res.status(400).json({ error: 'Invalid Report Filters' });
            }
            const startedAt = Date.now();
            const { data, error } = await adm.rpc('club_join_report', {
                p_from: from, p_until: new Date(Date.parse(through) + 86400000).toISOString().slice(0, 10),
                p_club: club.trim(), p_search: player.trim(), p_before: before || null, p_cursor: cursor || null,
            });
            if (error || !Array.isArray(data?.rows)) return res.status(503).json({ error: 'Join Report Unavailable' });
            return res.status(200).json({ ...data, reportMs: Math.max(0, Date.now() - startedAt) });
        }
        const view = req.query.view === 'signup' ? 'signup' : 'auth';

        if (view === 'signup') {
            const section = req.query.section === 'core' || req.query.section === 'slow' ? req.query.section : 'all';
            const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
            const dataSources = buildDataSourcesStatus(process.env);

            const loadSharedRealActivity = async (includeRecent) => {
                const nowMs = Date.now();
                if (
                    !forceRefresh &&
                    realActivityCache.data &&
                    nowMs < realActivityCache.expiresAt &&
                    (!includeRecent || Array.isArray(realActivityCache.data.recentSignups))
                ) {
                    return realActivityCache.data;
                }
                if (typeof loadRealHumanSignupActivity !== 'function') return null;
                const fresh = await safePromise(
                    loadRealHumanSignupActivity(adm, { windowDays: 7, maxPages: 10, timeoutMs: 4500, includeRecent: true }),
                    null,
                );
                if (fresh?.available === true && fresh?.truncated === false) {
                    realActivityCache = { data: fresh, expiresAt: Date.now() + REAL_ACTIVITY_CACHE_TTL_MS };
                }
                return fresh;
            };

            const loadSlowBlock = async (existingActivity = null) => {
                const nowMs = Date.now();
                if (!forceRefresh && slowSignupCache.data && nowMs < slowSignupCache.expiresAt) {
                    return { ...slowSignupCache.data, slowCached: true, slowCachedAt: slowSignupCache.cachedAt };
                }
                const activity = existingActivity || await loadSharedRealActivity(false);
                const realNewAccounts = activity?.available === true && activity?.truncated === false && Number.isSafeInteger(activity?.realCounts?.new_users_7d)
                    ? activity.realCounts.new_users_7d
                    : null;
                const growthProviders = {
                    ...(typeof loadVenueInquiryReceipts === 'function'
                        ? { venueInquiries: (opts) => loadVenueInquiryReceipts({ ...opts, deadlineMs: 4500 }) }
                        : {}),
                    ...(realNewAccounts !== null ? { newAccounts: realNewAccounts } : {}),
                };
                const [growth, attribution, seoFunnel, joinDelivery] = await Promise.all([
                    safePromise(loadGrowthScorecard(adm, new Date(), growthProviders), null),
                    activity?.attribution
                        ? Promise.resolve(activity.attribution)
                        : (typeof loadRecentSignupAttribution === 'function'
                            ? safePromise(loadRecentSignupAttribution(adm, { timeoutMs: 4500, excludeExampleDomains: true }), { available: false, truncated: false, window_days: 7 })
                            : Promise.resolve(null)),
                    typeof loadSeoFunnelRollup === 'function'
                        ? safePromise(loadSeoFunnelRollup({ windowDays: 7, timeoutMs: 5500, bypassCache: forceRefresh }), { available: false, reason: 'fetch_error', window_days: 7, events: {}, stages: null, rates: null })
                        : Promise.resolve(null),
                    safePromise(Promise.resolve().then(async () => {
                        const [{ data, error }, operations] = await Promise.all([
                            adm.rpc('fn_join_delivery_health'),
                            safePromise(Promise.resolve().then(() => adm.rpc('club_join_operations')), null),
                        ]);
                        return error || !data ? null : { ...data, operations: operations?.data || null };
                    }), null),
                ]);
                const cachedAt = new Date().toISOString();
                const payload = { growth, attribution, seoFunnel, joinDelivery };
                // Never poison the 2-minute cache with failed/degraded blocks.
                const cacheable = Boolean(
                    joinDelivery?.operations && growth &&
                    (!attribution || attribution.available !== false) &&
                    (!seoFunnel || seoFunnel.available !== false || seoFunnel.reason === 'unconfigured')
                );
                if (cacheable) {
                    slowSignupCache = { data: payload, expiresAt: Date.now() + SLOW_CACHE_TTL_MS, cachedAt };
                }
                return { ...payload, slowCached: false, slowCachedAt: cachedAt };
            };

            if (section === 'slow') {
                const slow = await loadSlowBlock();
                return res.status(200).json({
                    section: 'slow',
                    generatedAt: new Date().toISOString(),
                    dataSources,
                    growth: slow.growth,
                    joinDelivery: slow.joinDelivery,
                    attribution: slow.attribution,
                    seoFunnel: slow.seoFunnel,
                    slowCached: slow.slowCached,
                    slowCachedAt: slow.slowCachedAt,
                });
            }

            const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const safeFunnelQuery = () => {
                try {
                    let q = adm.from('club_invite_funnel_events').select('invite_code, step, provider, utm_campaign, utm_content, session_hash, created_at');
                    if (typeof q?.gte === 'function') q = q.gte('created_at', sevenDaysAgo);
                    if (typeof q?.order === 'function') q = q.order('created_at', { ascending: false });
                    return safePromise(q.limit(2000), { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeOffersQuery = () => {
                try {
                    let q = adm.from('club_invite_chip_offers').select('status, email_sent_at, email_error, sms_sent_at, sms_error');
                    if (typeof q?.order === 'function') q = q.order('created_at', { ascending: false });
                    return safePromise(q.limit(2000), { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeRecentSignupsQuery = async () => {
                try {
                    let fq = adm
                        .from('profiles')
                        .select('id, username, display_name, phone_verified, email_verified, is_horse, social_profile_completed, total_hands_played, created_at');
                    if (typeof fq?.not === 'function') fq = fq.not('is_horse', 'is', true);
                    else if (typeof fq?.eq === 'function') fq = fq.eq('is_horse', false);
                    if (typeof fq?.order === 'function') fq = fq.order('created_at', { ascending: false });
                    return await safePromise(fq.limit(40), { data: [] });
                } catch {
                    return { data: [] };
                }
            };

            const safeOperatorAuditQuery = () => {
                try {
                    const q = adm
                        .from('admin_audit_log')
                        .select('id, admin_user_id, actor_role, action, target_id, details, created_at')
                        .in('target_type', ['club_invite_ticket_queue', 'step2_recovery', 'meta_lead_recovery'])
                        .order('created_at', { ascending: false })
                        .limit(25);
                    return safePromise(q, { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const cutoff7dIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const safeMetaLeadsQuery = async () => {
                try {
                    if (typeof adm.rpc === 'function') {
                        const rpcRes = await safePromise(adm.rpc('fn_lead_pipeline_7d_summary', { p_window_days: 7 }), null);
                        if (rpcRes && !rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object' && Number.isFinite(Number(rpcRes.data.total))) {
                            return { rpcSummary: rpcRes.data, data: [] };
                        }
                    }
                    const q = adm
                        .from('meta_lead_ads_intake')
                        .select('created_at, welcome_email_sent_at, followup_24h_email_id, followup_72h_email_id, matched_user_id, followups_cancelled_at, encrypted_prefill, offer_type')
                        .gte('created_at', cutoff7dIso)
                        .order('created_at', { ascending: false })
                        .limit(500);
                    return await safePromise(q, { data: [] });
                } catch {
                    return { data: [] };
                }
            };
            const safeSmsOtpLogsQuery = () => {
                try {
                    const q = adm
                        .from('sms_otp_send_log')
                        .select('outcome, provider_error_code, twilio_sid')
                        .gte('created_at', cutoff7dIso)
                        .limit(1000);
                    return safePromise(q, { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeSmsReceiptsQuery = () => {
                try {
                    const q = adm
                        .from('sms_delivery_receipts')
                        .select('sid, status, error_code')
                        .gte('created_at', cutoff7dIso)
                        .limit(1000);
                    return safePromise(q, { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeRetentionSummaryQuery = () => {
                try {
                    if (typeof adm.rpc !== 'function') return Promise.resolve({ data: null });
                    return safePromise(adm.rpc('fn_real_human_retention_summary', { p_window_days: 30 }), { data: null });
                } catch {
                    return Promise.resolve({ data: null });
                }
            };
            const safeClientAuthErrorsQuery = () => {
                try {
                    const q = adm
                        .from('client_crash_log')
                        .select('section, user_agent, created_at')
                        .eq('boundary', 'auth')
                        .gte('created_at', cutoff7dIso)
                        .order('created_at', { ascending: false })
                        .limit(500);
                    return safePromise(q, { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };

            // A deep link is an exact lookup under the normal admin gate.
            // A missing or malformed key must never fall back to a different player.
            const selectedTicket = req.query.ticket;
            if (selectedTicket !== undefined && (typeof selectedTicket !== 'string' ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selectedTicket))) {
                return res.status(400).json({ error: 'Invalid Ticket Link' });
            }
            const safeAdOfferSuiteQuery = async () => {
                try {
                    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
                    const [offersQ, settingsQ, unionQ, mapQ, preflightQ] = await Promise.all([
                        safePromise(
                            adm
                                .from('club_invite_promo_offers')
                                .select('user_id, offer_type, amount, status, hold_reason, ad_id, utm_campaign, carrier_type, email_bounce_reason, claimed_at, created_at')
                                .gte('created_at', since30d)
                                .order('created_at', { ascending: false })
                                .limit(500),
                            { data: [] },
                        ),
                        safePromise(
                            adm
                                .from('sp_digest_settings')
                                .select('key, value')
                                .in('key', [
                                    'kings_club_ad_offer_daily_cap',
                                    'kings_club_ad_offer_min_promo_wallet',
                                    'kings_club_ad_offer_paused_all',
                                    'kings_club_ad_offer_paused_chips25',
                                    'kings_club_ad_offer_paused_ticket35',
                                ]),
                            { data: [] },
                        ),
                        safePromise(
                            adm
                                .from('union_wallets')
                                .select('promo_wallet')
                                .eq('union_id', 'fade0000-0000-0000-0000-000000000001')
                                .maybeSingle(),
                            { data: null },
                        ),
                        safePromise(
                            adm
                                .from('club_invite_ad_offer_map')
                                .select('ad_or_campaign_id, offer_type, label, created_at')
                                .order('created_at', { ascending: false })
                                .limit(50),
                            { data: [] },
                        ),
                        safePromise(
                            adm.rpc('fn_kings_club_payout_preflight'),
                            { data: null },
                        ),
                    ]);
                    return {
                        offers: Array.isArray(offersQ?.data) ? offersQ.data : [],
                        settings: Array.isArray(settingsQ?.data) ? settingsQ.data : [],
                        promoWalletBalance: unionQ?.data?.promo_wallet != null ? Number(unionQ.data.promo_wallet) : null,
                        adOfferMap: Array.isArray(mapQ?.data) ? mapQ.data : [],
                        preflight: preflightQ?.data?.ok === true ? preflightQ.data : null,
                    };
                } catch {
                    return { offers: [], settings: [], promoWalletBalance: null, adOfferMap: [], preflight: null };
                }
            };

            const realActivityPromise = loadSharedRealActivity(true);
            const ticketQuery = adm.from('club_invite_ticket_queue').select('id, user_id, club_id, invite_code, username, display_name, phone_verified, club_joined, first_hand_played, auth_method, utm_source, utm_campaign, utm_content, risk_level, risk_flags, ticket_status, host_alert_sent_at, ticket_issued_at, reminder_sent_at, notes, offer_type, auto_payout_status, auto_payout_ticket_id, auto_payout_expires_at, created_at');
            const corePromises = [
                safePromise(adm.from('signup_health_view').select('*').maybeSingle(), { data: null, error: { message: 'Signup health view unavailable' } }),
                safePromise(adm.from('probe_heartbeats').select('id, probe_name, status, duration_ms, occurred_at').order('occurred_at', { ascending: false }).limit(20), { data: [] }),
                safePromise(adm.from('signup_errors').select('id, email, trigger_name, error_code, error_msg, occurred_at').order('occurred_at', { ascending: false }).limit(50), { data: [] }),
                safeOffersQuery(),
                selectedTicket ? ticketQuery.eq('id', selectedTicket).limit(1)
                    : safePromise(ticketQuery.order('created_at', { ascending: false }).limit(50), { data: [] }),
                safeFunnelQuery(),
                realActivityPromise,
                safeOperatorAuditQuery(),
                safeAdOfferSuiteQuery(),
                safeMetaLeadsQuery(),
                safeClientAuthErrorsQuery(),
                safeSmsOtpLogsQuery(),
                safeSmsReceiptsQuery(),
                safeRetentionSummaryQuery(),
            ];
            const [healthRes, heartbeatsRes, errorsRes, offersRes, ticketsRes, funnelRes, realActivity, auditRes, adOfferSuite, metaLeadsRes, clientAuthErrRes, smsLogsRes, smsReceiptsRes, retentionRes] = await Promise.all(corePromises);
            const slowBlock = section === 'all' ? await loadSlowBlock(realActivity) : null;

            const useCanonicalCounts = Boolean(
                realActivity?.available === true &&
                realActivity?.truncated === false &&
                realActivity?.realCounts
            );
            const mergedHealth = healthRes?.data
                ? {
                    ...healthRes.data,
                    ...(useCanonicalCounts ? {
                        new_users_15m: realActivity.realCounts.new_users_15m,
                        new_users_1h: realActivity.realCounts.new_users_1h,
                        new_users_24h: realActivity.realCounts.new_users_24h,
                        last_signup_at: realActivity.realCounts.last_signup_at || healthRes.data.last_signup_at || null,
                    } : {}),
                }
                : null;

            let recentSignups = Array.isArray(realActivity?.recentSignups) && realActivity.available
                ? realActivity.recentSignups
                : null;
            if (!recentSignups) {
                const fallbackProfilesRes = await safeRecentSignupsQuery();
                recentSignups = (Array.isArray(fallbackProfilesRes?.data) ? fallbackProfilesRes.data : [])
                    .filter((row) => !isSyntheticProfileRow(row))
                    .slice(0, 15)
                    .map((row) => ({
                        id: row.id || null,
                        username: row.username || null,
                        displayName: row.display_name || null,
                        authProvider: row.auth_provider || 'email',
                        phoneVerified: row.phone_verified === true,
                        emailVerified: row.email_verified === true,
                        emailStatus: row.email_verified === true ? 'verified' : 'unconfirmed',
                        profileCompleted: row.profile_completed === true || row.social_profile_completed === true,
                        totalHandsPlayed: Number(row.total_hands_played || 0),
                        createdAt: row.created_at || null,
                    }));
            }

            const offerRows = Array.isArray(offersRes?.data) ? offersRes.data : [];
            const kingsClubInvites = {
                total: offerRows.length,
                pending: offerRows.filter((r) => r.status === 'pending').length,
                claimed: offerRows.filter((r) => r.status === 'claimed').length,
                emails_sent: offerRows.filter((r) => Boolean(r.email_sent_at)).length,
                email_errors: offerRows.filter((r) => Boolean(r.email_error)).length,
                sms_sent: offerRows.filter((r) => Boolean(r.sms_sent_at)).length,
                sms_errors: offerRows.filter((r) => Boolean(r.sms_error) && r.sms_error !== 'no_phone').length,
            };
            if (selectedTicket && (ticketsRes?.error || !Array.isArray(ticketsRes?.data))) {
                return res.status(503).json({ error: 'Ticket Lookup Unavailable' });
            }
            const ticketRowsRaw = Array.isArray(ticketsRes?.data) ? ticketsRes.data : [];
            const promoOffersList = Array.isArray(adOfferSuite?.offers) ? adOfferSuite.offers : [];
            const promoOfferByUser = new Map();
            for (const o of promoOffersList) {
                if (o?.user_id && !promoOfferByUser.has(o.user_id)) promoOfferByUser.set(o.user_id, o);
            }
            const enrichUserIds = [...new Set([
                ...ticketRowsRaw.map((r) => r?.user_id).filter(Boolean),
                ...promoOffersList.map((o) => o?.user_id).filter(Boolean),
            ])].slice(0, 200);
            const profEnrichById = new Map();
            if (enrichUserIds.length > 0) {
                for (let i = 0; i < enrichUserIds.length; i += 50) {
                    const batch = enrichUserIds.slice(i, i + 50);
                    try {
                        const pq = adm.from('profiles').select('id, phone_verified, email_verified, total_hands_played');
                        if (typeof pq?.in === 'function') {
                            const profBatch = await safePromise(pq.in('id', batch), { data: [] });
                            for (const p of profBatch?.data || []) {
                                if (p?.id) profEnrichById.set(p.id, p);
                            }
                        }
                    } catch { /* non-blocking profile enrichment */ }
                }
            }
            const ticketRows = ticketRowsRaw.map((r) => {
                const p = profEnrichById.get(r.user_id);
                const o = promoOfferByUser.get(r.user_id);
                if (!p && !o) return r;
                return {
                    ...r,
                    ...(p ? {
                        email_verified: p.email_verified === true,
                        total_hands_played: Number(p.total_hands_played || 0),
                    } : {}),
                    ...(o ? {
                        email_bounce_reason: o.email_bounce_reason || null,
                        hold_reason: o.hold_reason || null,
                        carrier_type: o.carrier_type || null,
                    } : {}),
                };
            });

            const settingsMap = Object.fromEntries(
                (Array.isArray(adOfferSuite?.settings) ? adOfferSuite.settings : []).map((s) => [s.key, Number(s.value)])
            );
            const todayCentralStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
            let todayPaid = 0;
            let pendingPhone = 0;
            let pendingEmail = 0;
            let manualReview = 0;
            let autoIssuedTotal = 0;
            let expiredTotal = 0;
            let declinedTotal = 0;
            let declinedDuplicateDevice = 0;
            const roiMap = new Map();

            for (const o of promoOffersList) {
                const prof = profEnrichById.get(o.user_id);
                const hands = Number(prof?.total_hands_played || 0);
                if (o.status === 'auto_issued') {
                    autoIssuedTotal += 1;
                    if (o.claimed_at) {
                        const claimedDay = new Date(o.claimed_at).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
                        if (claimedDay === todayCentralStr) todayPaid += 1;
                    }
                } else if (o.status === 'manual_review') {
                    manualReview += 1;
                } else if (o.status === 'expired') {
                    expiredTotal += 1;
                } else if (o.status === 'declined') {
                    declinedTotal += 1;
                    if (['duplicate_device', 'duplicate_identity'].includes(String(o.hold_reason || '').toLowerCase())) {
                        declinedDuplicateDevice += 1;
                    }
                } else if (o.status === 'pending') {
                    if (prof && prof.phone_verified !== true) pendingPhone += 1;
                    else if (prof && prof.email_verified !== true) pendingEmail += 1;
                }

                const rKey = `${o.ad_id || o.utm_campaign || 'untagged'}|${o.offer_type || 'unknown'}`;
                if (!roiMap.has(rKey)) {
                    roiMap.set(rKey, {
                        key: rKey,
                        adOrCampaign: o.ad_id || o.utm_campaign || 'Direct / Untagged',
                        offerType: o.offer_type || 'unknown',
                        signups: 0,
                        autoPaid: 0,
                        played1Plus: 0,
                        played50Plus: 0,
                        promoChipsCost: 0,
                    });
                }
                const bucket = roiMap.get(rKey);
                bucket.signups += 1;
                if (o.status === 'auto_issued') {
                    bucket.autoPaid += 1;
                    bucket.promoChipsCost += Number(o.amount || 0);
                }
                if (hands >= 1) bucket.played1Plus += 1;
                if (hands >= 50) bucket.played50Plus += 1;
            }

            const adOfferHealth = {
                todayPaid,
                dailyCap: Number.isFinite(settingsMap.kings_club_ad_offer_daily_cap) ? settingsMap.kings_club_ad_offer_daily_cap : 50,
                minPromoWallet: Number.isFinite(settingsMap.kings_club_ad_offer_min_promo_wallet) ? settingsMap.kings_club_ad_offer_min_promo_wallet : 5000,
                promoWalletBalance: adOfferSuite?.promoWalletBalance ?? null,
                pausedAll: Number(settingsMap.kings_club_ad_offer_paused_all || 0) >= 1,
                pausedChips25: Number(settingsMap.kings_club_ad_offer_paused_chips25 || 0) >= 1,
                pausedTicket35: Number(settingsMap.kings_club_ad_offer_paused_ticket35 || 0) >= 1,
                pendingPhone,
                pendingEmail,
                manualReview,
                autoIssuedTotal,
                expiredTotal,
                declinedTotal,
                declinedDuplicateDevice,
                adOfferMap: Array.isArray(adOfferSuite?.adOfferMap) ? adOfferSuite.adOfferMap : [],
                preflight: adOfferSuite?.preflight
                    ? {
                        platformFrozen: adOfferSuite.preflight.platform_frozen === true,
                        breakHeldUnsettled: Number(adOfferSuite.preflight.break_held_unsettled || 0),
                        failedAwards24h: Number(adOfferSuite.preflight.failed_awards_24h || 0),
                        dailyCapUtilizationPct: Number(adOfferSuite.preflight.daily_cap_utilization_pct || 0),
                        reconcileCronStatus: adOfferSuite.preflight.reconcile_cron_status || null,
                        reconcileCronLastRunAt: adOfferSuite.preflight.reconcile_cron_last_run_at || null,
                    }
                    : null,
            };
            const adOfferRoi = [...roiMap.values()]
                .sort((a, b) => b.autoPaid - a.autoPaid || b.signups - a.signups)
                .slice(0, 20);
            const funnelRows = Array.isArray(funnelRes?.data) ? funnelRes.data : [];
            const byCampaign = {};
            const byProvider = {};
            const totals = { click: 0, view_step1: 0, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0, first_hand: 0 };
            const diagnostics = { oauth_blocked_iab: 0, oauth_cancelled: 0, oauth_error: 0, email_error: 0, step2_error: 0, route_b_match: 0, route_b_miss: 0, typo_autofix: 0 };
            for (const ev of funnelRows) {
                const st = ev?.step;
                if (st in totals) totals[st] += 1;
                if (st in diagnostics) diagnostics[st] += 1;
                const cKey = `${ev?.utm_campaign || 'direct'}|${ev?.utm_content || 'default'}`;
                if (!byCampaign[cKey]) {
                    byCampaign[cKey] = {
                        campaign: ev?.utm_campaign || 'direct',
                        content: ev?.utm_content || 'default',
                        click: 0, view_step1: 0, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0, first_hand: 0,
                    };
                }
                if (st in byCampaign[cKey]) byCampaign[cKey][st] += 1;
                if (ev?.provider) {
                    const pKey = String(ev.provider);
                    if (!byProvider[pKey]) byProvider[pKey] = { provider: pKey, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0, first_hand: 0 };
                    if (st in byProvider[pKey]) byProvider[pKey][st] += 1;
                }
            }
            const [funnelHealth, adIdLeaderboard] = await Promise.all([
                typeof evaluateSilentFunnelHealth === 'function'
                    ? safePromise(evaluateSilentFunnelHealth(adm), null)
                    : Promise.resolve(null),
                typeof buildAdIdRoiLeaderboard === 'function'
                    ? safePromise(buildAdIdRoiLeaderboard(adm, { windowDays: 14 }), [])
                    : Promise.resolve([]),
            ]);
            const kingsClubAdFunnel = {
                windowDays: 7,
                totals,
                diagnostics,
                health: funnelHealth,
                adIdLeaderboard: Array.isArray(adIdLeaderboard) ? adIdLeaderboard : [],
                campaigns: Object.values(byCampaign).sort((a, b) => b.signup_completed - a.signup_completed || b.click - a.click).slice(0, 20),
                providers: Object.values(byProvider).sort((a, b) => b.signup_completed - a.signup_completed),
                byBrowser: typeof summarizeFunnelByBrowser === 'function' ? summarizeFunnelByBrowser(funnelRows) : [],
            };
            const rawView24h = Number(healthRes?.data?.new_users_24h || 0);
            const real24h = useCanonicalCounts ? Number(realActivity.realCounts.new_users_24h || 0) : rawView24h;
            const viewExcluded24h = useCanonicalCounts ? Math.max(0, rawView24h - real24h) : 0;
            const filteredSynthetic24h = useCanonicalCounts
                ? Math.max(viewExcluded24h, Number(realActivity.realCounts.excluded24h || 0))
                : 0;
            const signupTrend = useCanonicalCounts
                ? {
                    dailySeries: Array.isArray(realActivity.dailySeries) ? realActivity.dailySeries : [],
                    deltas: realActivity.deltas || null,
                    filteredSynthetic24h,
                    filteredSynthetic7d: Number(realActivity.realCounts.excluded7d || 0),
                }
                : null;

            const basePayload = {
                section,
                health: mergedHealth,
                heartbeats: typeof filterActiveProbeHeartbeats === 'function'
                    ? filterActiveProbeHeartbeats(Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : [])
                    : (Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : []),
                errors: Array.isArray(errorsRes?.data) ? errorsRes.data : [],
                error: healthRes?.error?.message || null,
                generatedAt: new Date().toISOString(),
                dataSources,
                recentSignups,
                providerCompletionMatrix: Array.isArray(realActivity?.providerCompletionMatrix) ? realActivity.providerCompletionMatrix : [],
                recentOperatorActions: Array.isArray(auditRes?.data) ? auditRes.data : [],
                signupTrend,
                kingsClubInvites,
                kingsClubTickets: ticketRows,
                adOfferHealth,
                adOfferRoi,
                selectedTicket: selectedTicket || null,
                kingsClubAdFunnel,
                metaLeadPipeline: metaLeadsRes?.rpcSummary
                    || (typeof summarizeMetaLeadPipeline === 'function'
                        ? summarizeMetaLeadPipeline(Array.isArray(metaLeadsRes?.data) ? metaLeadsRes.data : [])
                        : null),
                clientAuthErrors: typeof summarizeClientAuthErrors === 'function'
                    ? summarizeClientAuthErrors(Array.isArray(clientAuthErrRes?.data) ? clientAuthErrRes.data : [])
                    : null,
                smsOtpDelivery: typeof summarizeSmsOtpDelivery === 'function'
                    ? summarizeSmsOtpDelivery(
                        Array.isArray(smsLogsRes?.data) ? smsLogsRes.data : [],
                        Array.isArray(smsReceiptsRes?.data) ? smsReceiptsRes.data : [],
                    )
                    : null,
                retentionSummary: retentionRes?.data && typeof retentionRes.data === 'object' ? retentionRes.data : null,
            };
            if (slowBlock) {
                basePayload.growth = slowBlock.growth;
                basePayload.joinDelivery = slowBlock.joinDelivery;
                basePayload.attribution = slowBlock.attribution;
                basePayload.seoFunnel = slowBlock.seoFunnel;
                basePayload.slowCached = slowBlock.slowCached;
                basePayload.slowCachedAt = slowBlock.slowCachedAt;
            }
            return res.status(200).json(basePayload);
        }

        const [healthRes, heartbeatsRes] = await Promise.all([
            safePromise(adm.from('auth_health_view').select('*').maybeSingle(), { data: null, error: { message: 'Auth health view unavailable' } }),
            safePromise(adm.from('probe_heartbeats').select('id, probe_name, status, duration_ms, occurred_at').order('occurred_at', { ascending: false }).limit(40), { data: [] }),
        ]);
        return res.status(200).json({
            health: healthRes?.data || null,
            heartbeats: typeof filterActiveProbeHeartbeats === 'function'
                ? filterActiveProbeHeartbeats(Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : [])
                : (Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : []),
            error: healthRes?.error?.message || null,
            generatedAt: new Date().toISOString(),
            dataSources: buildDataSourcesStatus(process.env),
        });
    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[auth-health-data] error:', err);
        if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
    }
}

export default withAdminSecondFactor(handler);
