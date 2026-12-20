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
import { loadRecentSignupAttribution } from '../../../src/lib/acquisition/attributionSummary.mjs';
import { loadSeoFunnelRollup } from '../../../src/lib/acquisition/seoFunnelRollup.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';

export const config = { maxDuration: 30 };

const SLOW_CACHE_TTL_MS = 2 * 60 * 1000;
let slowSignupCache = { data: null, expiresAt: 0, cachedAt: null };

export function resetSignupHealthCacheForTest() {
    slowSignupCache = { data: null, expiresAt: 0, cachedAt: null };
}

function buildDataSourcesStatus(env = process.env) {
    const trim = (v) => (typeof v === 'string' ? v.trim() : '');
    const posthogKey = trim(env?.POSTHOG_REPORTING_API_KEY);
    const posthogProj = trim(env?.POSTHOG_REPORTING_PROJECT_ID);
    return {
        supabase: Boolean(trim(env?.NEXT_PUBLIC_SUPABASE_URL) && trim(env?.NEXT_PUBLIC_SUPABASE_ANON_KEY) && trim(env?.SUPABASE_SERVICE_ROLE_KEY)),
        posthog: Boolean(posthogKey && /^\d+$/.test(posthogProj)),
        guidePosthog: Boolean(trim(env?.NEXT_PUBLIC_GUIDE_POSTHOG_KEY)),
        imap: Boolean(trim(env?.SUPPORT_REPORTING_IMAP_PASSWORD)),
        resend: Boolean(trim(env?.RESEND_BULK_API_KEY) || trim(env?.RESEND_API_KEY)),
        twilio: Boolean(trim(env?.TWILIO_ACCOUNT_SID) && trim(env?.TWILIO_AUTH_TOKEN) && trim(env?.TWILIO_PHONE_NUMBER)),
    };
}

const SYNTHETIC_EMAIL_RE = /(@example\.(invalid|com|org|net)$|^(postdeploy|probe|smoke|crest[_-]?cert|synthetic|e2e)|\+probe@)/i;
const SYNTHETIC_USER_RE = /^(postdeploy|probe|smoke|crest[_-]?cert|synthetic|e2e)/i;

function isSyntheticProfileRow(row) {
    if (!row || typeof row !== 'object') return true;
    if (row.is_horse === true) return true;
    const email = typeof row.email === 'string' ? row.email.trim() : '';
    const username = typeof row.username === 'string' ? row.username.trim() : '';
    if (email && SYNTHETIC_EMAIL_RE.test(email)) return true;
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
        const srKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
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
        const view = req.query.view === 'signup' ? 'signup' : 'auth';

        if (view === 'signup') {
            const section = req.query.section === 'core' || req.query.section === 'slow' ? req.query.section : 'all';
            const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
            const dataSources = buildDataSourcesStatus(process.env);

            const loadSlowBlock = async () => {
                const nowMs = Date.now();
                if (!forceRefresh && slowSignupCache.data && nowMs < slowSignupCache.expiresAt) {
                    return { ...slowSignupCache.data, slowCached: true, slowCachedAt: slowSignupCache.cachedAt };
                }
                const growthProviders = typeof loadVenueInquiryReceipts === 'function'
                    ? { venueInquiries: (opts) => loadVenueInquiryReceipts({ ...opts, deadlineMs: 4500 }) }
                    : {};
                const [growth, attribution, seoFunnel] = await Promise.all([
                    safePromise(loadGrowthScorecard(adm, new Date(), growthProviders), null),
                    typeof loadRecentSignupAttribution === 'function'
                        ? safePromise(loadRecentSignupAttribution(adm, { timeoutMs: 4500 }), { available: false, truncated: false, window_days: 7 })
                        : Promise.resolve(null),
                    typeof loadSeoFunnelRollup === 'function'
                        ? safePromise(loadSeoFunnelRollup({ windowDays: 7, timeoutMs: 5500 }), { available: false, reason: 'fetch_error', window_days: 7, events: {}, stages: null, rates: null })
                        : Promise.resolve(null),
                ]);
                const cachedAt = new Date().toISOString();
                const payload = { growth, attribution, seoFunnel };
                slowSignupCache = { data: payload, expiresAt: Date.now() + SLOW_CACHE_TTL_MS, cachedAt };
                return { ...payload, slowCached: false, slowCachedAt: cachedAt };
            };

            if (section === 'slow') {
                const slow = await loadSlowBlock();
                return res.status(200).json({
                    section: 'slow',
                    generatedAt: new Date().toISOString(),
                    dataSources,
                    growth: slow.growth,
                    attribution: slow.attribution,
                    seoFunnel: slow.seoFunnel,
                    slowCached: slow.slowCached,
                    slowCachedAt: slow.slowCachedAt,
                });
            }

            const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const safeFunnelQuery = () => {
                try {
                    let q = adm.from('club_invite_funnel_events').select('invite_code, step, provider, utm_campaign, utm_content, created_at');
                    if (typeof q?.gte === 'function') q = q.gte('created_at', sevenDaysAgo);
                    if (typeof q?.order === 'function') q = q.order('created_at', { ascending: false });
                    return safePromise(q.limit(2000), { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeOffersQuery = () => {
                try {
                    let q = adm.from('club_invite_chip_offers').select('status, email_sent_at, email_error, sms_sent_at');
                    if (typeof q?.order === 'function') q = q.order('created_at', { ascending: false });
                    return safePromise(q.limit(2000), { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };
            const safeRecentSignupsQuery = () => {
                try {
                    let q = adm
                        .from('profiles')
                        .select('id, username, full_name, display_name, email, phone_verified, email_verified, is_horse, onboarding_complete, referred_by, created_at');
                    if (typeof q?.eq === 'function') q = q.eq('is_horse', false);
                    if (typeof q?.order === 'function') q = q.order('created_at', { ascending: false });
                    return safePromise(q.limit(40), { data: [] });
                } catch {
                    return Promise.resolve({ data: [] });
                }
            };

            const corePromises = [
                safePromise(adm.from('signup_health_view').select('*').maybeSingle(), { data: null, error: { message: 'Signup health view unavailable' } }),
                safePromise(adm.from('probe_heartbeats').select('id, probe_name, status, duration_ms, occurred_at').order('occurred_at', { ascending: false }).limit(20), { data: [] }),
                safePromise(adm.from('signup_errors').select('id, email, trigger_name, error_code, error_msg, occurred_at').order('occurred_at', { ascending: false }).limit(50), { data: [] }),
                safeOffersQuery(),
                safePromise(adm.from('club_invite_ticket_queue').select('id, user_id, club_id, invite_code, username, display_name, phone_verified, club_joined, first_hand_played, auth_method, utm_source, utm_campaign, utm_content, risk_level, risk_flags, ticket_status, host_alert_sent_at, ticket_issued_at, reminder_sent_at, notes, created_at').order('created_at', { ascending: false }).limit(50), { data: [] }),
                safeFunnelQuery(),
                safeRecentSignupsQuery(),
            ];
            const slowPromise = section === 'all' ? loadSlowBlock() : Promise.resolve(null);
            const [healthRes, heartbeatsRes, errorsRes, offersRes, ticketsRes, funnelRes, recentProfilesRes, slowBlock] = await Promise.all([
                ...corePromises,
                slowPromise,
            ]);

            const offerRows = Array.isArray(offersRes?.data) ? offersRes.data : [];
            const kingsClubInvites = {
                total: offerRows.length,
                pending: offerRows.filter((r) => r.status === 'pending').length,
                claimed: offerRows.filter((r) => r.status === 'claimed').length,
                emails_sent: offerRows.filter((r) => Boolean(r.email_sent_at)).length,
                email_errors: offerRows.filter((r) => Boolean(r.email_error)).length,
                sms_sent: offerRows.filter((r) => Boolean(r.sms_sent_at)).length,
            };
            const ticketRows = Array.isArray(ticketsRes?.data) ? ticketsRes.data : [];
            const recentSignups = (Array.isArray(recentProfilesRes?.data) ? recentProfilesRes.data : [])
                .filter((row) => !isSyntheticProfileRow(row))
                .slice(0, 15)
                .map((row) => {
                    const rawEmail = typeof row.email === 'string' ? row.email.trim() : '';
                    const atIdx = rawEmail.lastIndexOf('@');
                    const emailDomain = atIdx > 0 ? rawEmail.slice(atIdx + 1).toLowerCase() : null;
                    return {
                        id: row.id || null,
                        username: row.username || null,
                        displayName: row.display_name || row.full_name || null,
                        emailDomain,
                        phoneVerified: row.phone_verified === true,
                        emailVerified: row.email_verified === true,
                        onboardingComplete: row.onboarding_complete === true,
                        referredBy: row.referred_by || null,
                        createdAt: row.created_at || null,
                    };
                });
            const funnelRows = Array.isArray(funnelRes?.data) ? funnelRes.data : [];
            const byCampaign = {};
            const byProvider = {};
            const totals = { click: 0, view_step1: 0, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0, first_hand: 0 };
            for (const ev of funnelRows) {
                const st = ev?.step;
                if (st in totals) totals[st] += 1;
                const cKey = `${ev?.utm_campaign || 'direct'}|${ev?.utm_content || 'default'}`;
                if (!byCampaign[cKey]) {
                    byCampaign[cKey] = {
                        campaign: ev?.utm_campaign || 'direct',
                        content: ev?.utm_content || 'default',
                        click: 0, view_step1: 0, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0,
                    };
                }
                if (st in byCampaign[cKey]) byCampaign[cKey][st] += 1;
                if (ev?.provider) {
                    const pKey = String(ev.provider);
                    if (!byProvider[pKey]) byProvider[pKey] = { provider: pKey, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0 };
                    if (st in byProvider[pKey]) byProvider[pKey][st] += 1;
                }
            }
            const kingsClubAdFunnel = {
                windowDays: 7,
                totals,
                campaigns: Object.values(byCampaign).sort((a, b) => b.signup_completed - a.signup_completed || b.click - a.click).slice(0, 20),
                providers: Object.values(byProvider).sort((a, b) => b.signup_completed - a.signup_completed),
            };
            const basePayload = {
                section,
                health: healthRes?.data || null,
                heartbeats: Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : [],
                errors: Array.isArray(errorsRes?.data) ? errorsRes.data : [],
                error: healthRes?.error?.message || null,
                generatedAt: new Date().toISOString(),
                dataSources,
                recentSignups,
                kingsClubInvites,
                kingsClubTickets: ticketRows,
                kingsClubAdFunnel,
            };
            if (slowBlock) {
                basePayload.growth = slowBlock.growth;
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
            heartbeats: Array.isArray(heartbeatsRes?.data) ? heartbeatsRes.data : [],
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
