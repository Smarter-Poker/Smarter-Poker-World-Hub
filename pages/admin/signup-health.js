/**
 * /admin/signup-health — Live signup status dashboard
 * ═══════════════════════════════════════════════════════════════════════════
 * Server-rendered page for operators. Reads:
 *   - public.signup_health_view (real signups, probe runs, errors)
 *   - public.probe_heartbeats (last 20 probe runs across all probes)
 *   - public.signup_errors (last 50 unforwarded + recent forwarded)
 *
 * Auth: requires ADMIN_ROUTE_SECRET via x-admin-secret OR a Bearer token
 * for an authenticated user with profiles.is_admin = true. Defense in
 * depth — middleware also gates /api/admin paths.
 *
 * Why this exists: when an alert fires at 3am, the on-call should be
 * able to load this page in their browser and see WHAT IS HAPPENING
 * instead of having to ssh into Supabase and write SQL. Replaces the
 * "I have to query the DB to see what's going on" workflow.
 *
 * Authenticated operators can act on tickets and failed join receipts.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import JoinExplorer from '../../src/components/admin/JoinExplorer';
import GrowthScorecard from '../../src/components/admin/GrowthScorecard';
import { loadGrowthScorecard } from '../../src/lib/acquisition/growthScorecard.mjs';
import { loadRecentSignupAttribution, loadRealHumanSignupActivity } from '../../src/lib/acquisition/attributionSummary.mjs';
import { loadSeoFunnelRollup } from '../../src/lib/acquisition/seoFunnelRollup.mjs';
import { evaluateSilentFunnelHealth } from '../../src/lib/acquisition/ticketQueueReconcile.mjs';
import { buildAdIdRoiLeaderboard } from '../../src/lib/meta/adCreativeRoi.mjs';
import {
    summarizeMetaLeadPipeline,
    summarizeClientAuthErrors,
    summarizeSmsOtpDelivery,
    summarizeFunnelByBrowser,
    buildCampaignFunnelCsv,
    filterActiveProbeHeartbeats,
} from '../../src/lib/acquisition/metaLeadPipelineSummary.mjs';
import {
    computeVariantSignificance,
    evaluateAuthProviderReadiness,
} from '../../src/lib/acquisition/abSignificance.mjs';
import { authorizedAlert } from '../../src/lib/operationalAlerts.mjs';
import WelcomeFlowCard from '../../src/components/admin/WelcomeFlowCard';

/**
 * [2026-07-25] REACHABILITY FIX — same as /admin/auth-health: browsers never
 * send Bearer headers on page navigations, so the old SSR gate redirect-
 * looped every human admin through /auth/login forever. The x-admin-secret
 * curl path keeps SSR data; browsers get a client-mode shell that calls
 * /api/admin/auth-health-data?view=signup with the localStorage token.
 */
function buildSignupDataSources(env = process.env) {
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

const SYNTHETIC_PROFILE_USER_RE = /^(postdeploy|probe|smoke|crest[_-]?cert|synthetic|e2e)/i;

function isSyntheticProfileRow(row) {
    if (!row || typeof row !== 'object') return true;
    if (row.is_horse === true) return true;
    const username = typeof row.username === 'string' ? row.username.trim() : '';
    if (username && SYNTHETIC_PROFILE_USER_RE.test(username)) return true;
    return false;
}

export async function getServerSideProps({ req, res }) {
    const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');
    const googleOneTapConfigured = Boolean(
        typeof process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID === 'string' &&
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID.trim().length > 0
    );

    if (!hasAdminSecret) {
        return { props: { clientMode: true, googleOneTapConfigured } };
    }

    // ── Fetch the dashboard data ──
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const srKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !srKey) {
        return { props: { error: 'Server misconfigured', googleOneTapConfigured } };
    }
    const adm = createClient(url, srKey, { auth: { persistSession: false } });

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const safeFunnelQuery = () => {
        try {
            const q = adm.from('club_invite_funnel_events').select('invite_code, step, provider, utm_campaign, utm_content, session_hash, created_at');
            const filtered = typeof q?.gte === 'function' ? q.gte('created_at', sevenDaysAgo) : q;
            return Promise.resolve(filtered.limit(2000)).catch(() => ({ data: [] }));
        } catch {
            return Promise.resolve({ data: [] });
        }
    };
    const safeRecentProfilesQuery = async () => {
        try {
            let fq = adm.from('profiles').select('id, username, display_name, phone_verified, email_verified, is_horse, social_profile_completed, total_hands_played, created_at');
            if (typeof fq?.eq === 'function') fq = fq.eq('is_horse', false);
            if (typeof fq?.order === 'function') fq = fq.order('created_at', { ascending: false });
            return await Promise.resolve(fq.limit(40)).catch(() => ({ data: [] }));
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
            return Promise.resolve(q).catch(() => ({ data: [] }));
        } catch {
            return Promise.resolve({ data: [] });
        }
    };
    const ssrCutoff7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const safeMetaLeadsQuery = async () => {
        try {
            if (typeof adm.rpc === 'function') {
                const rpcRes = await Promise.resolve(adm.rpc('fn_lead_pipeline_7d_summary', { p_window_days: 7 })).catch(() => null);
                if (rpcRes && !rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object' && Number.isFinite(Number(rpcRes.data.total))) {
                    return { rpcSummary: rpcRes.data, data: [] };
                }
            }
            const q = adm
                .from('meta_lead_ads_intake')
                .select('created_at, welcome_email_sent_at, followup_24h_email_id, followup_72h_email_id, matched_user_id, followups_cancelled_at, encrypted_prefill, offer_type')
                .gte('created_at', ssrCutoff7d)
                .order('created_at', { ascending: false })
                .limit(500);
            return await Promise.resolve(q).catch(() => ({ data: [] }));
        } catch {
            return { data: [] };
        }
    };
    const safeSmsOtpLogsQuery = () => {
        try {
            const q = adm
                .from('sms_otp_send_log')
                .select('outcome, provider_error_code, twilio_sid')
                .gte('created_at', ssrCutoff7d)
                .limit(1000);
            return Promise.resolve(q).catch(() => ({ data: [] }));
        } catch {
            return Promise.resolve({ data: [] });
        }
    };
    const safeSmsReceiptsQuery = () => {
        try {
            const q = adm
                .from('sms_delivery_receipts')
                .select('sid, status, error_code')
                .gte('created_at', ssrCutoff7d)
                .limit(1000);
            return Promise.resolve(q).catch(() => ({ data: [] }));
        } catch {
            return Promise.resolve({ data: [] });
        }
    };
    const safeRetentionSummaryQuery = () => {
        try {
            if (typeof adm.rpc !== 'function') return Promise.resolve({ data: null });
            return Promise.resolve(adm.rpc('fn_real_human_retention_summary', { p_window_days: 30 })).catch(() => ({ data: null }));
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
                .gte('created_at', ssrCutoff7d)
                .order('created_at', { ascending: false })
                .limit(500);
            return Promise.resolve(q).catch(() => ({ data: [] }));
        } catch {
            return Promise.resolve({ data: [] });
        }
    };
    const realActivityPromise = typeof loadRealHumanSignupActivity === 'function'
        ? Promise.resolve().then(() => loadRealHumanSignupActivity(adm, { windowDays: 7, maxPages: 10, timeoutMs: 4500, includeRecent: true })).catch(() => null)
        : Promise.resolve(null);
    const [healthRes, heartbeatsRes, errorsRes, realActivity, seoFunnel, offersRes, ticketsRes, funnelRes, auditRes, metaLeadsRes, clientAuthErrRes, smsLogsRes, smsReceiptsRes, retentionRes] = await Promise.all([
        adm.from('signup_health_view').select('*').maybeSingle(),
        adm.from('probe_heartbeats').select('id, probe_name, status, duration_ms, occurred_at').order('occurred_at', { ascending: false }).limit(20),
        adm.from('signup_errors').select('id, email, trigger_name, error_code, error_msg, occurred_at').order('occurred_at', { ascending: false }).limit(50),
        realActivityPromise,
        (typeof loadSeoFunnelRollup === 'function'
            ? Promise.resolve().then(() => loadSeoFunnelRollup({ windowDays: 7, timeoutMs: 6500 }))
            : Promise.resolve({ available: false, reason: 'unconfigured', window_days: 7, events: {}, stages: null, rates: null }))
            .catch(() => ({ available: false, reason: 'fetch_error', window_days: 7, events: {}, stages: null, rates: null })),
        adm.from('club_invite_chip_offers').select('status, email_sent_at, email_error, sms_sent_at, sms_error').limit(500).then((r) => r, () => ({ data: [] })),
        Promise.resolve(adm.from('club_invite_ticket_queue').select('id, user_id, club_id, invite_code, username, display_name, phone_verified, club_joined, first_hand_played, auth_method, utm_source, utm_campaign, utm_content, risk_level, risk_flags, ticket_status, host_alert_sent_at, ticket_issued_at, reminder_sent_at, notes, offer_type, auto_payout_status, auto_payout_ticket_id, auto_payout_expires_at, created_at').order('created_at', { ascending: false }).limit(50)).catch(() => ({ data: [] })),
        safeFunnelQuery(),
        safeOperatorAuditQuery(),
        safeMetaLeadsQuery(),
        safeClientAuthErrorsQuery(),
        safeSmsOtpLogsQuery(),
        safeSmsReceiptsQuery(),
        safeRetentionSummaryQuery(),
    ]);
    const useCanonicalCounts = Boolean(realActivity?.available === true && realActivity?.truncated === false && realActivity?.realCounts);
    const realNewAccounts = useCanonicalCounts && Number.isSafeInteger(realActivity.realCounts.new_users_7d)
        ? realActivity.realCounts.new_users_7d
        : null;
    const [growth, attribution] = await Promise.all([
        realNewAccounts !== null
            ? loadGrowthScorecard(adm, new Date(), { newAccounts: realNewAccounts })
            : loadGrowthScorecard(adm),
        realActivity?.attribution ? Promise.resolve(realActivity.attribution) : loadRecentSignupAttribution(adm),
    ]);
    const mergedHealth = healthRes.data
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
    const kingsClubTickets = Array.isArray(ticketsRes?.data) ? ticketsRes.data : [];
    const [ssrFunnelHealth, ssrAdIdLeaderboard] = await Promise.all([
        typeof evaluateSilentFunnelHealth === 'function'
            ? Promise.resolve().then(() => evaluateSilentFunnelHealth(adm)).catch(() => null)
            : Promise.resolve(null),
        typeof buildAdIdRoiLeaderboard === 'function'
            ? Promise.resolve().then(() => buildAdIdRoiLeaderboard(adm, { windowDays: 14 })).catch(() => [])
            : Promise.resolve([]),
    ]);
    const kingsClubAdFunnel = {
        ...aggregateKingsClubFunnel(Array.isArray(funnelRes?.data) ? funnelRes.data : []),
        health: ssrFunnelHealth,
        adIdLeaderboard: Array.isArray(ssrAdIdLeaderboard) ? ssrAdIdLeaderboard : [],
    };
    let recentSignups = Array.isArray(realActivity?.recentSignups) && realActivity.available
        ? realActivity.recentSignups
        : null;
    if (!recentSignups) {
        const recentProfilesRes = await safeRecentProfilesQuery();
        recentSignups = (Array.isArray(recentProfilesRes?.data) ? recentProfilesRes.data : [])
            .filter((row) => !isSyntheticProfileRow(row))
            .slice(0, 15)
            .map((row) => ({
                id: row.id || null,
                username: row.username || null,
                displayName: row.display_name || null,
                authProvider: row.auth_provider || 'email',
                phoneVerified: row.phone_verified === true,
                emailVerified: row.email_verified === true,
                profileCompleted: row.profile_completed === true || row.social_profile_completed === true,
                totalHandsPlayed: Number(row.total_hands_played || 0),
                createdAt: row.created_at || null,
            }));
    }

    const rawView24h = Number(healthRes?.data?.new_users_24h || 0);
    const real24h = useCanonicalCounts ? Number(realActivity.realCounts.new_users_24h || 0) : rawView24h;
    const filteredSynthetic24h = useCanonicalCounts
        ? Math.max(Math.max(0, rawView24h - real24h), Number(realActivity.realCounts.excluded24h || 0))
        : 0;
    const signupTrend = useCanonicalCounts
        ? {
            dailySeries: Array.isArray(realActivity.dailySeries) ? realActivity.dailySeries : [],
            deltas: realActivity.deltas || null,
            filteredSynthetic24h,
            filteredSynthetic7d: Number(realActivity.realCounts.excluded7d || 0),
        }
        : null;

    return {
        props: {
            health: mergedHealth,
            heartbeats: typeof filterActiveProbeHeartbeats === 'function'
                ? filterActiveProbeHeartbeats(heartbeatsRes.data || [])
                : (heartbeatsRes.data || []),
            errors: errorsRes.data || [],
            error: healthRes.error?.message || null,
            generatedAt: new Date().toISOString(),
            dataSources: buildSignupDataSources(process.env),
            recentSignups,
            providerCompletionMatrix: Array.isArray(realActivity?.providerCompletionMatrix) ? realActivity.providerCompletionMatrix : [],
            recentOperatorActions: Array.isArray(auditRes?.data) ? auditRes.data : [],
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
            signupTrend,
            growth,
            attribution,
            seoFunnel,
            kingsClubInvites,
            kingsClubTickets,
            kingsClubAdFunnel,
            googleOneTapConfigured,
        },
    };
}

function aggregateKingsClubFunnel(funnelRows) {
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
    return {
        windowDays: 7,
        totals,
        diagnostics,
        campaigns: Object.values(byCampaign).sort((a, b) => b.signup_completed - a.signup_completed || b.click - a.click).slice(0, 20),
        providers: Object.values(byProvider).sort((a, b) => b.signup_completed - a.signup_completed),
        byBrowser: typeof summarizeFunnelByBrowser === 'function' ? summarizeFunnelByBrowser(funnelRows) : [],
    };
}

function statusBadge(status) {
    const colors = { ok: '#1d4ed8', warn: '#713f12', degraded: '#991b1b', failed: '#991b1b', partial: '#78350f', skipped: '#475569' };
    return (
        <span style={{
            background: colors[status] || '#6b7280',
            color: '#fff',
            padding: '2px 10px',
            borderRadius: 12,
            fontSize: 12,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        }}>
            {status}
        </span>
    );
}

function fmtAge(iso, nowMs = null) {
    if (!iso) return '-';
    const ts = new Date(iso).getTime();
    if (!Number.isFinite(ts)) return '-';
    const refMs = Number.isFinite(nowMs) ? nowMs : Date.now();
    const ms = refMs - ts;
    if (ms < 0) return '0s ago';
    if (ms < 60_000) return Math.round(ms / 1000) + 's ago';
    if (ms < 3600_000) return Math.round(ms / 60_000) + 'm ago';
    if (ms < 86400_000) return Math.round(ms / 3600_000) + 'h ago';
    return Math.round(ms / 86400_000) + 'd ago';
}

function decodeJwtExpMs(token) {
    try {
        const parts = String(token || '').split('.');
        if (parts.length < 2) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const json = typeof atob === 'function' ? atob(base64) : '';
        const payload = JSON.parse(json || '{}');
        return Number.isFinite(payload?.exp) ? payload.exp * 1000 : null;
    } catch (_e) {
        return null;
    }
}

function readLocalAccessToken() {
    try {
        return JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || null;
    } catch (_e) {
        return null;
    }
}

async function resolveFreshAccessToken(forceRefresh = false) {
    const localToken = readLocalAccessToken();
    const expMs = localToken ? decodeJwtExpMs(localToken) : null;
    const isFresh = Boolean(localToken && (!expMs || expMs - Date.now() > 60_000));
    if (!forceRefresh && isFresh) return localToken;
    try {
        const mod = await import('../../src/lib/supabase');
        const sb = mod?.supabase;
        if (sb?.auth) {
            if (forceRefresh && typeof sb.auth.refreshSession === 'function') {
                const { data } = await sb.auth.refreshSession();
                if (data?.session?.access_token) return data.session.access_token;
            }
            if (typeof sb.auth.getSession === 'function') {
                const { data } = await sb.auth.getSession();
                const tok = data?.session?.access_token || null;
                const tokExp = tok ? decodeJwtExpMs(tok) : null;
                if (tok && (!tokExp || tokExp - Date.now() > 30_000)) return tok;
            }
            if (typeof sb.auth.refreshSession === 'function') {
                const { data } = await sb.auth.refreshSession();
                if (data?.session?.access_token) return data.session.access_token;
            }
        }
    } catch (_e) {
        /* fallback to null on refresh error */
    }
    return forceRefresh ? null : localToken;
}

function ticketQueryParam() {
    const params = new URLSearchParams(window.location.search);
    return params.has('ticket') ? '?ticket=' + encodeURIComponent(params.get('ticket')) : '';
}

async function clearStaleAuthAndRedirect(targetPath) {
    try {
        const mod = await import('../../src/lib/supabase');
        if (mod?.supabase?.auth?.signOut) {
            await mod.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        }
    } catch (_e) { /* non-blocking */ }
    try {
        localStorage.removeItem('smarter-poker-auth');
        localStorage.removeItem('sp-cached-header-user');
    } catch (_e) { /* non-blocking */ }
    const hash = typeof window !== 'undefined' && window.location?.hash ? window.location.hash : '';
    const fullTarget = `${targetPath}${ticketQueryParam()}${hash}`;
    window.location.replace('/auth/login?authError=no_session&redirect=' + encodeURIComponent(fullTarget));
}

function buildMfaActionHref(requiresEnrollment, nextPath) {
    const encoded = encodeURIComponent(nextPath);
    if (requiresEnrollment) {
        return `/hub/settings?section=account&enroll=2fa&next=${encoded}`;
    }
    return `/auth/mfa?stepUp=1&next=${encoded}`;
}

export default function SignupHealthDashboard(props) {
    const initialNowMs = props.generatedAt && Number.isFinite(Date.parse(props.generatedAt))
        ? Date.parse(props.generatedAt)
        : null;
    const [nowMs, setNowMs] = useState(initialNowMs);
    const [refreshing, setRefreshing] = useState(false);
    const [diagCopyStatus, setDiagCopyStatus] = useState(null);
    const [state, setState] = useState({
        loading: !!props.clientMode,
        slowLoading: !!props.clientMode,
        slowCached: false,
        health: props.health || null,
        heartbeats: props.heartbeats || [],
        errors: props.errors || [],
        error: null,
        viewWarning: props.error || null,
        generatedAt: props.generatedAt || null,
        dataSources: props.dataSources || null,
        recentSignups: Array.isArray(props.recentSignups) ? props.recentSignups : [],
        providerCompletionMatrix: Array.isArray(props.providerCompletionMatrix) ? props.providerCompletionMatrix : [],
        recentOperatorActions: Array.isArray(props.recentOperatorActions) ? props.recentOperatorActions : [],
        metaLeadPipeline: props.metaLeadPipeline || null,
        clientAuthErrors: props.clientAuthErrors || null,
        smsOtpDelivery: props.smsOtpDelivery || null,
        retentionSummary: props.retentionSummary || null,
        signupTrend: props.signupTrend || null,
        growth: props.growth || null,
        kingsClubInvites: props.kingsClubInvites || null,
        kingsClubTickets: Array.isArray(props.kingsClubTickets) ? props.kingsClubTickets : [],
        kingsClubAdFunnel: props.kingsClubAdFunnel || null,
        attribution: props.attribution || props.data?.attribution || null,
        seoFunnel: props.seoFunnel || props.data?.seoFunnel || null,
        hasPayload: !props.clientMode,
    });
    const abortRef = useRef(null);
    const slowAbortRef = useRef(null);
    const scrolledHashRef = useRef(false);
    const lastLoadedAtRef = useRef(props.clientMode ? 0 : Date.now());
    const diagTimerRef = useRef(null);

    useEffect(() => {
        setNowMs(Date.now());
    }, [state.generatedAt]);

    useEffect(() => () => {
        if (diagTimerRef.current) clearTimeout(diagTimerRef.current);
    }, []);

    const loadDashboard = useCallback(async ({ isRefresh = false } = {}) => {
        if (!props.clientMode) {
            if (isRefresh && typeof window !== 'undefined') window.location.reload();
            return;
        }
        if (abortRef.current) {
            try { abortRef.current.abort(); } catch (_e) {}
        }
        if (slowAbortRef.current) {
            try { slowAbortRef.current.abort(); } catch (_e) {}
        }
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        abortRef.current = controller;
        const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;
        const refreshParam = isRefresh ? '&refresh=1' : '';

        if (isRefresh) {
            setRefreshing(true);
            setState((s) => ({ ...s, slowLoading: true }));
        } else {
            setState((s) => ({ ...s, loading: true, slowLoading: true, error: null }));
        }

        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const ticketParam = ticketQueryParam().replace('?', '&');
            const fetchCore = (bearer) => fetch(`/api/admin/auth-health-data?view=signup&section=core${refreshParam}${ticketParam}`, {
                headers: { Authorization: `Bearer ${bearer}` },
                credentials: 'include',
                ...(controller ? { signal: controller.signal } : {}),
            });
            let res = await fetchCore(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await fetchCore(token);
                }
            }
            if (res.status === 401) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            if (abortRef.current !== controller) return;
            const json = await res.json().catch(() => ({}));
            if (abortRef.current !== controller) return;
            if (!res.ok) {
                setState((s) => ({
                    ...s,
                    loading: false,
                    slowLoading: false,
                    error: json.error || `HTTP ${res.status}`,
                }));
                return;
            }
            lastLoadedAtRef.current = Date.now();
            setState((prev) => ({
                ...prev,
                loading: false,
                slowLoading: true,
                health: json.health || null,
                heartbeats: Array.isArray(json.heartbeats) ? json.heartbeats : [],
                errors: Array.isArray(json.errors) ? json.errors : [],
                error: null,
                viewWarning: json.error || null,
                generatedAt: json.generatedAt || new Date().toISOString(),
                dataSources: json.dataSources || prev.dataSources || null,
                recentSignups: Array.isArray(json.recentSignups) ? json.recentSignups : [],
                providerCompletionMatrix: Array.isArray(json.providerCompletionMatrix) ? json.providerCompletionMatrix : [],
                recentOperatorActions: Array.isArray(json.recentOperatorActions) ? json.recentOperatorActions : [],
                metaLeadPipeline: json.metaLeadPipeline || prev.metaLeadPipeline || null,
                clientAuthErrors: json.clientAuthErrors || prev.clientAuthErrors || null,
                smsOtpDelivery: json.smsOtpDelivery || prev.smsOtpDelivery || null,
                retentionSummary: json.retentionSummary || prev.retentionSummary || null,
                signupTrend: json.signupTrend !== undefined ? json.signupTrend : prev.signupTrend,
                growth: json.growth || prev.growth || null,
                kingsClubInvites: json.kingsClubInvites || null,
                selectedTicket: json.selectedTicket || null,
                kingsClubTickets: Array.isArray(json.kingsClubTickets) ? json.kingsClubTickets : [],
                adOfferHealth: json.adOfferHealth || null,
                adOfferRoi: Array.isArray(json.adOfferRoi) ? json.adOfferRoi : [],
                kingsClubAdFunnel: json.kingsClubAdFunnel || null,
                hasPayload: true,
            }));

            // Stage 2: Load slower analytics providers (PostHog, IMAP, attribution) in background
            const slowController = typeof AbortController !== 'undefined' ? new AbortController() : null;
            slowAbortRef.current = slowController;
            const slowTimer = slowController ? setTimeout(() => slowController.abort(), 25_000) : null;
            try {
                const slowRes = await fetch(`/api/admin/auth-health-data?view=signup&section=slow${refreshParam}`, {
                    headers: { Authorization: `Bearer ${token}` },
                    credentials: 'include',
                    ...(slowController ? { signal: slowController.signal } : {}),
                });
                if (slowAbortRef.current !== slowController) return;
                const slowJson = slowRes.ok ? await slowRes.json().catch(() => ({})) : {};
                let attribution = slowJson.attribution || null;
                let seoFunnel = slowJson.seoFunnel || null;
                if (!attribution || !seoFunnel) {
                    const healthProbe = await fetch('/api/health/signup')
                        .then((probeRes) => probeRes.json().catch(() => null))
                        .catch(() => null);
                    attribution = attribution || healthProbe?.attribution || null;
                    seoFunnel = seoFunnel || healthProbe?.seoFunnel || null;
                }
                if (slowAbortRef.current !== slowController) return;
                setState((prev) => ({
                    ...prev,
                    slowLoading: false,
                    slowCached: Boolean(slowJson.slowCached),
                    joinDelivery: slowJson.joinDelivery || null,
                    dataSources: slowJson.dataSources || prev.dataSources,
                    growth: slowJson.growth !== undefined ? slowJson.growth : prev.growth,
                    attribution: attribution || prev.attribution,
                    seoFunnel: seoFunnel || prev.seoFunnel,
                }));
            } catch (_slowErr) {
                if (slowAbortRef.current === slowController) {
                    setState((prev) => ({ ...prev, slowLoading: false }));
                }
            } finally {
                if (slowTimer) clearTimeout(slowTimer);
            }
        } catch (e) {
            if (abortRef.current !== controller) return;
            const msg = e?.name === 'AbortError'
                ? 'Request Timed Out After 20s. Tap Retry To Reload.'
                : (e?.message || 'Failed To Load Health Data');
            setState((s) => ({ ...s, loading: false, slowLoading: false, error: msg }));
        } finally {
            if (timer) clearTimeout(timer);
            if (abortRef.current === controller) setRefreshing(false);
        }
    }, [props.clientMode]);

    useEffect(() => {
        if (!props.clientMode) return undefined;
        void loadDashboard({ isRefresh: false });
        return () => {
            if (abortRef.current) {
                try { abortRef.current.abort(); } catch (_e) {}
            }
            if (slowAbortRef.current) {
                try { slowAbortRef.current.abort(); } catch (_e) {}
            }
        };
    }, [props.clientMode, loadDashboard]);

    useEffect(() => {
        if (!props.clientMode || typeof document === 'undefined') return undefined;
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && lastLoadedAtRef.current > 0 && Date.now() - lastLoadedAtRef.current > 120_000) {
                void loadDashboard({ isRefresh: true });
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    }, [props.clientMode, loadDashboard]);

    useEffect(() => {
        if (state.loading || !state.hasPayload || scrolledHashRef.current) return;
        if (typeof window === 'undefined' || !window.location?.hash) return;
        const targetId = window.location.hash.replace(/^#/, '');
        if (!targetId) return;
        const targetEl = document.getElementById(targetId);
        if (targetEl && typeof targetEl.scrollIntoView === 'function') {
            scrolledHashRef.current = true;
            requestAnimationFrame(() => {
                targetEl.scrollIntoView({ behavior: 'auto', block: 'start' });
            });
        }
    }, [state.loading, state.hasPayload]);

    const { loading, slowLoading, slowCached, health, heartbeats, errors, error, viewWarning, generatedAt, hasPayload, dataSources, recentSignups, signupTrend } = state;
    if (loading && !hasPayload) {
        return (
            <main className={consoleStyles.surface} style={S.page}>
                <h1 style={S.h1}>Signup Health</h1>
                <div className={consoleStyles.state} style={S.infoBox} role="status">Loading Signup Health...</div>
            </main>
        );
    }
    if (error && !hasPayload) {
        return (
            <main className={consoleStyles.surface} style={S.page}>
                <h1 style={S.h1}>Signup Health</h1>
                <div className={consoleStyles.state} style={S.errBox} role="alert">
                    <div style={{ marginBottom: 12 }}>{error}</div>
                    <button
                        type="button"
                        onClick={() => loadDashboard({ isRefresh: false })}
                        style={S.actionBtnPrimary}
                    >
                        Retry
                    </button>
                </div>
            </main>
        );
    }

    const lastProbeAgeMs = health?.last_probe_at && Number.isFinite(Date.parse(health.last_probe_at))
        ? (Number.isFinite(nowMs) ? nowMs : Date.now()) - Date.parse(health.last_probe_at)
        : null;
    const probeStale = lastProbeAgeMs === null || lastProbeAgeMs > 26 * 3600_000;

    const dashboardStatus = (() => {
        if (!health) return 'degraded';
        if (Number(health.errors_1h) > 0) return 'degraded';
        if (Number(health.new_users_24h) === 0) return 'degraded';
        if (Number(health.new_users_1h) === 0) return 'warn';
        if (probeStale) return 'warn';
        return 'ok';
    })();

    const copyDiagnostics = () => {
        const snapshot = {
            page: '/admin/signup-health',
            status: dashboardStatus,
            generatedAt: generatedAt || null,
            counts: health ? {
                new_users_15m: Number(health.new_users_15m || 0),
                new_users_1h: Number(health.new_users_1h || 0),
                new_users_24h: Number(health.new_users_24h || 0),
                errors_1h: Number(health.errors_1h || 0),
                errors_24h: Number(health.errors_24h || 0),
                last_signup_at: health.last_signup_at || null,
                last_probe_at: health.last_probe_at || null,
                last_error_at: health.last_error_at || null,
                probe_stale: probeStale,
            } : null,
            dataSources: dataSources || null,
            recentSignupsCount: recentSignups.length,
            pendingTicketsCount: (state.kingsClubTickets || []).filter((r) => r.ticket_status === 'pending').length,
            recentErrorsCount: errors.length,
            growthMetrics: Array.isArray(state.growth?.metrics)
                ? state.growth.metrics.map((m) => ({ id: m.id, value: m.value, status: m.status }))
                : null,
        };
        const text = JSON.stringify(snapshot, null, 2);
        const notify = (ok, label) => {
            if (diagTimerRef.current) clearTimeout(diagTimerRef.current);
            setDiagCopyStatus({ ok, text: label });
            diagTimerRef.current = setTimeout(() => setDiagCopyStatus(null), 2800);
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(() => notify(true, 'Diagnostics Copied')).catch(() => {
                const ok = fallbackCopyText(text);
                notify(ok, ok ? 'Diagnostics Copied' : 'Copy Failed');
            });
            return;
        }
        const ok = fallbackCopyText(text);
        notify(ok, ok ? 'Diagnostics Copied' : 'Copy Failed');
    };

    const quickJumpLinks = [
        { href: '#counts', label: 'Counts' },
        { href: '#latest-signups', label: 'Live Signups' },
        { href: '#provider-completion', label: 'Auth Doors' },
        { href: '#kings-club-tickets', label: 'Tickets' },
        { href: '#operator-actions', label: 'Audit' },
        { href: '#growth-scorecard', label: 'Growth' },
        { href: '#personal-invite-link-builder', label: 'Link Builder' },
        { href: '#kings-club-ad-funnel', label: 'Ad Funnel' },
        { href: '#signup-errors', label: 'Errors' },
    ];

    return (
        <main className={consoleStyles.surface} style={S.page}>
            <header style={S.header}>
                <div>
                    <h1 style={S.h1}>Signup Health</h1>
                    <p style={S.p}>
                        Generated {fmtAge(generatedAt, nowMs)}.
                        {' '}
                        <button
                            type="button"
                            onClick={() => loadDashboard({ isRefresh: true })}
                            disabled={refreshing}
                            style={S.inlineRefreshBtn}
                        >
                            {refreshing ? 'Refreshing...' : 'Refresh'}
                        </button>
                        {' · '}
                        <button
                            type="button"
                            onClick={copyDiagnostics}
                            style={S.inlineRefreshBtn}
                        >
                            Copy Diagnostics
                        </button>
                        {' · '}
                        <a href="/admin/auth-health" style={S.link}>Auth Health</a>
                        {' · '}
                        <a href="/admin/leads" style={S.link}>Facebook Leads CRM</a>
                    </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {diagCopyStatus && (
                        <span
                            role={diagCopyStatus.ok ? 'status' : 'alert'}
                            style={{
                                ...S.attrBadge,
                                borderColor: diagCopyStatus.ok ? '#86d7fe' : '#991b1b',
                                color: diagCopyStatus.ok ? '#86d7fe' : '#fca5a5',
                            }}
                        >
                            {diagCopyStatus.text}
                        </span>
                    )}
                    <div style={{ fontSize: 24, fontWeight: 600 }}>{statusBadge(dashboardStatus)}</div>
                </div>
            </header>

            <DataSourcesStrip dataSources={dataSources} slowLoading={slowLoading} slowCached={slowCached} />

            <nav aria-label="Section Quick Jump" style={S.quickJumpBar}>
                {quickJumpLinks.map((item) => (
                    <a key={item.href} href={item.href} style={S.quickJumpPill}>
                        {item.label}
                    </a>
                ))}
            </nav>

            {(error || viewWarning) && (
                <div className={consoleStyles.state} style={{ ...S.errBox, marginBottom: 20 }} role="alert">
                    {error || viewWarning}
                </div>
            )}

            {health && (
                <section id="counts" className={consoleStyles.panel} style={{ ...S.section, scrollMarginTop: 76 }}>
                    <div style={S.attrHeader}>
                        <h2 style={{ ...S.h2, marginBottom: 0 }}>Counts</h2>
                        {signupTrend?.filteredSynthetic24h > 0 && (
                            <span data-testid="filtered-synthetic-pill" style={S.attrBadge}>
                                Filtered {signupTrend.filteredSynthetic24h} Synthetic / Cert Runs (24h)
                            </span>
                        )}
                    </div>
                    <div style={S.grid}>
                        <Stat label="Real Signups (15m)" value={health.new_users_15m} hint="Excludes Probes" />
                        <Stat label="Real Signups (1h)" value={health.new_users_1h} />
                        <Stat label="Real Signups (24h)" value={health.new_users_24h} alert={Number(health.new_users_24h) === 0} />
                        <Stat label="Last Daily Probe" value={fmtAge(health.last_probe_at, nowMs)} alert={probeStale} hint="Runs Daily (Alerts If > 26h)" />
                        <Stat label="Trigger Errors (1h)" value={health.errors_1h} alert={Number(health.errors_1h) > 0} />
                        <Stat label="Trigger Errors (24h)" value={health.errors_24h} />
                    </div>
                    <p style={{ ...S.p, marginTop: 16 }}>
                        Last Real Signup: <strong>{fmtAge(health.last_signup_at, nowMs)}</strong>
                        {' · '}
                        Last Probe: <strong>{fmtAge(health.last_probe_at, nowMs)}</strong>
                        {' · '}
                        Last Error: <strong>{fmtAge(health.last_error_at, nowMs)}</strong>
                    </p>
                </section>
            )}

            <SignupTrendCard trend={signupTrend} />

            <ProviderCompletionMatrixCard
                rows={state.providerCompletionMatrix || state.attribution?.providerCompletionMatrix || []}
            />

            <LatestRealSignupsCard signups={recentSignups} nowMs={nowMs} />

            <KingsClubTicketQueueCard
                tickets={state.kingsClubTickets}
                adOfferHealth={state.adOfferHealth}
                adOfferRoi={state.adOfferRoi}
                selectedTicket={state.selectedTicket}
                nowMs={nowMs}
                onReconciled={() => loadDashboard({ isRefresh: true })}
                onRowsUpdated={(updatedRows) => {
                    const byId = new Map((updatedRows || []).map((r) => [r.id, r]));
                    setState((prev) => ({
                        ...prev,
                        kingsClubTickets: (prev.kingsClubTickets || []).map((r) => byId.get(r.id) || r),
                    }));
                }}
                onRowUpdated={(updatedRow) => {
                    setState((prev) => ({
                        ...prev,
                        kingsClubTickets: (prev.kingsClubTickets || []).map((r) => (r.id === updatedRow.id ? updatedRow : r)),
                    }));
                }}
            />

            <section className={consoleStyles.panel} style={S.section} aria-label="New Player Screens">
                <h2 style={S.h2}>New Player Screens</h2>
                {typeof WelcomeFlowCard === 'function' && <WelcomeFlowCard />}
            </section>

            <section className={consoleStyles.panel} style={S.section} aria-label="Club Join Delivery">
                <h2 style={S.h2}>Club Join Delivery · Last 7 Days</h2>
                {state.joinDelivery ? (
                    <div style={S.grid}>
                        {Object.entries({
                            admissions: 'Confirmed Joins', attributed: 'Matched Invites', queued: 'Recipient Receipts',
                            noInvite: 'No Invite', blocked: 'Blocked Attribution', hidden: 'Muted In Feed',
                            dismissed: 'Dismissed', missing: 'Missing', duplicates: 'Duplicates',
                            mismatched: 'Attribution Conflicts', failed: 'Delivery Failures',
                        }).map(([key,label]) => (
                            <Stat key={key} label={label} value={state.joinDelivery[key]}
                                alert={['missing','duplicates','mismatched','failed'].includes(key) && state.joinDelivery[key] > 0} />
                        ))}
                    </div>
                ) : <p role="status">{slowLoading ? 'Checking Delivery...' : 'Delivery Data Unavailable'}</p>}
                <JoinExplorer getToken={resolveFreshAccessToken} />
                {state.joinDelivery && <JoinOperations report={state.joinDelivery.operations}
                    refresh={() => loadDashboard({ isRefresh: true })} />}
            </section>
            <RecentOperatorActionsCard actions={state.recentOperatorActions || []} nowMs={nowMs} />

            <div id="growth-scorecard" style={{ scrollMarginTop: 76 }}>
                {slowLoading && !state.growth ? (
                    <section className={consoleStyles.panel} style={S.section} aria-busy="true">
                        <h2 style={S.h2}>Growth Scorecard</h2>
                        <p style={S.p}>Loading 7-Day Analytics In Background...</p>
                    </section>
                ) : (
                    <GrowthScorecard report={state.growth} />
                )}
            </div>

            {state.kingsClubInvites ? (
                <section
                    aria-label="KINGS CLUB 25-Chip Invite Funnel"
                    data-testid="kings-club-invite-funnel-card"
                    className={consoleStyles.panel}
                    style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b' }}
                >
                    <h2 style={{ ...S.h2, marginBottom: 8, color: '#f2f7ff' }}>
                        KINGS CLUB 25-Chip Independent Invite Funnel
                    </h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
                        {[
                            { label: 'Total Invited', value: state.kingsClubInvites.total },
                            { label: 'Emails Sent', value: state.kingsClubInvites.emails_sent },
                            { label: 'Pending Join', value: state.kingsClubInvites.pending },
                            { label: 'Joined & Claimed', value: state.kingsClubInvites.claimed },
                            { label: 'SMS Sent', value: state.kingsClubInvites.sms_sent },
                            { label: 'Skipped / Errors', value: state.kingsClubInvites.email_errors },
                        ].map((k) => (
                            <div key={k.label} style={{ background: '#071321', border: '1px solid #1e3a5f', borderRadius: 0, padding: '10px 12px' }}>
                                <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>{k.label}</div>
                                <div style={{ fontSize: 22, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>{Number(k.value || 0)}</div>
                            </div>
                        ))}
                    </div>
                </section>
            ) : null}

            <PersonalInviteLinkBuilderCard />

            <KingsClubAdFunnelCard
                funnel={state.kingsClubAdFunnel}
                metaLeadPipeline={state.metaLeadPipeline}
                clientAuthErrors={state.clientAuthErrors}
                smsOtpDelivery={state.smsOtpDelivery}
                retentionSummary={state.retentionSummary}
            />

            <AttributionScorecard
                attribution={state.attribution}
                seoFunnel={state.seoFunnel}
                googleOneTapConfigured={props.googleOneTapConfigured}
            />

            <LiveOrganicFunnelScorecard seoFunnel={state.seoFunnel} />

            <section className={consoleStyles.panel} style={S.section}>
                <h2 style={S.h2}>Recent Probe Heartbeats (Last 20)</h2>
                {heartbeats.length === 0 ? (
                    <p style={S.p}>No Heartbeats Recorded Yet. Wait For The Cron To Fire (5-15 Min After First Deploy).</p>
                ) : (
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Recent Probe Heartbeats">
                    <table style={S.table}>
                        <thead>
                            <tr>
                                <th style={S.th}>When</th>
                                <th style={S.th}>Probe</th>
                                <th style={S.th}>Status</th>
                                <th style={S.th}>Duration</th>
                            </tr>
                        </thead>
                        <tbody>
                            {heartbeats.map((h) => (
                                <tr key={h.id}>
                                    <td style={S.td}>{fmtAge(h.occurred_at, nowMs)}</td>
                                    <td style={S.td}><code>{h.probe_name}</code></td>
                                    <td style={S.td}>{statusBadge(h.status)}</td>
                                    <td style={S.td}>{h.duration_ms ? `${h.duration_ms}ms` : '-'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    </div>
                )}
            </section>

            <section id="signup-errors" className={consoleStyles.panel} style={{ ...S.section, scrollMarginTop: 76 }}>
                <h2 style={S.h2}>Recent Signup_Errors (Last 50)</h2>
                {errors.length === 0 ? (
                    <p style={{ ...S.p, color: '#86d7fe' }}>No Trigger Errors Logged. Signups Are Flowing Cleanly Through All 3 Triggers.</p>
                ) : (
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Recent Signup Errors">
                    <table style={S.table}>
                        <thead>
                            <tr>
                                <th style={S.th}>When</th>
                                <th style={S.th}>Trigger</th>
                                <th style={S.th}>Code</th>
                                <th style={S.th}>Message</th>
                            </tr>
                        </thead>
                        <tbody>
                            {errors.map((e) => (
                                <tr key={e.id}>
                                    <td style={S.td}>{fmtAge(e.occurred_at, nowMs)}</td>
                                    <td style={S.td}><code>{e.trigger_name}</code></td>
                                    <td style={S.td}><code>{e.error_code}</code></td>
                                    <td style={{ ...S.td, fontSize: 12, maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.error_msg?.slice(0, 200)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    </div>
                )}
            </section>

            <footer style={{ marginTop: 40, paddingTop: 16, borderTop: '1px solid #2a3a4a', color: '#aabcc4', fontSize: 12 }}>
                Backed By <code>Public.Signup_Health_View</code>, <code>Public.Probe_Heartbeats</code>, <code>Public.Signup_Errors</code>.
                {' '}Runbook: <a href="https://github.com/Smarter-Poker/Smarter-Poker-World-Hub/blob/main/docs/SIGNUP_RUNBOOK.md" style={S.link}>SIGNUP_RUNBOOK.Md</a>
            </footer>
        </main>
    );
}

function pctOf(count, total) {
    if (!total || total <= 0) return '0%';
    return `${Math.round((Number(count || 0) / total) * 100)}%`;
}

function formatLiftPct(liftPct) {
    if (typeof liftPct !== 'number' || !Number.isFinite(liftPct)) return 'N/A';
    const prefix = liftPct > 0 ? '+' : '';
    return `${prefix}${liftPct}%`;
}

function OAuthReadinessCard({ readiness }) {
    if (!readiness) return null;
    const oauthShareDisplay = typeof readiness.oauthSharePct === 'number' && Number.isFinite(readiness.oauthSharePct)
        ? `${readiness.oauthSharePct}%`
        : 'N/A';
    const oneTapLabel = readiness.googleOneTapConfigured ? 'Configured' : 'Pending Env Var';
    const magicLinkLabel = readiness.magicLinkReady ? 'Active' : 'Unavailable';

    return (
        <div
            data-testid="oauth-readiness-card"
            data-google-one-tap={readiness.googleOneTapConfigured ? 'configured' : 'pending'}
            style={S.readinessCard}
        >
            <div style={S.readinessHeader}>
                <div style={S.readinessTitle}>OAuth &amp; One Tap Readiness</div>
                <span
                    style={{
                        ...S.attrBadge,
                        borderColor: readiness.googleOneTapConfigured ? '#86d7fe' : '#38bdf8',
                        color: readiness.googleOneTapConfigured ? '#f4f8ff' : '#86daff',
                    }}
                >
                    {oneTapLabel}
                </span>
            </div>
            <div style={S.readinessGrid}>
                <div className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: '3px solid #38bdf8' }}>
                    <div style={S.attrLabel}>Live OAuth Share</div>
                    <div style={S.attrValue}>{oauthShareDisplay}</div>
                    <div style={S.attrMeta}>
                        {readiness.oauthCount} OAuth / {readiness.emailCount} Email
                    </div>
                </div>
                <div
                    className={consoleStyles.metric}
                    style={{
                        ...S.attrCard,
                        borderLeft: `3px solid ${readiness.googleOneTapConfigured ? '#f4f8ff' : '#86daff'}`,
                    }}
                >
                    <div style={S.attrLabel}>Google One Tap</div>
                    <div style={S.readinessStatusValue}>{oneTapLabel}</div>
                    <div style={S.attrMeta}>NEXT_PUBLIC_GOOGLE_CLIENT_ID</div>
                </div>
                <div className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: '3px solid #86d7fe' }}>
                    <div style={S.attrLabel}>Magic Link Readiness</div>
                    <div style={S.readinessStatusValue}>{magicLinkLabel}</div>
                    <div style={S.attrMeta}>Passwordless Email OTP</div>
                </div>
            </div>
            <p style={S.readinessNote}>{readiness.recommendation}</p>
        </div>
    );
}

function AttributionScorecard({ attribution, seoFunnel, googleOneTapConfigured }) {
    const channels = attribution?.channels || null;
    const providers = attribution?.providers || null;
    const aiEngines = attribution?.aiEngines && typeof attribution.aiEngines === 'object' ? attribution.aiEngines : {};
    const experimentVariants = attribution?.experimentVariants && typeof attribution.experimentVariants === 'object'
        ? attribution.experimentVariants
        : {};
    const totalSignups = Number(attribution?.totalSignups || 0);
    const last24h = attribution?.last_24h || null;
    const last24hChannels = last24h?.channels || {};
    const last24hAiEngines = last24h?.aiEngines && typeof last24h.aiEngines === 'object' ? last24h.aiEngines : {};
    const last24hVariants = last24h?.experimentVariants && typeof last24h.experimentVariants === 'object'
        ? last24h.experimentVariants
        : {};
    const landingPages = Array.isArray(attribution?.landingPages) ? attribution.landingPages : [];
    const unlockKeys = Array.isArray(attribution?.unlockKeys) ? attribution.unlockKeys : [];
    const sources = Array.isArray(attribution?.sources) ? attribution.sources : [];
    const isAvailable = Boolean(attribution && attribution.available !== false && channels);

    const channelCards = [
        { key: 'organic_google', label: 'Google Organic', accent: '#38bdf8' },
        { key: 'organic_bing', label: 'Bing Organic', accent: '#86daff' },
        { key: 'organic_ai', label: 'AI Search (ChatGPT/Perplexity/Claude/Gemini)', accent: '#f4f8ff' },
        { key: 'referral', label: 'Referral', accent: '#00D4FF' },
        { key: 'paid_or_utm', label: 'UTM / Campaign', accent: '#bdd0e2' },
        { key: 'direct', label: 'Direct', accent: '#aabcc4' },
    ];

    const providerCards = [
        { key: 'google', label: 'Google OAuth', value: Number(providers?.google || 0) },
        { key: 'facebook', label: 'Facebook OAuth', value: Number(providers?.facebook || 0) },
        { key: 'oauth_total', label: 'Total OAuth', value: Number(providers?.oauth_total || 0) },
        { key: 'email', label: 'Email', value: Number(providers?.email || 0) },
    ];

    const extraVariantKeys = Object.keys(experimentVariants)
        .filter((k) => k !== 'control-gto' && k !== 'welcome-vip-500' && Number(experimentVariants[k] || 0) > 0)
        .sort();
    const experimentCards = [
        { key: 'control-gto', label: 'Control GTO (control-gto)', accent: '#38bdf8' },
        { key: 'welcome-vip-500', label: 'Welcome VIP + 500 (welcome-vip-500)', accent: '#86d7fe' },
        ...extraVariantKeys.map((key) => ({ key, label: `Variant (${key})`, accent: '#00D4FF' })),
    ];
    const totalExperimentSignups = experimentCards.reduce(
        (sum, item) => sum + Number(experimentVariants[item.key] || 0),
        0,
    );

    const controlSignups = Number(experimentVariants['control-gto'] || 0);
    const variantSignups = Number(experimentVariants['welcome-vip-500'] || 0);
    const explicitExposures = attribution?.experimentExposures && typeof attribution.experimentExposures === 'object'
        ? attribution.experimentExposures
        : null;
    const sheetOpened = seoFunnel?.available === true ? Number(seoFunnel?.stages?.sheetOpened || 0) : 0;
    const { controlTotal, variantTotal } = (() => {
        if (
            explicitExposures &&
            Number(explicitExposures['control-gto']) > 0 &&
            Number(explicitExposures['welcome-vip-500']) > 0
        ) {
            return {
                controlTotal: Number(explicitExposures['control-gto']),
                variantTotal: Number(explicitExposures['welcome-vip-500']),
            };
        }
        if (sheetOpened >= controlSignups + variantSignups && sheetOpened > 0) {
            const halfSheet = Math.floor(sheetOpened / 2);
            return {
                controlTotal: Math.max(halfSheet, controlSignups),
                variantTotal: Math.max(sheetOpened - halfSheet, variantSignups),
            };
        }
        const cohortTotal = controlSignups + variantSignups;
        return { controlTotal: cohortTotal, variantTotal: cohortTotal };
    })();

    const abStats = typeof computeVariantSignificance === 'function'
        ? computeVariantSignificance({
            controlCount: controlSignups,
            controlTotal,
            variantCount: variantSignups,
            variantTotal,
        })
        : {
            controlTotal,
            variantTotal,
            minSamplePerVariant: 30,
            liftPct: null,
            sampleReady: false,
            significant: false,
            winner: 'insufficient_sample',
            confidenceLabel: 'Collecting Sample',
        };

    const readinessEnv = typeof googleOneTapConfigured === 'boolean'
        ? (googleOneTapConfigured ? { NEXT_PUBLIC_GOOGLE_CLIENT_ID: '1' } : {})
        : {
            NEXT_PUBLIC_GOOGLE_CLIENT_ID:
                (typeof process !== 'undefined' && process?.env?.NEXT_PUBLIC_GOOGLE_CLIENT_ID) || '',
        };
    const authReadiness = typeof evaluateAuthProviderReadiness === 'function'
        ? evaluateAuthProviderReadiness({
            attribution: isAvailable ? attribution : null,
            env: readinessEnv,
        })
        : null;

    const aiEngineLabels = {
        chatgpt: 'ChatGPT',
        perplexity: 'Perplexity',
        claude: 'Claude',
        gemini: 'Gemini',
        copilot: 'Copilot',
        grok: 'Grok',
        meta_ai: 'Meta AI',
        deepseek: 'DeepSeek',
        mistral: 'Mistral',
        other_ai: 'Other AI',
    };
    const coreAiKeys = ['chatgpt', 'perplexity', 'claude', 'gemini'];
    const extraAiKeys = Object.keys(aiEngines)
        .filter((k) => !coreAiKeys.includes(k) && Number(aiEngines[k] || 0) > 0)
        .sort();
    const aiEngineCards = [...coreAiKeys, ...extraAiKeys].map((key) => ({
        key,
        label: aiEngineLabels[key] || key,
        count: Number(aiEngines[key] || 0),
        count24h: Number(last24hAiEngines[key] || 0),
    }));
    const totalAiEngineSignups = Number(channels?.organic_ai || 0) || aiEngineCards.reduce((s, item) => s + item.count, 0);

    return (
        <section
            id="organic-attribution-scorecard"
            aria-labelledby="organic-attribution-title"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b' }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="organic-attribution-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Organic SEO &amp; Conversion Funnel Attribution
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Rolling 7-Day Aggregate Attribution With Zero PII. Total Signups: {totalSignups}
                        {last24h ? ` | Last 24h: ${Number(last24h.totalSignups || 0)}` : ''}
                    </p>
                </div>
                <span style={S.attrBadge}>
                    {isAvailable ? 'Live Attribution Feed' : 'Attribution Unavailable'}
                </span>
            </div>

            {!isAvailable ? (
                <>
                    <p style={{ ...S.p, color: '#bdd0e2', marginTop: 12 }} role="status">
                        Organic Attribution Data Is Unavailable. Reload To Retry.
                    </p>
                    <OAuthReadinessCard readiness={authReadiness} />
                </>
            ) : (
                <>
                    <h3 style={S.attrSubhead}>Acquisition Channels</h3>
                    <div style={S.attrChannelGrid}>
                        {channelCards.map((item) => {
                            const count = Number(channels[item.key] || 0);
                            const count24h = Number(last24hChannels[item.key] || 0);
                            return (
                                <div
                                    key={item.key}
                                    className={consoleStyles.metric}
                                    style={{
                                        ...S.attrCard,
                                        borderLeft: `3px solid ${item.accent}`,
                                    }}
                                >
                                    <div style={S.attrLabel}>{item.label}</div>
                                    <div style={S.attrValue}>{count}</div>
                                    <div style={S.attrMeta}>
                                        {pctOf(count, totalSignups)} Share | 24h: {count24h}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <h3 style={S.attrSubhead}>OAuth Vs Email Split</h3>
                    <div style={S.attrProviderGrid}>
                        {providerCards.map((item) => (
                            <div
                                key={item.key}
                                className={consoleStyles.metric}
                                style={S.attrCard}
                            >
                                <div style={S.attrLabel}>{item.label}</div>
                                <div style={S.attrValue}>{item.value}</div>
                                <div style={S.attrMeta}>{pctOf(item.value, totalSignups)} Share</div>
                            </div>
                        ))}
                    </div>

                    <OAuthReadinessCard readiness={authReadiness} />

                    <div style={S.sectionSubheaderRow}>
                        <h3 style={{ ...S.attrSubhead, margin: 0 }}>A/B Offer Experiment Breakdown (Control-GTO Vs Welcome-VIP-500)</h3>
                        <span
                            data-testid="ab-significance-badge"
                            data-significant={abStats.significant ? 'true' : 'false'}
                            data-sample-ready={abStats.sampleReady ? 'true' : 'false'}
                            data-winner={abStats.winner}
                            style={{
                                ...S.attrBadge,
                                borderColor: abStats.significant ? '#86d7fe' : '#2b4663',
                                color: abStats.significant ? '#f4f8ff' : '#86daff',
                            }}
                        >
                            {abStats.confidenceLabel}
                            {' | '}
                            {abStats.sampleReady
                                ? 'Sample Ready'
                                : `Sample ${Math.min(abStats.controlTotal, abStats.variantTotal)}/${abStats.minSamplePerVariant}`}
                            {' | '}
                            Lift: {formatLiftPct(abStats.liftPct)}
                        </span>
                    </div>
                    <div style={S.attrChannelGrid} data-section="experiment-variants">
                        {experimentCards.map((item) => {
                            const count = Number(experimentVariants[item.key] || 0);
                            const count24h = Number(last24hVariants[item.key] || 0);
                            return (
                                <div
                                    key={item.key}
                                    className={consoleStyles.metric}
                                    style={{
                                        ...S.attrCard,
                                        borderLeft: `3px solid ${item.accent}`,
                                    }}
                                >
                                    <div style={S.attrLabel}>{item.label}</div>
                                    <div style={S.attrValue}>{count}</div>
                                    <div style={S.attrMeta}>
                                        {pctOf(count, totalExperimentSignups || totalSignups)} Split | 24h: {count24h}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <h3 style={S.attrSubhead}>AI Search Engines</h3>
                    <div style={S.attrProviderGrid} data-section="ai-search-engines">
                        {aiEngineCards.map((item) => (
                            <div
                                key={item.key}
                                className={consoleStyles.metric}
                                style={{
                                    ...S.attrCard,
                                    borderLeft: '3px solid #86d7fe',
                                }}
                            >
                                <div style={S.attrLabel}>{item.label}</div>
                                <div style={S.attrValue}>{item.count}</div>
                                <div style={S.attrMeta}>
                                    {pctOf(item.count, totalAiEngineSignups || totalSignups)} AI Share | 24h: {item.count24h}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className={consoleStyles.responsiveGrid} style={S.attrTablesGrid}>
                        <div>
                            <h3 style={S.attrSubhead}>Top Converting Landing Pages</h3>
                            {landingPages.length === 0 ? (
                                <p style={{ ...S.p, color: '#aabcc4' }}>No Attributed Landing Pages Recorded Yet.</p>
                            ) : (
                                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Top Converting Landing Pages">
                                    <table style={S.table}>
                                        <thead>
                                            <tr>
                                                <th style={S.th}>Landing Page</th>
                                                <th style={S.th}>Signups</th>
                                                <th style={S.th}>Share</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {landingPages.map((row) => (
                                                <tr key={row.path}>
                                                    <td style={S.td}><code>{row.path}</code></td>
                                                    <td style={S.td}>{row.count}</td>
                                                    <td style={S.td}>{pctOf(row.count, totalSignups)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        <div>
                            <h3 style={S.attrSubhead}>Top Unlock Gates</h3>
                            {unlockKeys.length === 0 ? (
                                <p style={{ ...S.p, color: '#aabcc4' }}>No Unlock Gate Conversions Recorded Yet.</p>
                            ) : (
                                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Top Unlock Gates">
                                    <table style={S.table}>
                                        <thead>
                                            <tr>
                                                <th style={S.th}>Unlock Gate</th>
                                                <th style={S.th}>Signups</th>
                                                <th style={S.th}>Share</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {unlockKeys.map((row) => (
                                                <tr key={row.key}>
                                                    <td style={S.td}><code>{row.key}</code></td>
                                                    <td style={S.td}>{row.count}</td>
                                                    <td style={S.td}>{pctOf(row.count, totalSignups)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        <div>
                            <h3 style={S.attrSubhead}>Where Signups Came From</h3>
                            {sources.length === 0 ? (
                                <p style={{ ...S.p, color: '#aabcc4' }}>No Signup Sources Recorded Yet.</p>
                            ) : (
                                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Where Signups Came From">
                                    <table style={S.table}>
                                        <thead>
                                            <tr>
                                                <th style={S.th}>Site Or Button</th>
                                                <th style={S.th}>Signups</th>
                                                <th style={S.th}>Share</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sources.map((row) => (
                                                <tr key={row.source}>
                                                    <td style={S.td}><code>{row.source}</code></td>
                                                    <td style={S.td}>{row.count}</td>
                                                    <td style={S.td}>{pctOf(row.count, totalSignups)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}

function formatFunnelRate(rate) {
    if (typeof rate !== 'number' || !Number.isFinite(rate)) return 'N/A';
    return `${rate}%`;
}

function LiveOrganicFunnelScorecard({ seoFunnel }) {
    const isAvailable = Boolean(seoFunnel && seoFunnel.available === true && seoFunnel.stages);
    const isStale = Boolean(isAvailable && seoFunnel?.stale === true);
    const windowDays = Number.isInteger(seoFunnel?.window_days) && seoFunnel.window_days > 0
        ? seoFunnel.window_days
        : 7;
    const stages = isAvailable ? seoFunnel.stages : null;
    const events = isAvailable && seoFunnel.events && typeof seoFunnel.events === 'object'
        ? seoFunnel.events
        : {};
    const rates = isAvailable && seoFunnel.rates && typeof seoFunnel.rates === 'object'
        ? seoFunnel.rates
        : {};
    const viralShares = Number(stages?.viralShares || 0);

    const tierEventCards = stages ? [
        { key: 'seo_local_action_bar_click', label: 'Local Action Clicks', stage: 'Engaged', accent: '#00D4FF' },
        { key: 'seo_calc_milestone_click', label: 'Calculator Milestone Clicks', stage: 'Engaged', accent: '#00D4FF' },
        { key: 'seo_quick_signup_magic_link_sent', label: 'Magic Link Emails Sent', stage: 'Auth Intent', accent: '#0ea5e9' },
        { key: 'seo_concept_bridge_click', label: 'Concept Bridge Clicks', stage: 'Engaged', accent: '#00D4FF' },
        { key: 'seo_calculator_share_click', label: 'Calculator Spot Shares', stage: 'Viral Shares', accent: '#f4f8ff' },
        { key: 'seo_mini_gto_drill_share', label: 'GTO Drill Shares', stage: 'Viral Shares', accent: '#f4f8ff' },
        { key: 'seo_member_referral_link_copied', label: 'Member Referral Copies', stage: 'Viral Shares', accent: '#f4f8ff' },
        { key: 'seo_venue_follow_signup_click', label: 'Venue Follow Signups', stage: 'Engaged', accent: '#00D4FF' },
        { key: 'seo_video_bridge_click', label: 'Video Bridge Clicks', stage: 'Engaged', accent: '#00D4FF' },
    ] : [];

    const stageRows = stages ? [
        {
            key: 'engaged',
            label: 'Tool/Drill Engaged',
            count: Number(stages.engaged || 0),
            accent: '#00D4FF',
            stepRate: null,
            stepContext: 'Entry Stage',
        },
        {
            key: 'sheetOpened',
            label: 'Quick Signup Opened',
            count: Number(stages.sheetOpened || 0),
            accent: '#38bdf8',
            stepRate: rates.engagedToSheetPct,
            stepContext: 'From Tool/Drill Engaged',
        },
        {
            key: 'authIntent',
            label: 'OAuth / Email Click',
            count: Number(stages.authIntent || 0),
            accent: '#0ea5e9',
            stepRate: rates.sheetToAuthIntentPct,
            stepContext: 'From Quick Signup Opened',
        },
        {
            key: 'activated',
            label: 'Account Activated',
            count: Number(stages.activated || 0),
            accent: '#86daff',
            stepRate: rates.authIntentToActivatedPct,
            stepContext: 'From OAuth / Email Click',
        },
        {
            key: 'spotsSynced',
            label: 'Cloud Spots Synced',
            count: Number(stages.spotsSynced || 0),
            accent: '#f4f8ff',
            stepRate: rates.activatedToSyncedPct,
            stepContext: 'From Account Activated',
        },
    ] : [];

    const maxStageCount = stageRows.reduce((max, row) => Math.max(max, row.count), 0);

    const unavailableDetail = (() => {
        if (seoFunnel?.reason === 'unconfigured') {
            return 'PostHog Reporting Credentials Are Not Configured For This Environment.';
        }
        if (seoFunnel?.reason === 'timeout') {
            return 'PostHog Reporting Query Timed Out. Reload To Retry.';
        }
        return 'PostHog Reporting Feed Could Not Be Reached. Reload To Retry.';
    })();

    return (
        <section
            id="live-organic-funnel-scorecard"
            aria-labelledby="live-organic-funnel-title"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b' }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="live-organic-funnel-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Live Organic Conversion Funnel (7-Day Telemetry)
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Rolling {windowDays}-Day PostHog Aggregate Event Telemetry With Zero PII.
                    </p>
                </div>
                <div style={S.badgeGroup}>
                    {isStale && (
                        <span data-testid="seo-funnel-stale-pill" style={S.stalePill}>
                            Cached Snapshot
                        </span>
                    )}
                    <span style={S.attrBadge}>
                        {isAvailable ? 'Live PostHog Telemetry' : 'PostHog Telemetry Unavailable'}
                    </span>
                </div>
            </div>

            {!isAvailable ? (
                <div style={S.funnelUnavailableBox} role="status" data-state="unavailable">
                    <div style={S.funnelUnavailableTitle}>PostHog Telemetry Unavailable</div>
                    <p style={{ ...S.p, color: '#bdd0e2', marginTop: 6 }}>
                        {unavailableDetail}
                    </p>
                </div>
            ) : (
                <>
                    <div style={S.funnelList} data-state="available">
                        {stageRows.map((stage, idx) => {
                            const widthPct = maxStageCount > 0 && stage.count > 0
                                ? Math.max(2, Math.min(100, Math.round((stage.count / maxStageCount) * 100)))
                                : 0;
                            return (
                                <div
                                    key={stage.key}
                                    style={S.funnelRow}
                                    data-funnel-stage={stage.key}
                                >
                                    <div style={S.funnelRowHeader}>
                                        <div style={S.funnelStageLabel}>
                                            <span style={S.funnelStepIndex}>{idx + 1}.</span> {stage.label}
                                        </div>
                                        <div style={S.funnelStageMetrics}>
                                            <span style={S.funnelStageCount}>{stage.count.toLocaleString('en-US')}</span>
                                            <span style={S.funnelStepRate}>
                                                {idx === 0
                                                    ? stage.stepContext
                                                    : (typeof stage.stepRate === 'number' && stage.stepRate > 100
                                                        ? `Cross-Surface Ratio (${formatFunnelRate(stage.stepRate)}, Includes Direct Entries)`
                                                        : `${formatFunnelRate(stage.stepRate)} Conversion (${stage.stepContext})`)}
                                            </span>
                                        </div>
                                    </div>
                                    <div
                                        style={S.funnelBarTrack}
                                        role="progressbar"
                                        aria-label={stage.label}
                                        aria-valuenow={stage.count}
                                        aria-valuemin={0}
                                        aria-valuemax={maxStageCount || 100}
                                    >
                                        <div
                                            style={{
                                                ...S.funnelBarFill,
                                                width: `${widthPct}%`,
                                                background: stage.accent,
                                            }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div style={S.funnelRateSummaryGrid}>
                        <div className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: '3px solid #38bdf8' }}>
                            <div style={S.attrLabel}>Engaged To Sheet Opened</div>
                            <div style={S.attrValue}>{formatFunnelRate(rates.engagedToSheetPct)}</div>
                            <div style={S.attrMeta}>
                                {typeof rates.engagedToSheetPct === 'number' && rates.engagedToSheetPct > 100
                                    ? 'Cross-Surface Ratio (Direct Sheet Opens Included)'
                                    : 'Stage 1 To Stage 2 Rate'}
                            </div>
                        </div>
                        <div className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: '3px solid #0ea5e9' }}>
                            <div style={S.attrLabel}>Sheet Opened To Auth Click</div>
                            <div style={S.attrValue}>{formatFunnelRate(rates.sheetToAuthIntentPct)}</div>
                            <div style={S.attrMeta}>Stage 2 To Stage 3 Rate</div>
                        </div>
                        <div className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: '3px solid #86daff' }}>
                            <div style={S.attrLabel}>Auth Click To Activated</div>
                            <div style={S.attrValue}>{formatFunnelRate(rates.authIntentToActivatedPct)}</div>
                            <div style={S.attrMeta}>
                                {typeof rates.authIntentToActivatedPct === 'number' && rates.authIntentToActivatedPct > 100
                                    ? 'Cross-Surface Ratio (All-Route Signups Included)'
                                    : 'Stage 3 To Stage 4 Rate'}
                            </div>
                        </div>
                        <div
                            className={consoleStyles.metric}
                            style={{ ...S.attrCard, borderLeft: '3px solid #86d7fe' }}
                            data-funnel-metric="viralShares"
                        >
                            <div style={S.attrLabel}>Viral Shares</div>
                            <div style={S.attrValue}>{viralShares.toLocaleString('en-US')}</div>
                            <div style={S.attrMeta}>Spot Shares And Day 0 Referrals</div>
                        </div>
                    </div>

                    <h3 style={S.attrSubhead}>Tier 4-6 Organic Event Counters</h3>
                    <div style={S.attrProviderGrid} data-section="tier46-event-counters">
                        {tierEventCards.map((item) => {
                            const count = Number(events[item.key] || 0);
                            return (
                                <div
                                    key={item.key}
                                    className={consoleStyles.metric}
                                    style={{ ...S.attrCard, borderLeft: `3px solid ${item.accent}` }}
                                    data-event-counter={item.key}
                                >
                                    <div style={S.attrLabel}>{item.label}</div>
                                    <div style={S.attrValue}>{count.toLocaleString('en-US')}</div>
                                    <div style={S.attrMeta}>Stage: {item.stage}</div>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </section>
    );
}

function normalizeBuilderPhone(rawPhone) {
    const raw = String(rawPhone || '').trim();
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+')) {
        if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
        return '';
    }
    if (digits.length === 10) return digits;
    if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
    return '';
}

function buildPersonalInviteLink({ inviteCode, firstName, lastName, email, phone, campaign }) {
    const cleanCode = String(inviteCode || 'ZG9YGMZ').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || 'ZG9YGMZ';
    const pairs = [];
    const pushParam = (k, v) => {
        if (v) pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    };
    const fn = String(firstName || '').trim().slice(0, 60);
    const ln = String(lastName || '').trim().slice(0, 60);
    const em = String(email || '').trim().slice(0, 120);
    const ph = normalizeBuilderPhone(phone);
    const cmp = String(campaign || '').trim().slice(0, 80);
    pushParam('fn', fn);
    pushParam('ln', ln);
    pushParam('email', em);
    if (ph) pushParam('phone', ph);
    pushParam('utm_source', 'host_sms');
    pushParam('utm_medium', 'direct');
    pushParam('utm_campaign', cmp);
    const qs = pairs.join('&');
    return `https://smarter.poker/i/${cleanCode}${qs ? `?${qs}` : ''}`;
}

function DataSourcesStrip({ dataSources, slowLoading, slowCached }) {
    if (!dataSources && !slowLoading) return null;
    const items = dataSources ? [
        { key: 'supabase', label: 'Supabase', ok: Boolean(dataSources.supabase) },
        { key: 'posthog', label: 'PostHog', ok: Boolean(dataSources.posthog) },
        { key: 'guidePosthog', label: 'Guide Key', ok: Boolean(dataSources.guidePosthog) },
        { key: 'imap', label: 'IMAP', ok: Boolean(dataSources.imap) },
        { key: 'resend', label: 'Resend', ok: Boolean(dataSources.resend) },
        { key: 'twilio', label: 'Twilio', ok: Boolean(dataSources.twilio) },
    ] : [];

    return (
        <section
            aria-label="Data Sources Status"
            data-testid="data-sources-strip"
            style={S.sourcesStrip}
        >
            <span style={S.sourcesTitle}>Data Sources</span>
            <div style={S.sourcesPills}>
                {items.map((item) => (
                    <span
                        key={item.key}
                        style={{
                            ...S.sourcePill,
                            borderColor: item.ok ? '#1d4ed8' : '#2b4663',
                            color: item.ok ? '#86d7fe' : '#94a3b8',
                        }}
                    >
                        {item.label}: {item.ok ? 'Connected' : 'Not Configured'}
                    </span>
                ))}
                {slowLoading ? (
                    <span style={{ ...S.sourcePill, borderColor: '#38bdf8', color: '#86daff' }}>
                        Analytics: Loading...
                    </span>
                ) : slowCached ? (
                    <span style={{ ...S.sourcePill, borderColor: '#2b4663', color: '#86daff' }}>
                        Analytics: Cached (2m)
                    </span>
                ) : null}
            </div>
        </section>
    );
}

function formatDeltaLabel(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return 'N/A';
    if (pct > 0) return `+${pct}%`;
    return `${pct}%`;
}

function SignupTrendCard({ trend }) {
    const series = Array.isArray(trend?.dailySeries) ? trend.dailySeries : [];
    const deltas = trend?.deltas || null;
    if (!deltas && series.length === 0) return null;
    const maxDay = series.reduce((m, row) => Math.max(m, Number(row.count || 0)), 1);

    return (
        <section
            id="signup-trend"
            aria-labelledby="signup-trend-title"
            data-testid="signup-trend-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="signup-trend-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        7-Day Real Human Signup Trend
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Day-By-Day Verified Human Signups (America/Chicago) With Period-Over-Period Deltas.
                    </p>
                </div>
                {deltas && (
                    <div style={S.badgeGroup}>
                        <span style={{ ...S.attrBadge, borderColor: deltas.dayDeltaPct >= 0 ? '#075985' : '#991b1b', color: deltas.dayDeltaPct >= 0 ? '#86d7fe' : '#fca5a5' }}>
                            24h Vs Prior 24h: {deltas.last24h} Vs {deltas.prior24h} ({formatDeltaLabel(deltas.dayDeltaPct)})
                        </span>
                        <span style={{ ...S.attrBadge, borderColor: deltas.weekDeltaPct >= 0 ? '#075985' : '#991b1b', color: deltas.weekDeltaPct >= 0 ? '#86d7fe' : '#fca5a5' }}>
                            7d Vs Prior 7d: {deltas.last7d} Vs {deltas.prior7d} ({formatDeltaLabel(deltas.weekDeltaPct)})
                        </span>
                    </div>
                )}
            </div>

            {series.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {series.map((day) => {
                        const cnt = Number(day.count || 0);
                        const pctWidth = cnt > 0 ? Math.max(4, Math.round((cnt / maxDay) * 100)) : 0;
                        return (
                            <div key={day.date} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 44px', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 12, color: '#bdd0e2', fontWeight: 600 }}>{day.label}</span>
                                <div style={{ height: 12, background: '#071321', border: '1px solid #1e3a57' }}>
                                    <div style={{ height: '100%', width: `${pctWidth}%`, background: '#38bdf8' }} />
                                </div>
                                <span style={{ fontSize: 13, fontWeight: 700, color: '#f2f7ff', textAlign: 'right' }}>{cnt}</span>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

function titleCaseProvider(raw) {
    const clean = String(raw || 'email').trim().toLowerCase();
    if (clean === 'google') return 'Google';
    if (clean === 'facebook') return 'Facebook';
    if (clean === 'email') return 'Email';
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Email';
}

function ProviderCompletionMatrixCard({ rows }) {
    const list = Array.isArray(rows) ? rows : [];
    const total = list.reduce((sum, r) => sum + Number(r?.signups || 0), 0);
    if (total === 0) return null;

    return (
        <section
            id="provider-completion"
            aria-labelledby="provider-completion-title"
            data-testid="provider-completion-matrix-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="provider-completion-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Completion Matrix By Auth Door (7 Days)
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Real Human Funnel From Signup Through Verified Email, Verified Phone, Club Join, First Hand Played, And Paid VIP. Test Accounts Are Left Out.
                    </p>
                </div>
                <span style={S.attrBadge}>Total Humans: {total}</span>
            </div>
            <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Completion Matrix By Auth Door">
                <table style={S.table}>
                    <thead>
                        <tr>
                            <th style={S.th}>Auth Door</th>
                            <th style={S.th}>Signups</th>
                            <th style={S.th}>Email Verified</th>
                            <th style={S.th}>Phone Verified</th>
                            <th style={S.th}>Club Joined</th>
                            <th style={S.th}>First Hand</th>
                            <th style={S.th}>Paid VIP</th>
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((r) => (
                            <tr key={r.provider}>
                                <td style={S.td}><strong>{titleCaseProvider(r.provider)}</strong></td>
                                <td style={S.td}>{Number(r.signups || 0)}</td>
                                <td style={S.td}>{Number(r.emailVerified || 0)} ({Number(r.emailVerifiedPct || 0)}%)</td>
                                <td style={S.td}>{Number(r.phoneVerified || 0)} ({Number(r.phoneVerifiedPct || 0)}%)</td>
                                <td style={S.td}>{Number(r.clubJoined || 0)} ({Number(r.clubJoinedPct || 0)}%)</td>
                                <td style={S.td}>{Number(r.firstHandPlayed || 0)} ({Number(r.firstHandPct || 0)}%)</td>
                                <td style={S.td}>{r.vipJoined == null ? 'Not Read' : `${Number(r.vipJoined)} (${Number(r.vipJoinedPct || 0)}%)`}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function RecentOperatorActionsCard({ actions, nowMs }) {
    const list = Array.isArray(actions) ? actions : [];
    const labelForAction = (act) => {
        const clean = String(act || '').replace(/^host_ticket_/, '');
        if (clean === 'mark_issued') return 'Marked Ticket Issued';
        if (clean === 'mark_duplicate') return 'Marked Duplicate';
        if (clean === 'mark_declined') return 'Marked Declined';
        if (clean === 'send_reminder') return 'Sent Ticket Reminder';
        if (clean === 'batch_send_reminder') return 'Sent Batch Reminders';
        if (clean === 'reconcile_queue') return 'Synced Queue Statuses';
        return clean || 'Operator Action';
    };

    return (
        <section
            id="operator-actions"
            aria-labelledby="operator-actions-title"
            data-testid="recent-operator-actions-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="operator-actions-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Recent Operator Actions
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Latest Audit Trail For Ticket Fulfillment, Reminders, And Queue Syncs.
                    </p>
                </div>
                <span style={S.attrBadge}>Entries: {list.length}</span>
            </div>
            {list.length === 0 ? (
                <p style={{ ...S.p, color: '#aabcc4' }}>No Ticket Operator Actions Recorded Yet.</p>
            ) : (
                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Recent Operator Actions">
                    <table style={S.table}>
                        <thead>
                            <tr>
                                <th style={S.th}>When</th>
                                <th style={S.th}>Action</th>
                                <th style={S.th}>Summary</th>
                            </tr>
                        </thead>
                        <tbody>
                            {list.map((item, idx) => {
                                const d = item?.details && typeof item.details === 'object' ? item.details : {};
                                const summaryParts = [];
                                if (d.username) summaryParts.push(`Player: ${d.username}`);
                                if (typeof d.sent === 'number') summaryParts.push(`Sent: ${d.sent}`);
                                if (typeof d.updated === 'number') summaryParts.push(`Synced: ${d.updated}`);
                                if (d.emailSent || d.smsSent) summaryParts.push(`Email: ${d.emailSent ? 'Yes' : 'No'} | SMS: ${d.smsSent ? 'Yes' : 'No'}`);
                                return (
                                    <tr key={item.id || idx}>
                                        <td style={S.td}>{fmtAge(item.created_at, nowMs)}</td>
                                        <td style={S.td}><strong>{labelForAction(item.action)}</strong></td>
                                        <td style={S.td}>{summaryParts.join(' | ') || 'Recorded'}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

function LatestRealSignupsCard({ signups, nowMs }) {
    const [copiedId, setCopiedId] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [providerFilter, setProviderFilter] = useState('all');
    const copyTimerRef = useRef(null);
    const rows = Array.isArray(signups) ? signups : [];
    const filteredRows = rows.filter((row) => {
        if (providerFilter !== 'all') {
            const p = String(row?.authProvider || 'email').toLowerCase();
            if (p !== providerFilter) return false;
        }
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        return [row?.username, row?.displayName, row?.authProvider, row?.emailStatus]
            .some((v) => String(v || '').toLowerCase().includes(q));
    });

    const handleExportCsv = () => {
        downloadSafeCsv(
            `real-signups-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Created At', 'Username', 'Display Name', 'Provider', 'Email Status', 'Phone Verified', 'Profile Completed', 'Hands Played'],
            filteredRows.map((r) => [
                r.createdAt || '',
                r.username || '',
                r.displayName || '',
                r.authProvider || 'email',
                r.emailStatus || (r.emailVerified ? 'verified' : 'unconfirmed'),
                r.phoneVerified ? 'Yes' : 'No',
                r.profileCompleted ? 'Yes' : 'No',
                Number(r.totalHandsPlayed || 0),
            ]),
        );
    };

    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    const copyUsername = (id, username) => {
        if (!username) return;
        const done = (ok) => {
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            setCopiedId(ok ? id : null);
            copyTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(username).then(() => done(true)).catch(() => done(fallbackCopyText(username)));
            return;
        }
        done(fallbackCopyText(username));
    };

    return (
        <section
            id="latest-signups"
            aria-labelledby="latest-signups-title"
            data-testid="latest-real-signups-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="latest-signups-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Latest Real Signups (Last 15)
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Human Accounts Only (Excludes Horses And Synthetic Probes). Zero Private Profile Fields Exposed.
                    </p>
                </div>
                <div style={S.badgeGroup}>
                    <span style={S.attrBadge}>Showing: {filteredRows.length} / {rows.length}</span>
                    {filteredRows.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            data-testid="export-signups-csv-btn"
                            style={S.actionBtnSecondary}
                        >
                            Export CSV
                        </button>
                    )}
                </div>
            </div>

            {rows.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
                    <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        onKeyDown={(e) => { if (e.key === 'Escape' && (searchTerm)) { e.preventDefault(); e.stopPropagation(); setSearchTerm(''); } }}
                        placeholder="Search Player, Provider, Or Status"
                        aria-label="Search Real Signups"
                        style={{ ...S.noteInput, minWidth: 220, flex: '1 1 220px' }}
                    />
                    {['all', 'google', 'facebook', 'email'].map((prov) => (
                        <button
                            key={prov}
                            type="button"
                            aria-pressed={providerFilter === prov}
                            onClick={() => setProviderFilter(prov)}
                            style={providerFilter === prov ? S.actionBtnPrimary : S.actionBtnSecondary}
                        >
                            {prov === 'all' ? 'All Doors' : titleCaseProvider(prov)}
                        </button>
                    ))}
                </div>
            )}

            {filteredRows.length === 0 ? (
                <p style={{ ...S.p, color: '#aabcc4' }}>{rows.length === 0 ? 'No Recent Human Signups Loaded Yet.' : 'No Signups Match The Current Filter.'}</p>
            ) : (
                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Latest Real Signups">
                    <table style={S.table}>
                        <thead>
                            <tr>
                                <th style={S.th}>When</th>
                                <th style={S.th}>Player</th>
                                <th style={S.th}>Provider</th>
                                <th style={S.th}>Verification</th>
                                <th style={S.th}>Activity</th>
                                <th style={S.th}>Copy</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.map((row, idx) => {
                                const rowKey = row.id || `${row.username || 'row'}-${idx}`;
                                const hands = Number(row.totalHandsPlayed || 0);
                                return (
                                    <tr key={rowKey}>
                                        <td style={S.td}>{fmtAge(row.createdAt, nowMs)}</td>
                                        <td style={S.td}>
                                            <div style={{ fontWeight: 700, color: '#f2f7ff' }}>{row.username || 'Pending Username'}</div>
                                            {row.displayName && <div style={{ fontSize: 12, color: '#aabcc4' }}>{row.displayName}</div>}
                                        </td>
                                        <td style={S.td}><code>{row.authProvider || 'email'}</code></td>
                                        <td style={S.td}>
                                            <div style={{ fontSize: 12, color: row.emailVerified ? '#86d7fe' : '#aabcc4' }}>
                                                Email: {row.emailVerified ? 'Verified' : (row.emailStatus === 'unproven' ? 'Pending Link' : 'Unconfirmed')}
                                            </div>
                                            <div style={{ fontSize: 12, color: row.phoneVerified ? '#86d7fe' : '#aabcc4' }}>
                                                Phone: {row.phoneVerified ? 'Verified' : 'Unverified'}
                                            </div>
                                        </td>
                                        <td style={S.td}>
                                            <span style={{ display: 'inline-block', padding: '2px 8px', background: hands > 0 ? '#075985' : (row.profileCompleted ? '#1d4ed8' : '#1e3a5f'), color: '#fff', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                                                {hands > 0 ? `${hands} Hands` : (row.profileCompleted ? 'Profile Done' : 'New Signup')}
                                            </span>
                                        </td>
                                        <td style={S.td}>
                                            {row.username ? (
                                                <button
                                                    type="button"
                                                    onClick={() => copyUsername(rowKey, row.username)}
                                                    style={S.actionBtnSecondary}
                                                >
                                                    {copiedId === rowKey ? 'Copied' : 'Copy Username'}
                                                </button>
                                            ) : (
                                                <span style={{ fontSize: 12, color: '#94a3b8' }}>-</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

function KingsClubTicketQueueCard({ tickets, adOfferHealth, adOfferRoi, selectedTicket, onRowUpdated, onRowsUpdated, onReconciled, nowMs }) {
    const [busyId, setBusyId] = useState(null);
    const [feedback, setFeedback] = useState(null);
    const [statusFilter, setStatusFilter] = useState('all');
    const [ticketSearch, setTicketSearch] = useState('');
    const [noteDrafts, setNoteDrafts] = useState({});
    const [copiedUserId, setCopiedUserId] = useState(null);
    const [capDraft, setCapDraft] = useState('');
    const [floorDraft, setFloorDraft] = useState('');
    const [mapAdIdDraft, setMapAdIdDraft] = useState('');
    const [mapOfferDraft, setMapOfferDraft] = useState('ticket35');
    const [mapLabelDraft, setMapLabelDraft] = useState('');
    const copyTimerRef = useRef(null);
    const roiRows = Array.isArray(adOfferRoi) ? adOfferRoi : [];
    const adOfferMapRows = Array.isArray(adOfferHealth?.adOfferMap) ? adOfferHealth.adOfferMap : [];

    useEffect(() => {
        if (adOfferHealth) {
            setCapDraft(String(adOfferHealth.dailyCap ?? 50));
            setFloorDraft(String(adOfferHealth.minPromoWallet ?? 5000));
        }
    }, [adOfferHealth?.dailyCap, adOfferHealth?.minPromoWallet]);
    const rows = Array.isArray(tickets) ? tickets : [];
    const pendingCount = rows.filter((r) => r.ticket_status === 'pending').length;
    const issuedCount = rows.filter((r) => r.ticket_status === 'issued').length;
    const flaggedCount = rows.filter((r) => r.risk_level === 'high' || r.risk_level === 'medium').length;
    const unplayedCount = rows.filter((r) => r.ticket_status === 'pending' && r.club_joined === true && r.first_hand_played !== true).length;
    const remindableRows = rows.filter((r) => r.ticket_status === 'pending' && !r.reminder_sent_at);
    const filteredRows = rows.filter((r) => {
        if (statusFilter === 'pending' && r.ticket_status !== 'pending') return false;
        if (statusFilter === 'issued' && r.ticket_status !== 'issued') return false;
        if (statusFilter === 'flagged' && !(r.risk_level === 'high' || r.risk_level === 'medium')) return false;
        if (statusFilter === 'unplayed' && !(r.ticket_status === 'pending' && r.club_joined === true && r.first_hand_played !== true)) return false;
        const q = ticketSearch.trim().toLowerCase();
        if (!q) return true;
        return [r.username, r.display_name, r.utm_campaign, r.utm_source, r.auth_method, r.notes]
            .some((v) => String(v || '').toLowerCase().includes(q));
    });

    const handleExportTicketsCsv = () => {
        downloadSafeCsv(
            `kings-club-tickets-${new Date().toISOString().slice(0, 10)}.csv`,
            ['Created At', 'Username', 'Display Name', 'Status', 'Auth Method', 'Club Joined', 'First Hand Played', 'Phone Verified', 'Reminder Sent', 'Risk Level', 'UTM Source', 'UTM Campaign', 'Notes'],
            filteredRows.map((r) => [
                r.created_at || '',
                r.username || '',
                r.display_name || '',
                r.ticket_status || 'pending',
                r.auth_method || '',
                r.club_joined ? 'Yes' : 'No',
                r.first_hand_played ? 'Yes' : 'No',
                r.phone_verified ? 'Yes' : 'No',
                r.reminder_sent_at || '',
                r.risk_level || 'low',
                r.utm_source || '',
                r.utm_campaign || '',
                r.notes || '',
            ]),
        );
    };

    const runBatchReminders = async () => {
        const targetIds = remindableRows.slice(0, 25).map((r) => r.id).filter(Boolean);
        if (targetIds.length === 0) return;
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
            if (!window.confirm(`Send Ticket Ready Reminders To ${targetIds.length} Unreminded Pending Player(s)?`)) return;
        }
        setBusyId('batch_reminder');
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const sendBatch = (bearer) => fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
                credentials: 'include',
                body: JSON.stringify({ action: 'batch_send_reminder', ids: targetIds }),
            });
            let res = await sendBatch(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await sendBatch(token);
                }
            }
            if (res.status === 401) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const json = await res.json().catch(() => ({}));
            if (res.status === 403 && json?.requiresMfa) {
                setFeedback({
                    type: 'error',
                    text: json.error || 'Second-Factor Verification Required For Batch Reminders.',
                    actionHref: buildMfaActionHref(Boolean(json.requiresEnrollment), '/admin/signup-health' + ticketQueryParam() + '#kings-club-tickets'),
                    actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', text: json?.error || `Batch Reminder Failed (HTTP ${res.status})` });
                return;
            }
            if (Array.isArray(json.updatedRows) && json.updatedRows.length > 0 && typeof onRowsUpdated === 'function') {
                onRowsUpdated(json.updatedRows);
            }
            setFeedback({
                type: 'ok',
                text: `Batch Reminders Complete: Sent ${Number(json.sent || 0)}, Already Sent ${Number(json.alreadySent || 0)}, Skipped ${Number(json.skipped || 0)}, Failed ${Number(json.failed || 0)}.`,
            });
        } catch {
            setFeedback({ type: 'error', text: 'Batch Reminder Request Failed.' });
        } finally {
            setBusyId(null);
        }
    };

    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    const copyTicketUsername = (rowId, username) => {
        if (!username) return;
        const finish = (ok) => {
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            setCopiedUserId(ok ? rowId : null);
            copyTimerRef.current = setTimeout(() => setCopiedUserId(null), 2000);
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(username).then(() => finish(true)).catch(() => finish(fallbackCopyText(username)));
            return;
        }
        finish(fallbackCopyText(username));
    };

    const runReconcile = async () => {
        setBusyId('reconcile');
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const sendReconcile = (bearer) => fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
                credentials: 'include',
                body: JSON.stringify({ action: 'reconcile_queue' }),
            });
            let res = await sendReconcile(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await sendReconcile(token);
                }
            }
            if (res.status === 401) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const json = await res.json().catch(() => ({}));
            if (res.status === 403 && json?.requiresMfa) {
                setFeedback({
                    type: 'error',
                    text: json.error || 'Second-Factor Verification Required To Sync Queue Statuses.',
                    actionHref: buildMfaActionHref(Boolean(json.requiresEnrollment), '/admin/signup-health#kings-club-tickets'),
                    actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', text: json?.error || 'Queue Sync Failed.' });
                return;
            }
            const r = json?.reconcile || {};
            setFeedback({
                type: 'success',
                text: `Synced ${Number(r.updated || 0)} Queue Row(s): ${Number(r.clubJoinedSynced || 0)} Club Joined, ${Number(r.phoneVerifiedSynced || 0)} Phone Verified, ${Number(r.firstHandSynced || 0)} First Hand.`,
            });
            if (typeof onReconciled === 'function') onReconciled();
        } catch {
            setFeedback({ type: 'error', text: 'Queue Sync Request Failed.' });
        } finally {
            setBusyId(null);
        }
    };

    const updateControls = async (patch) => {
        setBusyId('controls');
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const sendReq = (bearer) => fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${bearer}`,
                },
                credentials: 'include',
                body: JSON.stringify({ action: 'update_ad_offer_controls', ...patch }),
            });
            let res = await sendReq(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await sendReq(token);
                }
            }
            const json = await res.json().catch(() => ({}));
            if (res.status === 403 && json?.requiresMfa) {
                setFeedback({
                    type: 'error',
                    text: json.error || 'Second-Factor Verification Required For Auto-Payout Controls.',
                    actionHref: buildMfaActionHref(Boolean(json.requiresEnrollment), '/admin/signup-health#kings-club-tickets'),
                    actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', text: json.error || `Control Update Failed (HTTP ${res.status})` });
                return;
            }
            setFeedback({ type: 'ok', text: 'Auto-Payout Controls Saved.' });
            if (typeof onReconciled === 'function') onReconciled();
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Control Update Failed' });
        } finally {
            setBusyId(null);
        }
    };

    const saveAdOfferMapping = async () => {
        const cleanId = mapAdIdDraft.trim();
        if (!cleanId) {
            setFeedback({ type: 'error', text: 'Enter A Meta Ad ID Or Campaign ID First.' });
            return;
        }
        setBusyId('map_upsert');
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const sendReq = (bearer) => fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${bearer}`,
                },
                credentials: 'include',
                body: JSON.stringify({
                    action: 'upsert_ad_offer_map',
                    adOrCampaignId: cleanId,
                    offerType: mapOfferDraft,
                    label: mapLabelDraft.trim(),
                    backfill: true,
                }),
            });
            let res = await sendReq(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await sendReq(token);
                }
            }
            const json = await res.json().catch(() => ({}));
            if (res.status === 403 && json?.requiresMfa) {
                setFeedback({
                    type: 'error',
                    text: json.error || 'Second-Factor Verification Required For Ad Offer Mapping.',
                    actionHref: buildMfaActionHref(Boolean(json.requiresEnrollment), '/admin/signup-health#kings-club-tickets'),
                    actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', text: json?.error || 'Could Not Save Ad ID Offer Mapping.' });
                return;
            }
            setMapAdIdDraft('');
            setMapLabelDraft('');
            setFeedback({
                type: 'ok',
                text: `Mapped ${cleanId} To ${mapOfferDraft === 'ticket35' ? '35 Ticket' : '25 Chips'} (Backfilled ${Number(json?.backfilledLeads || 0)} Lead(s), Auto-Paid ${Number(json?.autoPaidCount || 0)}).`,
            });
            if (typeof onReconciled === 'function') onReconciled();
        } catch {
            setFeedback({ type: 'error', text: 'Ad Offer Mapping Request Failed.' });
        } finally {
            setBusyId(null);
        }
    };

    const removeAdOfferMapping = async (adOrCampaignId) => {
        if (!adOrCampaignId) return;
        setBusyId(`map_del_${adOrCampaignId}`);
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const res = await fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                credentials: 'include',
                body: JSON.stringify({ action: 'delete_ad_offer_map', adOrCampaignId }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setFeedback({ type: 'error', text: json?.error || 'Could Not Remove Ad ID Mapping.' });
                return;
            }
            setFeedback({ type: 'ok', text: `Removed Mapping For ${adOrCampaignId}.` });
            if (typeof onReconciled === 'function') onReconciled();
        } catch {
            setFeedback({ type: 'error', text: 'Remove Mapping Request Failed.' });
        } finally {
            setBusyId(null);
        }
    };

    const runAction = async (id, action, extraPayload = null) => {
        setBusyId(`${id}:${action}${extraPayload?.offerType ? `:${extraPayload.offerType}` : ''}`);
        setFeedback(null);
        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const noteText = Object.prototype.hasOwnProperty.call(noteDrafts, id)
                ? String(noteDrafts[id] || '').trim()
                : undefined;
            const payload = {
                id,
                action,
                ...(noteText !== undefined ? { notes: noteText } : {}),
                ...(extraPayload && typeof extraPayload === 'object' ? extraPayload : {}),
            };
            const sendReq = (bearer) => fetch('/api/admin/host-ticket-action', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${bearer}`,
                },
                credentials: 'include',
                body: JSON.stringify(payload),
            });
            let res = await sendReq(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await sendReq(token);
                }
            }
            if (res.status === 401) {
                await clearStaleAuthAndRedirect('/admin/signup-health');
                return;
            }
            const json = await res.json().catch(() => ({}));
            if (res.status === 403 && json?.requiresMfa) {
                setFeedback({
                    type: 'error',
                    text: json.error || 'Second-Factor Verification Required For Ticket Actions.',
                    actionHref: buildMfaActionHref(Boolean(json.requiresEnrollment), '/admin/signup-health' + ticketQueryParam() + '#kings-club-tickets'),
                    actionLabel: json.requiresEnrollment ? 'Enroll 2FA' : 'Verify 2FA',
                });
                return;
            }
            if (!res.ok) {
                setFeedback({ type: 'error', text: json.error || `Request Failed (HTTP ${res.status})` });
                return;
            }
            if (json.row && typeof onRowUpdated === 'function') {
                onRowUpdated(json.row);
            }
            if (noteText !== undefined) {
                setNoteDrafts((prev) => {
                    const next = { ...prev };
                    delete next[id];
                    return next;
                });
            }
            const labelMap = {
                mark_issued: 'Ticket Marked Issued.',
                mark_duplicate: 'Entry Marked Duplicate.',
                mark_declined: 'Entry Marked Declined.',
                approve_and_payout: 'Auto-Payout Disbursed From Midway Union Promo Wallet.',
                resend_verify_email: 'Fresh 6-Digit Email Verification Code Sent To Player.',
                send_reminder: json.alreadySent
                    ? 'Reminder Was Already Sent Earlier.'
                    : `Ticket Ready Reminder Sent (Email: ${json.emailSent ? 'Yes' : 'No'}, SMS: ${json.smsSent ? 'Yes' : 'No'}).`,
            };
            setFeedback({ type: 'ok', text: labelMap[action] || 'Updated.' });
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Action Failed' });
        } finally {
            setBusyId(null);
        }
    };

    const riskBg = (level) => (level === 'high' ? '#991b1b' : level === 'medium' ? '#713f12' : '#075985');
    const statusBg = (st) => (st === 'issued' ? '#075985' : st === 'duplicate' || st === 'declined' ? '#991b1b' : '#1d4ed8');
    const filterOptions = [
        { key: 'all', label: `All (${rows.length})` },
        { key: 'pending', label: `Pending (${pendingCount})` },
        { key: 'unplayed', label: `Joined / 0 Hands (${unplayedCount})` },
        { key: 'issued', label: `Issued (${issuedCount})` },
        { key: 'flagged', label: `Flagged (${flaggedCount})` },
    ];

    return (
        <section
            id="kings-club-tickets"
            aria-labelledby="kings-club-tickets-title"
            data-testid="kings-club-ticket-queue-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="kings-club-tickets-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        {selectedTicket ? 'Selected Kings Club Ticket' : 'Pending Kings Club Tickets'}
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        {selectedTicket
                            ? <a href="/admin/signup-health#kings-club-tickets" style={{ color: '#bfdbfe' }}>View Recent Tickets</a>
                            : 'Live Invite Signups Ready For Host Ticket Fulfillment And Duplicate Review.'}
                    </p>
                </div>
                <div style={S.badgeGroup}>
                    <span style={S.attrBadge}>Pending: {pendingCount}</span>
                    <span style={S.attrBadge}>Issued: {issuedCount}</span>
                    <span style={S.attrBadge}>Risk Flagged: {flaggedCount}</span>
                    <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={runReconcile}
                        data-testid="sync-ticket-queue-btn"
                        style={{ ...S.actionBtnSecondary, opacity: busyId !== null ? 0.6 : 1 }}
                    >
                        {busyId === 'reconcile' ? 'Syncing...' : 'Sync Queue Statuses'}
                    </button>
                    {!selectedTicket && remindableRows.length > 0 && (
                        <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={runBatchReminders}
                            data-testid="batch-send-reminders-btn"
                            style={{ ...S.actionBtnPrimary, opacity: busyId !== null ? 0.6 : 1 }}
                        >
                            {busyId === 'batch_reminder' ? 'Sending...' : `Send Pending Reminders (${Math.min(remindableRows.length, 25)})`}
                        </button>
                    )}
                    {filteredRows.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportTicketsCsv}
                            data-testid="export-tickets-csv-btn"
                            style={S.actionBtnSecondary}
                        >
                            Export CSV
                        </button>
                    )}
                    <a href="/hub/club-arena/clubs/kings-club" style={{ ...S.attrBadge, textDecoration: 'none', color: '#00D4FF' }}>
                        Open Kings Club
                    </a>
                </div>
            </div>

            {adOfferHealth && !selectedTicket && (
                <div
                    data-testid="ad-offer-health-controls"
                    style={{
                        marginBottom: 16,
                        padding: 14,
                        border: '1px solid #2b4663',
                        background: '#081423',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                    }}
                >
                    {(adOfferHealth.preflight?.platformFrozen
                        || adOfferHealth.pausedAll
                        || adOfferHealth.pausedChips25
                        || adOfferHealth.pausedTicket35
                        || Number(adOfferHealth.preflight?.dailyCapUtilizationPct || 0) >= 80
                        || Number(adOfferHealth.preflight?.failedAwards24h || 0) > 0) && (
                        <div
                            data-testid="ad-offer-preflight-banner"
                            role="status"
                            style={{
                                padding: '8px 12px',
                                border: `1px solid ${adOfferHealth.pausedAll || Number(adOfferHealth.preflight?.failedAwards24h || 0) > 0 ? '#991b1b' : '#38bdf8'}`,
                                background: adOfferHealth.pausedAll || Number(adOfferHealth.preflight?.failedAwards24h || 0) > 0 ? 'rgba(153,27,27,0.22)' : '#0b1d33',
                                color: '#f2f7ff',
                                fontSize: 12,
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 12,
                                alignItems: 'center',
                            }}
                        >
                            {adOfferHealth.preflight?.platformFrozen && (
                                <span style={{ fontWeight: 700, color: '#86d7fe' }}>
                                    Scheduled Cutover Break Active - Held Payouts Auto-Settle At :05
                                    {Number(adOfferHealth.preflight?.breakHeldUnsettled || 0) > 0
                                        ? ` (${adOfferHealth.preflight.breakHeldUnsettled} Held)`
                                        : ''}
                                </span>
                            )}
                            {(adOfferHealth.pausedAll || adOfferHealth.pausedChips25 || adOfferHealth.pausedTicket35) && (
                                <span style={{ fontWeight: 700, color: '#fca5a5' }}>
                                    Pause Switch Active: {[
                                        adOfferHealth.pausedAll ? 'All' : null,
                                        adOfferHealth.pausedChips25 ? '25 Chips' : null,
                                        adOfferHealth.pausedTicket35 ? '35 Ticket' : null,
                                    ].filter(Boolean).join(', ')}
                                </span>
                            )}
                            {Number(adOfferHealth.preflight?.dailyCapUtilizationPct || 0) >= 80 && (
                                <span style={{ color: '#86d7fe' }}>
                                    Daily Cap Utilization: {adOfferHealth.preflight.dailyCapUtilizationPct}%
                                </span>
                            )}
                            {Number(adOfferHealth.preflight?.failedAwards24h || 0) > 0 && (
                                <span style={{ color: '#fca5a5' }}>
                                    Failed Awards (24h): {adOfferHealth.preflight.failedAwards24h} (Auto-Retried Every 30m)
                                </span>
                            )}
                        </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <span style={{ ...S.attrBadge, borderColor: '#38bdf8', color: '#a5dcfb' }}>
                                Today Auto-Paid: {adOfferHealth.todayPaid} / {adOfferHealth.dailyCap}
                            </span>
                            <span style={S.attrBadge}>
                                Promo Wallet: {adOfferHealth.promoWalletBalance != null ? Math.floor(adOfferHealth.promoWalletBalance).toLocaleString() : 'Unknown'} Chips (Floor: {Number(adOfferHealth.minPromoWallet || 0).toLocaleString()})
                            </span>
                            <span style={S.attrBadge}>Pending Phone: {adOfferHealth.pendingPhone}</span>
                            <span style={S.attrBadge}>Pending Email: {adOfferHealth.pendingEmail}</span>
                            <span style={{ ...S.attrBadge, color: adOfferHealth.manualReview > 0 ? '#fca5a5' : '#bdd0e2' }}>
                                Manual Review: {adOfferHealth.manualReview}
                            </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => updateControls({ pausedAll: !adOfferHealth.pausedAll })}
                                style={adOfferHealth.pausedAll ? S.actionBtnDanger : S.actionBtnSecondary}
                            >
                                {adOfferHealth.pausedAll ? 'Resume All Auto-Payouts' : 'Pause All Auto-Payouts'}
                            </button>
                            <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => updateControls({ pausedChips25: !adOfferHealth.pausedChips25 })}
                                style={adOfferHealth.pausedChips25 ? S.actionBtnDanger : S.actionBtnSecondary}
                            >
                                {adOfferHealth.pausedChips25 ? 'Resume 25 Chips' : 'Pause 25 Chips'}
                            </button>
                            <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => updateControls({ pausedTicket35: !adOfferHealth.pausedTicket35 })}
                                style={adOfferHealth.pausedTicket35 ? S.actionBtnDanger : S.actionBtnSecondary}
                            >
                                {adOfferHealth.pausedTicket35 ? 'Resume 35 Ticket' : 'Pause 35 Ticket'}
                            </button>
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 12, color: '#cbd5e1' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span>Daily Cap:</span>
                            <input
                                type="number"
                                min={0}
                                max={500}
                                value={capDraft}
                                onChange={(e) => setCapDraft(e.target.value)}
                                style={{ ...S.builderInput, width: 76, padding: '4px 8px', fontSize: 12 }}
                            />
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span>Promo Wallet Floor:</span>
                            <input
                                type="number"
                                min={0}
                                max={1000000}
                                step={100}
                                value={floorDraft}
                                onChange={(e) => setFloorDraft(e.target.value)}
                                style={{ ...S.builderInput, width: 104, padding: '4px 8px', fontSize: 12 }}
                            />
                        </label>
                        <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => updateControls({ dailyCap: Number(capDraft), minPromoWallet: Number(floorDraft) })}
                            style={S.actionBtnPrimary}
                        >
                            {busyId === 'controls' ? 'Saving...' : 'Save Limits'}
                        </button>
                    </div>
                    <div
                        data-testid="ad-offer-id-mapper"
                        style={{
                            borderTop: '1px solid #1e334a',
                            paddingTop: 10,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            fontSize: 12,
                            color: '#cbd5e1',
                        }}
                    >
                        <div style={{ fontWeight: 700, color: '#e2e8f0' }}>
                            Meta Ad ID Offer Mapper (Auto-Backfills Last 14 Days)
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <input
                                type="text"
                                value={mapAdIdDraft}
                                onChange={(e) => setMapAdIdDraft(e.target.value)}
                                placeholder="Meta Ad ID Or Campaign ID"
                                aria-label="Meta Ad ID Or Campaign ID"
                                style={{ ...S.builderInput, width: 210, padding: '5px 8px', fontSize: 12 }}
                            />
                            <select
                                value={mapOfferDraft}
                                onChange={(e) => setMapOfferDraft(e.target.value)}
                                aria-label="Mapped Offer Type"
                                style={{ ...S.builderInput, width: 150, padding: '5px 8px', fontSize: 12 }}
                            >
                                <option value="ticket35">35 Free Ticket</option>
                                <option value="chips25">25 Free Chips</option>
                            </select>
                            <input
                                type="text"
                                value={mapLabelDraft}
                                onChange={(e) => setMapLabelDraft(e.target.value)}
                                placeholder="Optional Ad Label"
                                aria-label="Optional Ad Label"
                                style={{ ...S.builderInput, width: 190, padding: '5px 8px', fontSize: 12 }}
                            />
                            <button
                                type="button"
                                disabled={busyId !== null || !mapAdIdDraft.trim()}
                                onClick={saveAdOfferMapping}
                                style={S.actionBtnPrimary}
                            >
                                {busyId === 'map_upsert' ? 'Mapping...' : 'Map Ad ID & Backfill'}
                            </button>
                        </div>
                        {adOfferMapRows.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {adOfferMapRows.map((m) => (
                                    <span
                                        key={m.ad_or_campaign_id}
                                        style={{
                                            ...S.attrBadge,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 6,
                                            fontSize: 12,
                                        }}
                                    >
                                        <span>
                                            {m.ad_or_campaign_id} ({m.offer_type === 'ticket35' ? '35 Ticket' : '25 Chips'})
                                            {m.label ? ` · ${m.label}` : ''}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={busyId !== null}
                                            onClick={() => removeAdOfferMapping(m.ad_or_campaign_id)}
                                            aria-label={`Remove Mapping ${m.ad_or_campaign_id}`}
                                            style={{
                                                background: 'transparent',
                                                border: 0,
                                                color: '#fda4af',
                                                cursor: 'pointer',
                                                fontSize: 12,
                                                fontWeight: 700,
                                                padding: '0 2px',
                                            }}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, alignItems: 'center' }} role="group" aria-label="Filter Ticket Queue">
                <input
                    type="search"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (ticketSearch)) { e.preventDefault(); e.stopPropagation(); setTicketSearch(''); } }}
                    placeholder="Search Ticket Queue By Player, Campaign, Or Note"
                    aria-label="Search Ticket Queue"
                    style={{ ...S.noteInput, minWidth: 220, flex: '1 1 220px' }}
                />
                {filterOptions.map((opt) => (
                    <button
                        key={opt.key}
                        type="button"
                        aria-pressed={statusFilter === opt.key}
                        onClick={() => setStatusFilter(opt.key)}
                        style={statusFilter === opt.key ? S.actionBtnPrimary : S.actionBtnSecondary}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>

            {feedback && (
                <div
                    role={feedback.type === 'error' ? 'alert' : 'status'}
                    style={{
                        padding: '10px 14px',
                        marginBottom: 14,
                        border: `1px solid ${feedback.type === 'error' ? '#991b1b' : '#075985'}`,
                        background: feedback.type === 'error' ? 'rgba(153,27,27,0.22)' : 'rgba(7,89,133,0.22)',
                        color: '#f2f7ff',
                        fontSize: 13,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                    }}
                >
                    <span>{feedback.text}</span>
                    {feedback.actionHref && (
                        <a href={feedback.actionHref} style={{ ...S.actionBtnPrimary, textDecoration: 'none' }}>
                            {feedback.actionLabel || 'Continue'}
                        </a>
                    )}
                </div>
            )}

            {filteredRows.length === 0 ? (
                <p style={{ ...S.p, color: '#aabcc4' }}>
                    {rows.length === 0
                        ? (selectedTicket ? 'This Ticket Is No Longer Available.' : 'No Kings Club Ticket Queue Signups Recorded Yet.')
                        : 'No Ticket Entries Match The Selected Filter.'}
                </p>
            ) : (
                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Pending Kings Club Tickets">
                    <table style={S.table}>
                        <thead>
                            <tr>
                                <th style={S.th}>When</th>
                                <th style={S.th}>Player</th>
                                <th style={S.th}>Method</th>
                                <th style={S.th}>Readiness</th>
                                <th style={S.th}>Risk</th>
                                <th style={S.th}>Campaign</th>
                                <th style={S.th}>Status</th>
                                <th style={S.th}>Notes &amp; Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.map((row) => {
                                const flags = Array.isArray(row.risk_flags) ? row.risk_flags : [];
                                const isRejected = row.ticket_status === 'duplicate' || row.ticket_status === 'declined';
                                const isIssuing = busyId === `${row.id}:mark_issued`;
                                const isSending = busyId === `${row.id}:send_reminder`;
                                const isMarkingDup = busyId === `${row.id}:mark_duplicate`;
                                const isDeclining = busyId === `${row.id}:mark_declined`;
                                const reminderDisabled = busyId !== null || Boolean(row.reminder_sent_at) || isRejected;
                                const noteVal = Object.prototype.hasOwnProperty.call(noteDrafts, row.id)
                                    ? noteDrafts[row.id]
                                    : (row.notes || '');
                                return (
                                    <tr key={row.id}>
                                        <td style={S.td}>{fmtAge(row.created_at, nowMs)}</td>
                                        <td style={S.td}>
                                            <div style={{ fontWeight: 700, color: '#f2f7ff' }}>{row.username || 'Pending Username'}</div>
                                            {row.display_name && <div style={{ fontSize: 12, color: '#aabcc4' }}>{row.display_name}</div>}
                                            {row.username && (
                                                <button
                                                    type="button"
                                                    onClick={() => copyTicketUsername(row.id, row.username)}
                                                    style={{ ...S.inlineRefreshBtn, fontSize: 12, marginTop: 4 }}
                                                >
                                                    {copiedUserId === row.id ? 'Copied' : 'Copy Username'}
                                                </button>
                                            )}
                                        </td>
                                        <td style={S.td}><code>{row.auth_method || 'unknown'}</code></td>
                                        <td style={S.td}>
                                            <div style={{ fontSize: 12, color: row.club_joined ? '#f4f8ff' : '#bdd0e2' }}>
                                                Club: {row.club_joined ? 'Joined' : 'Pending'}
                                            </div>
                                            <div style={{ fontSize: 12, color: row.phone_verified ? '#86d7fe' : '#aabcc4' }}>
                                                Phone: {row.phone_verified ? 'Verified' : 'Unverified'}
                                            </div>
                                            <div style={{ fontSize: 12, color: row.email_verified ? '#86d7fe' : '#aabcc4' }}>
                                                Email: {row.email_verified ? 'Verified' : 'Unverified'}
                                            </div>
                                            {row.email_bounce_reason && (
                                                <div style={{ fontSize: 12, color: '#fca5a5', fontWeight: 700 }}>
                                                    Bounced: {row.email_bounce_reason}
                                                </div>
                                            )}
                                            <div style={{ fontSize: 12, color: row.first_hand_played ? '#86d7fe' : '#aabcc4' }}>
                                                First Hand: {row.first_hand_played ? 'Played' : 'Pending'}
                                            </div>
                                        </td>
                                        <td style={S.td}>
                                            <span style={{ display: 'inline-block', padding: '2px 8px', background: riskBg(row.risk_level), color: '#fff', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                                                {row.risk_level || 'low'}
                                            </span>
                                            {flags.length > 0 && (
                                                <div style={{ fontSize: 12, color: '#fca5a5', marginTop: 4 }}>{flags.join(', ')}</div>
                                            )}
                                        </td>
                                        <td style={S.td}>
                                            <div style={{ fontSize: 12, color: '#bdd0e2' }}>{row.utm_campaign || 'Direct'}</div>
                                            {row.utm_content && <div style={{ fontSize: 12, color: '#aabcc4' }}>{row.utm_content}</div>}
                                        </td>
                                        <td style={S.td}>
                                            <span style={{ display: 'inline-block', padding: '2px 8px', background: statusBg(row.ticket_status), color: '#fff', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                                                {row.auto_payout_status === 'auto_issued' ? 'Auto-Issued' : (row.ticket_status || 'pending')}
                                            </span>
                                            {row.offer_type && (
                                                <div style={{ fontSize: 12, fontWeight: 700, color: row.offer_type === 'chips25' ? '#f4f8ff' : '#86daff', marginTop: 4 }}>
                                                    {row.offer_type === 'chips25' ? '25 Free Chips' : '35 Free Ticket'}
                                                </div>
                                            )}
                                            {row.auto_payout_expires_at && (
                                                <div style={{ fontSize: 12, color: '#aabcc4', marginTop: 2 }}>
                                                    Exp: {new Date(row.auto_payout_expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                                </div>
                                            )}
                                            {row.hold_reason && (
                                                <div style={{ fontSize: 12, color: '#fca5a5', marginTop: 2 }}>
                                                    Hold: {row.hold_reason}
                                                </div>
                                            )}
                                        </td>
                                        <td style={S.td}>
                                            <input
                                                type="text"
                                                aria-label={`Notes For ${row.username || 'Player'}`}
                                                placeholder="Optional Host Note"
                                                maxLength={240}
                                                value={noteVal}
                                                onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))}
                                                style={{ ...S.builderInput, padding: '6px 10px', marginBottom: 8, minWidth: 160 }}
                                            />
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                                {row.ticket_status !== 'issued' && row.offer_type && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => runAction(row.id, 'approve_and_payout')}
                                                        style={{ ...S.actionBtnPrimary, background: '#0284c7', borderColor: '#38bdf8', opacity: busyId !== null ? 0.6 : 1 }}
                                                    >
                                                        {busyId === `${row.id}:approve_and_payout` ? 'Paying...' : `Auto-Pay ${row.offer_type === 'chips25' ? '25 Chips' : '35 Ticket'}`}
                                                    </button>
                                                )}
                                                {row.ticket_status !== 'issued' && !row.offer_type && !isRejected && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled={busyId !== null}
                                                            onClick={() => runAction(row.id, 'approve_and_payout', { offerType: 'chips25' })}
                                                            style={{ ...S.actionBtnPrimary, background: '#0284c7', borderColor: '#38bdf8', opacity: busyId !== null ? 0.6 : 1 }}
                                                        >
                                                            {busyId === `${row.id}:approve_and_payout:chips25` ? 'Paying...' : 'Pay 25 Chips'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={busyId !== null}
                                                            onClick={() => runAction(row.id, 'approve_and_payout', { offerType: 'ticket35' })}
                                                            style={{ ...S.actionBtnPrimary, background: '#0369a1', borderColor: '#38bdf8', opacity: busyId !== null ? 0.6 : 1 }}
                                                        >
                                                            {busyId === `${row.id}:approve_and_payout:ticket35` ? 'Paying...' : 'Pay 35 Ticket'}
                                                        </button>
                                                    </>
                                                )}
                                                {!isRejected && row.email_verified !== true && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => runAction(row.id, 'resend_verify_email')}
                                                        style={{ ...S.actionBtnSecondary, opacity: busyId !== null ? 0.6 : 1 }}
                                                    >
                                                        {busyId === `${row.id}:resend_verify_email` ? 'Sending...' : 'Resend Email Code'}
                                                    </button>
                                                )}
                                                {row.ticket_status !== 'issued' && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => runAction(row.id, 'mark_issued')}
                                                        style={{ ...S.actionBtnPrimary, opacity: busyId !== null ? 0.6 : 1 }}
                                                    >
                                                        {isIssuing ? 'Saving...' : 'Mark Ticket Sent'}
                                                    </button>
                                                )}
                                                {!isRejected && (
                                                    <button
                                                        type="button"
                                                        disabled={reminderDisabled}
                                                        onClick={() => runAction(row.id, 'send_reminder')}
                                                        style={{ ...S.actionBtnSecondary, opacity: reminderDisabled ? 0.55 : 1 }}
                                                    >
                                                        {isSending ? 'Sending...' : row.reminder_sent_at ? 'Reminder Sent' : 'Send Reminder'}
                                                    </button>
                                                )}
                                                {row.ticket_status === 'pending' && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => runAction(row.id, 'mark_duplicate')}
                                                        style={{ ...S.actionBtnDanger, opacity: busyId !== null ? 0.6 : 1 }}
                                                    >
                                                        {isMarkingDup ? 'Saving...' : 'Duplicate'}
                                                    </button>
                                                )}
                                                {row.ticket_status === 'pending' && (
                                                    <button
                                                        type="button"
                                                        disabled={busyId !== null}
                                                        onClick={() => runAction(row.id, 'mark_declined')}
                                                        style={{ ...S.actionBtnDanger, opacity: busyId !== null ? 0.6 : 1 }}
                                                    >
                                                        {isDeclining ? 'Saving...' : 'Decline'}
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {roiRows.length > 0 && !selectedTicket && (
                <div style={{ marginTop: 18 }} data-testid="ad-offer-roi-table">
                    <h3 style={S.attrSubhead}>Ad-Offer Auto-Payout ROI (Last 30 Days)</h3>
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Ad Offer ROI">
                        <table style={S.table}>
                            <thead>
                                <tr>
                                    <th style={S.th}>Ad ID Or Campaign</th>
                                    <th style={S.th}>Offer</th>
                                    <th style={S.th}>Signups</th>
                                    <th style={S.th}>Auto-Paid</th>
                                    <th style={S.th}>Played 1+ Hand</th>
                                    <th style={S.th}>Played 50+ Hands</th>
                                    <th style={S.th}>Promo Chips Cost</th>
                                </tr>
                            </thead>
                            <tbody>
                                {roiRows.map((r) => (
                                    <tr key={r.key}>
                                        <td style={S.td}><code>{r.adOrCampaign}</code></td>
                                        <td style={S.td}>{r.offerType === 'chips25' ? '25 Chips' : r.offerType === 'ticket35' ? '35 Ticket' : r.offerType}</td>
                                        <td style={S.td}>{r.signups}</td>
                                        <td style={S.td}>{r.autoPaid}</td>
                                        <td style={S.td}>{r.played1Plus}</td>
                                        <td style={S.td}>{r.played50Plus}</td>
                                        <td style={S.td}>{Number(r.promoChipsCost || 0).toLocaleString()} Chips</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </section>
    );
}

function csvSafeCell(value) {
    const raw = String(value ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
}

function downloadSafeCsv(filename, headers, rows) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const lines = [
        headers.map(csvSafeCell).join(','),
        ...rows.map((r) => r.map(csvSafeCell).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fallbackCopyText(value) {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = String(value || '');
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    let copied = false;
    try {
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch (_e) {
        copied = false;
    } finally {
        ta.remove();
    }
    return copied;
}

function PersonalInviteLinkBuilderCard() {
    const [inviteCode, setInviteCode] = useState('ZG9YGMZ');
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [campaign, setCampaign] = useState('kings_club_host_sms');
    const [offerType, setOfferType] = useState('');
    const [bulkCsv, setBulkCsv] = useState('');
    const [copyStatus, setCopyStatus] = useState(null);
    const copyTimerRef = useRef(null);

    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    const showCopyStatus = (ok, text) => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        setCopyStatus({ ok, text });
        copyTimerRef.current = setTimeout(() => setCopyStatus(null), 2800);
    };

    const basePersonalUrl = buildPersonalInviteLink({ inviteCode, firstName, lastName, email, phone, campaign });
    const personalUrl = offerType ? `${basePersonalUrl}${basePersonalUrl.includes('?') ? '&' : '?'}offer=${encodeURIComponent(offerType)}` : basePersonalUrl;
    const greeting = firstName.trim() || 'there';
    const textStep1 = offerType === 'chips25'
        ? `Hey ${greeting}, it is Dan from Kings Club on Smarter.Poker. Still want your 25 free Bankroll Builder chips? Reply YES and I will send your personal invite link.`
        : offerType === 'ticket35'
            ? `Hey ${greeting}, it is Dan from Kings Club on Smarter.Poker. Still want your 35 free tournament ticket? Reply YES and I will send your personal invite link.`
            : `Hey ${greeting}, it is Dan from Kings Club on Smarter.Poker. Still want me to hold your tournament ticket for the next event? Reply YES and I will send your personal invite link.`;
    const textStep2 = offerType === 'chips25'
        ? `Awesome ${greeting}, here is your personal Kings Club link (info prefilled): ${personalUrl} - once you verify your phone & email, your 25 free Bankroll Builder chips drop right into your KINGS CLUB wallet automatically!`
        : offerType === 'ticket35'
            ? `Awesome ${greeting}, here is your personal Kings Club link (info prefilled): ${personalUrl} - once you verify your phone & email, your 35 free tournament ticket (valid 30 days) drops right into your KINGS CLUB Cashier automatically!`
            : `Awesome ${greeting}, here is your personal Kings Club invite link (your info is already filled in, just tap Continue with Google or Facebook and text me your username when done): ${personalUrl}`;

    const copyText = (value, label) => {
        const tryFallback = () => {
            if (fallbackCopyText(value)) {
                showCopyStatus(true, `Copied: ${label}`);
            } else {
                showCopyStatus(false, `Copy Failed (${label})`);
            }
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(value).then(() => {
                showCopyStatus(true, `Copied: ${label}`);
            }).catch(() => {
                tryFallback();
            });
            return;
        }
        tryFallback();
    };

    const bulkRows = bulkCsv
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 50)
        .map((line, index) => {
            const parts = line.split(',').map((p) => p.trim());
            const rowFirst = parts[0] || '';
            const rowLast = parts[1] || '';
            const rowEmail = parts[2] || '';
            const rowPhone = parts[3] || '';
            return {
                key: `${index}-${rowFirst}-${rowEmail}`,
                firstName: rowFirst,
                lastName: rowLast,
                email: rowEmail,
                url: (() => {
                    const u = buildPersonalInviteLink({
                        inviteCode,
                        firstName: rowFirst,
                        lastName: rowLast,
                        email: rowEmail,
                        phone: rowPhone,
                        campaign,
                    });
                    return offerType ? `${u}${u.includes('?') ? '&' : '?'}offer=${encodeURIComponent(offerType)}` : u;
                })(),
            };
        });

    return (
        <section
            id="personal-invite-link-builder"
            aria-labelledby="personal-invite-builder-title"
            data-testid="personal-invite-link-builder"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="personal-invite-builder-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Personal Invite Link &amp; SMS Builder
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Build Pre-Filled Route A Links And Two-Step Texts That Convert Cold Leads Into Players.
                    </p>
                </div>
                {copyStatus && (
                    <span
                        role={copyStatus.ok ? 'status' : 'alert'}
                        style={{
                            ...S.attrBadge,
                            borderColor: copyStatus.ok ? '#86d7fe' : '#991b1b',
                            color: copyStatus.ok ? '#86d7fe' : '#fca5a5',
                        }}
                    >
                        {copyStatus.text}
                    </span>
                )}
            </div>

            <div style={S.builderGrid}>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Auto-Payout Offer</span>
                    <select
                        value={offerType}
                        onChange={(e) => setOfferType(e.target.value)}
                        style={S.builderInput}
                    >
                        <option value="">Standard Invite (No Auto-Payout)</option>
                        <option value="chips25">25 Free Bankroll Builder Chips</option>
                        <option value="ticket35">35 Free Tournament Ticket (30 Days)</option>
                    </select>
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Invite Code</span>
                    <input type="text" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} style={S.builderInput} />
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>First Name</span>
                    <input type="text" placeholder="Alex" value={firstName} onChange={(e) => setFirstName(e.target.value)} style={S.builderInput} />
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Last Name</span>
                    <input type="text" placeholder="Rivera" value={lastName} onChange={(e) => setLastName(e.target.value)} style={S.builderInput} />
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Email</span>
                    <input type="email" placeholder="alex@example.com" value={email} onChange={(e) => setEmail(e.target.value)} style={S.builderInput} />
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Phone</span>
                    <input type="tel" placeholder="5551234567" value={phone} onChange={(e) => setPhone(e.target.value)} style={S.builderInput} />
                </label>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Campaign Tag</span>
                    <input type="text" value={campaign} onChange={(e) => setCampaign(e.target.value)} style={S.builderInput} />
                </label>
            </div>

            <div style={{ marginTop: 14, background: '#071321', border: '1px solid #2b4663', padding: 12 }}>
                <div style={S.attrLabel}>Generated Personal Link</div>
                <code style={{ display: 'block', marginTop: 6, color: '#38bdf8', fontSize: 13, wordBreak: 'break-all' }}>
                    {personalUrl}
                </code>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                    <button type="button" onClick={() => copyText(personalUrl, 'Personal Link')} style={S.actionBtnPrimary}>
                        Copy Personal Link
                    </button>
                    <button type="button" onClick={() => copyText(textStep1, 'Text 1 (Get A Yes)')} style={S.actionBtnSecondary}>
                        Copy Text 1 (Get A Yes)
                    </button>
                    <button type="button" onClick={() => copyText(textStep2, 'Text 2 (Personal Link)')} style={S.actionBtnSecondary}>
                        Copy Text 2 (Personal Link)
                    </button>
                </div>
            </div>

            <div style={{ marginTop: 14 }}>
                <label style={S.builderField}>
                    <span style={S.attrLabel}>Bulk CSV Leads (First,Last,Email,Phone Per Line)</span>
                    <textarea
                        rows={3}
                        placeholder="Alex,Rivera,alex@example.com,5551234567"
                        value={bulkCsv}
                        onChange={(e) => setBulkCsv(e.target.value)}
                        style={{ ...S.builderInput, fontFamily: 'monospace', resize: 'vertical' }}
                    />
                </label>
                {bulkRows.length > 0 && (
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Bulk Personal Invite Links" style={{ marginTop: 10 }}>
                        <table style={S.table}>
                            <thead>
                                <tr>
                                    <th style={S.th}>Lead</th>
                                    <th style={S.th}>Personal Link</th>
                                    <th style={S.th}>Copy</th>
                                </tr>
                            </thead>
                            <tbody>
                                {bulkRows.map((row) => (
                                    <tr key={row.key}>
                                        <td style={S.td}>{[row.firstName, row.lastName].filter(Boolean).join(' ') || row.email || 'Lead'}</td>
                                        <td style={{ ...S.td, wordBreak: 'break-all', fontSize: 12 }}><code>{row.url}</code></td>
                                        <td style={S.td}>
                                            <button type="button" onClick={() => copyText(row.url, row.firstName || 'Link')} style={S.actionBtnSecondary}>
                                                Copy
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </section>
    );
}

function KingsClubAdFunnelCard({ funnel, metaLeadPipeline, clientAuthErrors, smsOtpDelivery, retentionSummary }) {
    const totals = funnel?.totals || { click: 0, view_step1: 0, oauth_tap: 0, step2_reached: 0, signup_completed: 0, club_joined: 0, first_hand: 0 };
    const diagnostics = funnel?.diagnostics || {};
    const health = funnel?.health || null;
    const adIdLeaderboard = Array.isArray(funnel?.adIdLeaderboard) ? funnel.adIdLeaderboard : [];
    const campaigns = Array.isArray(funnel?.campaigns) ? funnel.campaigns : [];
    const providers = Array.isArray(funnel?.providers) ? funnel.providers : [];
    const byBrowser = Array.isArray(funnel?.byBrowser) ? funnel.byBrowser : [];
    const stages = [
        { key: 'click', label: 'Invite Clicks', count: Number(totals.click || 0), accent: '#38bdf8' },
        { key: 'view_step1', label: 'Signup Viewed', count: Number(totals.view_step1 || 0), accent: '#0ea5e9' },
        { key: 'oauth_tap', label: 'Social / Email Tap', count: Number(totals.oauth_tap || 0), accent: '#00D4FF' },
        { key: 'step2_reached', label: 'Step 2 Reached', count: Number(totals.step2_reached || 0), accent: '#86daff' },
        { key: 'signup_completed', label: 'Accounts Finished', count: Number(totals.signup_completed || 0), accent: '#f4f8ff' },
        { key: 'club_joined', label: 'Kings Club Joined', count: Number(totals.club_joined || 0), accent: '#f4f8ff' },
        { key: 'first_hand', label: 'First Hand Played', count: Number(totals.first_hand || 0), accent: '#8fa6be' },
    ];

    const [lookalikeBusy, setLookalikeBusy] = useState(false);
    const [lookalikeStatus, setLookalikeStatus] = useState('');

    function handleExportCsv() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        const csv = buildCampaignFunnelCsv(campaigns, adIdLeaderboard);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'kings-club-funnel-7d.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function handleExportLookalikeCsv() {
        if (typeof window === 'undefined' || typeof document === 'undefined' || lookalikeBusy) return;
        setLookalikeBusy(true);
        setLookalikeStatus('');
        try {
            const token = await resolveFreshAccessToken(false);
            if (!token) throw new Error('Session Ended');
            const resp = await fetch('/api/admin/meta-lookalike-seed', {
                method: 'GET',
                credentials: 'include',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const rowCount = resp.headers.get('X-Seed-Row-Count') || '0';
            const csvText = await resp.text();
            const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'smarter-poker-meta-lookalike-seed.csv';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setLookalikeStatus(`Exported ${rowCount} Hashed Players`);
        } catch {
            setLookalikeStatus('Lookalike Export Failed');
        } finally {
            setLookalikeBusy(false);
        }
    }

    return (
        <section
            id="kings-club-ad-funnel"
            aria-labelledby="kings-club-ad-funnel-title"
            data-testid="kings-club-ad-funnel-card"
            className={consoleStyles.panel}
            style={{ ...S.section, borderRadius: 0, border: '1px solid #2b4663', background: '#0a1a2b', scrollMarginTop: 76 }}
        >
            <div style={S.attrHeader}>
                <div>
                    <h2 id="kings-club-ad-funnel-title" style={{ ...S.h2, marginBottom: 6, color: '#f2f7ff' }}>
                        Kings Club Ad-Creative Funnel (7-Day Zero-PII Telemetry)
                    </h2>
                    <p style={{ ...S.p, color: '#bdd0e2' }}>
                        Judge Every Ad Creative And Auth Provider On Finished Accounts, Club Joins, And First Hands, Not Raw Clicks.
                    </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        data-testid="export-funnel-csv-btn"
                        onClick={handleExportCsv}
                        style={{ ...S.actionBtn, fontSize: 12, padding: '6px 10px' }}
                    >
                        Export Funnel CSV
                    </button>
                    <button
                        type="button"
                        data-testid="export-lookalike-csv-btn"
                        disabled={lookalikeBusy}
                        onClick={handleExportLookalikeCsv}
                        style={{ ...S.actionBtnSecondary, fontSize: 12, padding: '6px 10px' }}
                    >
                        {lookalikeBusy ? 'Exporting Lookalike...' : 'Export Meta Lookalike CSV'}
                    </button>
                    {lookalikeStatus ? <span style={{ fontSize: 12, color: '#93c5fd' }}>{lookalikeStatus}</span> : null}
                    <span style={S.attrBadge}>Rolling {Number(funnel?.windowDays || 7)} Days</span>
                </div>
            </div>

            {health && (
                <div
                    data-testid="funnel-pipeline-health-strip"
                    style={{
                        marginBottom: 14,
                        padding: '10px 12px',
                        border: `1px solid ${health.ok ? '#075985' : '#991b1b'}`,
                        background: health.ok ? 'rgba(7,89,133,0.16)' : 'rgba(153,27,27,0.2)',
                        display: 'grid',
                        gap: 6,
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12, color: '#e2edf8', fontWeight: 700 }}>
                        <span>
                            Meta CAPI (24h): {Number(health.metrics?.capi?.sent24h || 0)}/{Number(health.metrics?.capi?.total24h || 0)} Sent
                            {health.metrics?.capi?.tokenConfigured ? '' : ' (META_CAPI_TOKEN Unset)'}
                        </span>
                        <span>
                            Lead Follow-Ups Missing (&gt;24h): {Number(health.metrics?.leadFollowups?.missing24hFollowup || 0)}/{Number(health.metrics?.leadFollowups?.unmatchedOlder24h || 0)}
                        </span>
                        <span>
                            IAB Google Blocks (7d): {Number(diagnostics.oauth_blocked_iab || 0)}
                        </span>
                        <span>
                            OAuth Errors (7d): {Number(diagnostics.oauth_error || 0)}
                        </span>
                        <span>
                            Route B Matches (7d): {Number(diagnostics.route_b_match || 0)}
                        </span>
                        <span>
                            Email Typo Fixes (7d): {Number(diagnostics.typo_autofix || 0)}
                        </span>
                    </div>
                    {Array.isArray(health.issues) && health.issues.length > 0 && (
                        <div style={{ fontSize: 12, color: '#fca5a5' }}>
                            {health.issues.map((iss) => (
                                <div key={iss.code}>Alert: {iss.message}</div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            <div style={S.attrProviderGrid}>
                {stages.map((st, idx) => {
                    const prevCount = idx > 0 ? stages[idx - 1].count : 0;
                    const rateLabel = idx === 0
                        ? 'Entry Stage'
                        : (prevCount > 0 && st.count > prevCount
                            ? 'Direct + Click Entry'
                            : `${pctOf(st.count, prevCount)} Of Prev Step`);
                    return (
                        <div key={st.key} className={consoleStyles.metric} style={{ ...S.attrCard, borderLeft: `3px solid ${st.accent}` }}>
                            <div style={S.attrLabel}>{st.label}</div>
                            <div style={S.attrValue}>{st.count}</div>
                            <div style={S.attrMeta}>{rateLabel}</div>
                        </div>
                    );
                })}
            </div>

            <div className={consoleStyles.responsiveGrid} style={{ ...S.attrTablesGrid, marginTop: 16 }}>
                <div>
                    <h3 style={S.attrSubhead}>By Campaign &amp; Ad Creative</h3>
                    {campaigns.length === 0 ? (
                        <p style={{ ...S.p, color: '#aabcc4' }}>No Campaign Funnel Events Recorded In Last 7 Days.</p>
                    ) : (
                        <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Kings Club Funnel By Campaign">
                            <table style={S.table}>
                                <thead>
                                    <tr>
                                        <th style={S.th}>Campaign / Ad</th>
                                        <th style={S.th}>Clicks</th>
                                        <th style={S.th}>Step 2</th>
                                        <th style={S.th}>Finished</th>
                                        <th style={S.th}>Joined</th>
                                        <th style={S.th}>First Hand</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {campaigns.map((row) => (
                                        <tr key={`${row.campaign}-${row.content}`}>
                                            <td style={S.td}>
                                                <div style={{ fontWeight: 600, color: '#f2f7ff' }}>{row.campaign}</div>
                                                <div style={{ fontSize: 12, color: '#aabcc4' }}>{row.content}</div>
                                            </td>
                                            <td style={S.td}>{row.click}</td>
                                            <td style={S.td}>{row.step2_reached}</td>
                                            <td style={S.td}>{row.signup_completed}</td>
                                            <td style={S.td}>{row.club_joined}</td>
                                            <td style={S.td}>{Number(row.first_hand || 0)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div>
                    <h3 style={S.attrSubhead}>By Auth Provider</h3>
                    {providers.length === 0 ? (
                        <p style={{ ...S.p, color: '#aabcc4' }}>No Provider Breakdown Recorded In Last 7 Days.</p>
                    ) : (
                        <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Kings Club Funnel By Provider">
                            <table style={S.table}>
                                <thead>
                                    <tr>
                                        <th style={S.th}>Provider</th>
                                        <th style={S.th}>Taps</th>
                                        <th style={S.th}>Step 2</th>
                                        <th style={S.th}>Finished</th>
                                        <th style={S.th}>Club Joined</th>
                                        <th style={S.th}>First Hand</th>
                                        <th style={S.th}>Finish Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {providers.map((row) => (
                                        <tr key={row.provider}>
                                            <td style={S.td}><code>{row.provider}</code></td>
                                            <td style={S.td}>{row.oauth_tap}</td>
                                            <td style={S.td}>{row.step2_reached}</td>
                                            <td style={S.td}>{row.signup_completed}</td>
                                            <td style={S.td}>{Number(row.club_joined || 0)}</td>
                                            <td style={S.td}>{Number(row.first_hand || 0)}</td>
                                            <td style={S.td}>{pctOf(row.signup_completed, row.oauth_tap || row.step2_reached)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {byBrowser.length > 0 && (
                <div style={{ marginTop: 18 }} data-testid="funnel-by-browser-table">
                    <h3 style={S.attrSubhead}>By Browser / Mobile WebView (7d)</h3>
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Kings Club Funnel By Browser">
                        <table style={S.table}>
                            <thead>
                                <tr>
                                    <th style={S.th}>Browser / WebView</th>
                                    <th style={S.th}>Clicks</th>
                                    <th style={S.th}>Step 1</th>
                                    <th style={S.th}>OAuth Taps</th>
                                    <th style={S.th}>IAB Blocked</th>
                                    <th style={S.th}>Step 2</th>
                                    <th style={S.th}>Finished</th>
                                </tr>
                            </thead>
                            <tbody>
                                {byBrowser.map((row) => (
                                    <tr key={row.browser}>
                                        <td style={S.td}><strong>{row.browser}</strong></td>
                                        <td style={S.td}>{row.click}</td>
                                        <td style={S.td}>{row.view_step1}</td>
                                        <td style={S.td}>{row.oauth_tap}</td>
                                        <td style={S.td}>{row.oauth_blocked_iab}</td>
                                        <td style={S.td}>{row.step2_reached}</td>
                                        <td style={S.td}>{row.signup_completed}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {adIdLeaderboard.length > 0 && (
                <div style={{ marginTop: 18 }} data-testid="meta-ad-id-roi-table">
                    <h3 style={S.attrSubhead}>By Meta Ad Creative (14-Day Real Player ROI)</h3>
                    <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Meta Ad Creative Player ROI">
                        <table style={S.table}>
                            <thead>
                                <tr>
                                    <th style={S.th}>Ad Creative / ID</th>
                                    <th style={S.th}>Offer</th>
                                    <th style={S.th}>Leads</th>
                                    <th style={S.th}>Matched</th>
                                    <th style={S.th}>Kings Club Joined</th>
                                    <th style={S.th}>Phone Verified</th>
                                    <th style={S.th}>First Hand</th>
                                    <th style={S.th}>10+ Hands</th>
                                    <th style={S.th}>VIP</th>
                                    <th style={S.th}>Join Rate</th>
                                </tr>
                            </thead>
                            <tbody>
                                {adIdLeaderboard.map((row) => (
                                    <tr key={row.adId}>
                                        <td style={S.td}>
                                            <div style={{ fontWeight: 600 }}>{row.adName || row.adId}</div>
                                            {row.adName && row.adName !== row.adId ? <code style={{ fontSize: 12, color: '#94a3b8' }}>{row.adId}</code> : null}
                                        </td>
                                        <td style={S.td}>{row.offerType === 'ticket35' ? '35 Ticket' : '25 Chips'}</td>
                                        <td style={S.td}>{row.leads}</td>
                                        <td style={S.td}>{row.matchedSignups}</td>
                                        <td style={S.td}>{row.kingsClubJoined}</td>
                                        <td style={S.td}>{row.phoneVerified}</td>
                                        <td style={S.td}>{row.firstHandPlayed}</td>
                                        <td style={S.td}>{Number(row.retained10Hands || 0)}</td>
                                        <td style={S.td}>{Number(row.vipOrPurchased || 0)}</td>
                                        <td style={S.td}>{row.joinRatePct}%</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div className={consoleStyles.responsiveGrid} style={{ ...S.attrTablesGrid, marginTop: 18 }}>
                <div data-testid="meta-lead-pipeline-card" style={{ border: '1px solid #223b56', padding: 14, background: '#071423' }}>
                    <h3 style={{ ...S.attrSubhead, marginTop: 0 }}>Meta Lead Ads Pipeline (7d)</h3>
                    {metaLeadPipeline && Number(metaLeadPipeline.total || 0) > 0 ? (
                        <div style={{ display: 'grid', gap: 6, fontSize: 13, color: '#dbeafe' }}>
                            <div>Total Leads: <strong>{metaLeadPipeline.total}</strong> · Matched Signups: <strong>{metaLeadPipeline.matchedSignups}</strong> ({metaLeadPipeline.matchRatePct ?? 0}%)</div>
                            <div>Welcome Emails Sent: <strong>{metaLeadPipeline.welcomeSent}</strong> ({metaLeadPipeline.welcomeRatePct ?? 0}%) · Prefill Sealed: <strong>{metaLeadPipeline.withPrefill}</strong></div>
                            <div>24h / 71h Follow-Ups Covered: <strong>{metaLeadPipeline.followup24hScheduled}</strong> / <strong>{metaLeadPipeline.followup72hScheduled}</strong> ({metaLeadPipeline.followupScheduleRatePct ?? 0}%{Number(metaLeadPipeline.watcherFollowup24hSent || 0) > 0 ? `, ${metaLeadPipeline.watcherFollowup24hSent} Via Watcher` : ''})</div>
                            <div>Unmatched &gt;24h: <strong style={{ color: Number(metaLeadPipeline.unmatchedMissing24hFollowup ?? metaLeadPipeline.unmatchedOver24h) > 0 ? '#fca5a5' : '#86d7fe' }}>{metaLeadPipeline.unmatchedOver24h}</strong>{metaLeadPipeline.unmatchedMissing24hFollowup !== undefined ? ` (${metaLeadPipeline.unmatchedMissing24hFollowup} Missing 24h)` : ''} · Bounced: <strong>{Number(metaLeadPipeline.bounced || 0)}</strong> · Replied: <strong>{Number(metaLeadPipeline.replied || 0)}</strong></div>
                            {Array.isArray(metaLeadPipeline.byOffer) && metaLeadPipeline.byOffer.length > 0 && (
                                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                                    Offers: {metaLeadPipeline.byOffer.map((o) => `${o.offerType} (${o.count})`).join(' · ')}
                                </div>
                            )}
                        </div>
                    ) : (
                        <p style={{ ...S.p, color: '#aabcc4', margin: 0 }}>No Meta Lead Ads Intake Rows In Last 7 Days.</p>
                    )}
                </div>

                <div data-testid="client-auth-errors-card" style={{ border: '1px solid #223b56', padding: 14, background: '#071423' }}>
                    <h3 style={{ ...S.attrSubhead, marginTop: 0 }}>Client-Side Auth &amp; OAuth Errors (7d)</h3>
                    {clientAuthErrors && Number(clientAuthErrors.total7d || 0) > 0 ? (
                        <div style={{ display: 'grid', gap: 6, fontSize: 13, color: '#dbeafe' }}>
                            <div>Last 24h: <strong style={{ color: clientAuthErrors.total24h >= 5 ? '#fca5a5' : '#86d7fe' }}>{clientAuthErrors.total24h}</strong> · Last 7d: <strong>{clientAuthErrors.total7d}</strong></div>
                            {Array.isArray(clientAuthErrors.byFlow) && clientAuthErrors.byFlow.length > 0 && (
                                <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                                    Top Flows: {clientAuthErrors.byFlow.slice(0, 5).map((f) => `${f.flow} (${f.count})`).join(' · ')}
                                </div>
                            )}
                            {Array.isArray(clientAuthErrors.byBrowser) && clientAuthErrors.byBrowser.length > 0 && (
                                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                                    Browsers: {clientAuthErrors.byBrowser.map((b) => `${b.browser} (${b.count})`).join(' · ')}
                                </div>
                            )}
                        </div>
                    ) : (
                        <p style={{ ...S.p, color: '#86d7fe', margin: 0 }}>Zero Client-Side Auth Errors Logged In Last 7 Days.</p>
                    )}
                </div>
            </div>

            <div className={consoleStyles.responsiveGrid} style={{ ...S.attrTablesGrid, marginTop: 14 }}>
                <div data-testid="sms-otp-delivery-card" style={{ border: '1px solid #223b56', padding: 14, background: '#071423' }}>
                    <h3 style={{ ...S.attrSubhead, marginTop: 0 }}>SMS OTP Delivery &amp; Carrier Health (7d)</h3>
                    {smsOtpDelivery && Number(smsOtpDelivery.logsTotal || 0) > 0 ? (
                        <div style={{ display: 'grid', gap: 6, fontSize: 13, color: '#dbeafe' }}>
                            <div>Codes Sent: <strong>{smsOtpDelivery.sent}</strong> · Rate-Limited: <strong>{smsOtpDelivery.rateLimited}</strong> · Provider Errors: <strong style={{ color: smsOtpDelivery.providerErrors > 0 ? '#fca5a5' : '#86d7fe' }}>{smsOtpDelivery.providerErrors}</strong></div>
                            <div>Carrier Receipts: <strong>{smsOtpDelivery.delivered}</strong> Delivered / <strong>{smsOtpDelivery.failed}</strong> Failed ({smsOtpDelivery.deliveryPct ?? '-'}%)</div>
                            {Array.isArray(smsOtpDelivery.topErrorCodes) && smsOtpDelivery.topErrorCodes.length > 0 && (
                                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                                    Top Carrier Codes: {smsOtpDelivery.topErrorCodes.map((e) => `${e.code} (${e.count})`).join(' · ')}
                                </div>
                            )}
                        </div>
                    ) : (
                        <p style={{ ...S.p, color: '#aabcc4', margin: 0 }}>No SMS OTP Logs Recorded In Last 7 Days.</p>
                    )}
                </div>

                <div data-testid="provider-retention-card" style={{ border: '1px solid #223b56', padding: 14, background: '#071423' }}>
                    <h3 style={{ ...S.attrSubhead, marginTop: 0 }}>Player Return Retention By Provider (30d)</h3>
                    {Array.isArray(retentionSummary?.providers) && retentionSummary.providers.length > 0 ? (
                        <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Player Retention By Provider">
                            <table style={S.table}>
                                <thead>
                                    <tr>
                                        <th style={S.th}>Provider</th>
                                        <th style={S.th}>30d Signups</th>
                                        <th style={S.th}>Day 1</th>
                                        <th style={S.th}>Day 3</th>
                                        <th style={S.th}>Day 7</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {retentionSummary.providers.map((row) => (
                                        <tr key={row.provider}>
                                            <td style={S.td}><code>{row.provider}</code></td>
                                            <td style={S.td}>{row.signups}</td>
                                            <td style={S.td}>{row.d1Pct == null ? '-' : `${row.d1Pct}%`}</td>
                                            <td style={S.td}>{row.d3Pct == null ? '-' : `${row.d3Pct}%`}</td>
                                            <td style={S.td}>{row.d7Pct == null ? '-' : `${row.d7Pct}%`}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p style={{ ...S.p, color: '#aabcc4', margin: 0 }}>Retention Cohort Summary Unavailable.</p>
                    )}
                </div>
            </div>
        </section>
    );
}

function JoinOperations({ report, refresh }) {
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    if (!report) return <p role="status">Delivery Details Unavailable</p>;
    const retry = async (row) => {
        if (lock.current || !window.confirm('Retry This Failed Notice For The Original Recipient?')) return;
        lock.current = true;
        setBusy(true);
        setMessage('Checking The Original Delivery...');
        try {
            const token = await resolveFreshAccessToken(false);
            if (!token) throw new Error('Session Ended');
            const response = await fetch('/api/admin/host-ticket-action', {
                method: 'POST', credentials: 'include',
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'retry_join_notice', id: row.id, attempt: row.attempts }),
            });
            const result = await response.json();
            if (response.ok && result.outcome === 'queued') setMessage('Original Notice Queued.');
            else if (result.outcome === 'ineligible') setMessage('Access Or Membership Changed. No Retry.');
            else if (result.outcome === 'stale') setMessage('Delivery Changed. No Retry.');
            else throw new Error('Unconfirmed');
        } catch {
            setMessage('Retry Could Not Be Confirmed. Check The Updated Delivery Before Trying Again.');
        } finally {
            await refresh();
            lock.current = false;
            setBusy(false);
        }
    };
    const elapsed = (ms) => ms == null ? 'No Sample' : (ms / 1000).toFixed(1) + 's';
    const labels = { inviter: 'Inviter', agent: 'Agent', super_agent: 'Super Agent', admin: 'Club Admin' };
    return <div style={{ overflowWrap: 'anywhere' }}>
        <h3 style={S.attrSubhead}>Onboarding</h3>
        <div style={S.grid}>
            <Stat label="Active Joins With Play" value={report.played + ' / ' + report.active} hint="Active Members With At Least One Club Hand" />
            <Stat label="Welcomed" value={report.welcomed} />
            <Stat label="Average Welcome Time" value={report.welcomeSeconds == null ? '-' : Math.round(report.welcomeSeconds / 60) + ' min'} />
            <Stat label="Pending Tickets" value={report.tickets} hint="Matched Invite Signups" />
            <Stat label="Unclaimed Bonuses" value={report.bonuses} hint="Active Joins" />
        </div>
        <h3 style={S.attrSubhead}>Push Delivery By Device Type</h3>
        {!report.channels.length && <p style={S.p}>No Device Receipts Yet</p>}
        {report.channels.map(c => <p key={c.platform + '/' + c.transport} style={S.infoBox}>
            <strong>{c.platform} · {c.transport}</strong><br />
            {c.issued} Issued · {c.received} Received · {c.displayed} Displayed · {c.under_three_seconds} Under 3s<br />
            Join To Display · Median {elapsed(c.median_ms)} · 95th Percentile {elapsed(c.p95_ms)}
        </p>)}
        <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer' }}>Invite Sources And Campaigns</summary>
            {!report.campaigns.length && <p>No Recent Invite Signups</p>}
            {report.campaigns.map(c => <p key={c.source + '/' + c.campaign} style={S.infoBox}>
                <strong>{[c.source,c.campaign].filter(Boolean).join(' / ')}</strong><br />
                {c.signups} Signups · {c.joins} Joined ({Math.round(c.joins * 100 / c.signups)}%) · {c.games} Played
            </p>)}
        </details>
        <h3 style={S.attrSubhead}>Latest Deliveries · Failures First</h3>
        <p role="status" aria-live="polite">{message}</p>
        {!report.timeline.length && <p>No Recent Deliveries</p>}
        {report.timeline.map(row => <details key={row.id} style={{ borderTop: '1px solid #355370', padding: '12px 0' }}>
            <summary style={{ cursor: 'pointer' }}>
                <strong>{row.player || 'Player'} · {row.club}</strong> · {row.recipient || 'Recipient'} ({labels[row.recipient_role]}) · {row.suppression === 'rapid_rejoin' ? 'Rapid Rejoin Muted' : row.state}
            </summary>
            <p>Push {row.push || 'Unconfirmed'} · Email {row.email || 'No Separate Receipt'}</p>
            {Object.entries({
                Joined: row.confirmed_at, Queued: row.queued_at, Sent: row.sent_at, Received: row.received_at,
                Displayed: row.displayed_at, Opened: row.opened_at, Welcomed: row.welcome_sent_at,
                Dismissed: row.dismissed_at, Left: row.closed_at,
            }).filter(([,time]) => time).map(([label,time]) =>
                <div key={label}>{label} · <time dateTime={time}>{new Date(time).toLocaleString()}</time></div>)}
            {row.dismissed && !row.dismissed_at && <p>Dismissed</p>}
            {row.state === 'failed' && !row.closed_at && <button type="button" style={{ ...S.inlineRefreshBtn, minHeight: 44 }}
                disabled={busy} onClick={() => retry(row)}>Retry Failed Notice</button>}
        </details>)}
    </div>;
}

function Stat({ label, value, alert, hint }) {
    return (
        <div className={consoleStyles.metric} style={{
            background: alert ? 'rgba(239,68,68,0.15)' : '#1a2433',
            border: alert ? '1px solid rgba(239,68,68,0.5)' : '1px solid #2a3a4a',
            borderRadius: 8,
            padding: 16,
        }}>
            <div style={{ fontSize: 12, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
            <div style={{ fontSize: 28, fontWeight: 600, color: alert ? '#ef4444' : '#fff', marginTop: 4 }}>{value ?? '-'}</div>
            {hint && <div style={{ fontSize: 12, color: '#aabcc4', marginTop: 4 }}>{hint}</div>}
        </div>
    );
}

const S = {
    page: { minHeight: '100vh', padding: 32, background: '#0a1628', color: '#e5e7eb', fontFamily: 'system-ui, -apple-system, sans-serif', maxWidth: 1200, margin: '0 auto' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 32 },
    h1: { fontSize: 28, fontWeight: 600, margin: '0 0 4px' },
    h2: { fontSize: 18, fontWeight: 600, margin: '0 0 16px' },
    p: { fontSize: 13, color: '#9ca3af', margin: 0 },
    section: { marginBottom: 32, padding: 24, background: '#0d1f35', borderRadius: 12, border: '1px solid #1e293b' },
    grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
    th: { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #2a3a4a', color: '#9ca3af', fontWeight: 500, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
    td: { padding: '8px 12px', borderBottom: '1px solid #1e293b' },
    link: { color: '#00D4FF', textDecoration: 'none' },
    inlineRefreshBtn: { background: 'transparent', border: 'none', padding: 0, color: '#00D4FF', fontSize: 13, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' },
    infoBox: { padding: 16, background: 'rgba(13,31,53,0.9)', border: '1px solid #2b4663', borderRadius: 8, color: '#bdd0e2' },
    errBox: { padding: 16, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, color: '#fca5a5' },
    attrHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
    attrBadge: { display: 'inline-block', padding: '4px 10px', borderRadius: 0, border: '1px solid #2b4663', background: '#071321', color: '#86daff', fontSize: 12, fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase' },
    attrSubhead: { fontSize: 14, fontWeight: 600, color: '#86daff', margin: '18px 0 10px', letterSpacing: 0.3, textTransform: 'uppercase' },
    attrChannelGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 },
    attrProviderGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 },
    attrTablesGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 8 },
    attrCard: { background: '#0d1f33', border: '1px solid #2b4663', borderRadius: 0, padding: 14 },
    attrLabel: { fontSize: 12, color: '#bdd0e2', fontWeight: 600, letterSpacing: 0.3 },
    attrValue: { fontSize: 26, fontWeight: 700, color: '#f2f7ff', marginTop: 6 },
    attrMeta: { fontSize: 12, color: '#aabcc4', marginTop: 4 },
    funnelUnavailableBox: { background: '#071321', border: '1px solid #2b4663', borderLeft: '3px solid #38bdf8', borderRadius: 0, padding: 16, marginTop: 8 },
    funnelUnavailableTitle: { fontSize: 14, fontWeight: 700, color: '#f2f7ff', letterSpacing: 0.3 },
    funnelList: { display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 },
    funnelRow: { background: '#0d1f33', border: '1px solid #2b4663', borderRadius: 0, padding: 14 },
    funnelRowHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    funnelStageLabel: { fontSize: 14, fontWeight: 600, color: '#f2f7ff' },
    funnelStepIndex: { color: '#00D4FF', fontWeight: 700 },
    funnelStageMetrics: { display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
    funnelStageCount: { fontSize: 20, fontWeight: 700, color: '#f2f7ff' },
    funnelStepRate: { fontSize: 12, color: '#86daff', fontWeight: 600 },
    funnelBarTrack: { width: '100%', height: 10, background: '#071321', border: '1px solid #1e3a57', borderRadius: 0, overflow: 'hidden' },
    funnelBarFill: { height: '100%', borderRadius: 0, transition: 'width 200ms ease' },
    funnelRateSummaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 16 },
    sectionSubheaderRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, margin: '18px 0 10px' },
    badgeGroup: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    stalePill: { display: 'inline-block', padding: '4px 10px', borderRadius: 0, border: '1px solid #38bdf8', background: '#071321', color: '#38bdf8', fontSize: 12, fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase' },
    readinessCard: { background: '#071321', border: '1px solid #2b4663', borderRadius: 0, padding: 16, marginTop: 16 },
    readinessHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
    readinessTitle: { fontSize: 14, fontWeight: 700, color: '#f2f7ff', letterSpacing: 0.3, textTransform: 'uppercase' },
    readinessGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 },
    readinessStatusValue: { fontSize: 18, fontWeight: 700, color: '#f2f7ff', marginTop: 6 },
    readinessNote: { fontSize: 12, color: '#bdd0e2', margin: '12px 0 0' },
    builderGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 },
    builderField: { display: 'flex', flexDirection: 'column', gap: 6 },
    builderInput: { width: '100%', boxSizing: 'border-box', background: '#071321', border: '1px solid #2b4663', color: '#f2f7ff', padding: '10px 12px', fontSize: 16 },
    actionBtnPrimary: { minHeight: 36, padding: '8px 12px', background: '#1d4ed8', border: '1px solid #38bdf8', color: '#ffffff', fontSize: 12, fontWeight: 700, cursor: 'pointer', touchAction: 'manipulation' },
    actionBtnSecondary: { minHeight: 36, padding: '8px 12px', background: '#071321', border: '1px solid #2b4663', color: '#86daff', fontSize: 12, fontWeight: 600, cursor: 'pointer', touchAction: 'manipulation' },
    actionBtnDanger: { minHeight: 36, padding: '8px 12px', background: '#071321', border: '1px solid #991b1b', color: '#fca5a5', fontSize: 12, fontWeight: 600, cursor: 'pointer', touchAction: 'manipulation' },
    sourcesStrip: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '10px 14px', marginBottom: 16, background: '#071321', border: '1px solid #2b4663' },
    sourcesTitle: { fontSize: 12, fontWeight: 700, color: '#bdd0e2', textTransform: 'uppercase', letterSpacing: 0.5 },
    sourcesPills: { display: 'flex', flexWrap: 'wrap', gap: 8 },
    sourcePill: { display: 'inline-block', padding: '4px 10px', border: '1px solid #2b4663', background: '#0a1a2b', fontSize: 12, fontWeight: 600 },
    quickJumpBar: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
    quickJumpPill: { display: 'inline-flex', alignItems: 'center', minHeight: 36, padding: '6px 12px', border: '1px solid #2b4663', background: '#0d1f35', color: '#86daff', fontSize: 12, fontWeight: 600, textDecoration: 'none' },
};
