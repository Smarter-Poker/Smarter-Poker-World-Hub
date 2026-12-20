/**
 * /admin/auth-health — Unified Auth Health Dashboard
 * ═══════════════════════════════════════════════════════════════════════════
 * Extends /admin/signup-health to cover ALL auth flows:
 *   - Signup probe (every 5 min)
 *   - Login probe (every 5 min)
 *   - Recovery probe (every 15 min — password reset + magic link)
 *   - DB integrity audit (nightly)
 *   - Email deliverability (nightly)
 *
 * Backed by public.auth_health_view. Same admin gate as signup-health.
 *
 * If you only have 5 seconds to look, the per-flow status badges at the
 * top tell you everything.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import { authorizedAlert } from '../../src/lib/operationalAlerts.mjs';

/**
 * [2026-07-25] REACHABILITY FIX. The old getServerSideProps demanded an
 * `Authorization: Bearer` header — which browsers never attach to page
 * navigations — so every human admin was redirect-looped through
 * /auth/login forever and this dashboard was unreachable except via curl.
 * (That's a big part of how outages stayed invisible: the red badges
 * rendered to no one.)
 *
 * Now: the x-admin-secret curl path still gets full SSR data. Browsers get
 * a client-mode shell that fetches /api/admin/auth-health-data with the
 * Bearer token from localStorage.
 */
export async function getServerSideProps({ req }) {
    const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');

    if (!hasAdminSecret) {
        // Browser path — render the client-mode shell; auth happens against
        // /api/admin/auth-health-data with the localStorage token.
        return { props: { clientMode: true } };
    }

    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const srKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !srKey) return { props: { error: 'Server misconfigured' } };
    const adm = createClient(url, srKey, { auth: { persistSession: false } });

    const [healthRes, heartbeatsRes] = await Promise.all([
        adm.from('auth_health_view').select('*').maybeSingle(),
        adm.from('probe_heartbeats').select('id, probe_name, status, duration_ms, occurred_at').order('occurred_at', { ascending: false }).limit(40),
    ]);

    return {
        props: {
            health: healthRes.data || null,
            heartbeats: heartbeatsRes.data || [],
            error: healthRes.error?.message || null,
            generatedAt: new Date().toISOString(),
        },
    };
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
        /* fallback */
    }
    return forceRefresh ? null : localToken;
}

async function clearStaleAuthAndRedirect() {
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
    window.location.replace('/auth/login?authError=no_session&redirect=' + encodeURIComponent('/admin/auth-health'));
}

const fmtAge = (iso, nowMs = null) => {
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
};

function FlowCard({ name, runs, ok, failed, lastRun, expectedCadenceMin, nowMs }) {
    const refMs = Number.isFinite(nowMs) ? nowMs : Date.now();
    const lastTs = lastRun ? new Date(lastRun).getTime() : NaN;
    const stale = !Number.isFinite(lastTs) || (refMs - lastTs) > (expectedCadenceMin * 2 * 60_000);
    let status, color, msg;
    if (Number(failed) > 0) { status = 'FAILED'; color = '#991b1b'; msg = `${failed} failure(s) in last hour`; }
    else if (stale) { status = 'STALE'; color = '#713f12'; msg = `last run ${fmtAge(lastRun, refMs)} (cadence ~${expectedCadenceMin}m)`; }
    else { status = 'OK'; color = '#166534'; msg = `${ok}/${runs} ok in last 15m`; }
    return (
        <div className={consoleStyles.metric} style={{ background: '#1a2433', border: `1px solid ${color}`, borderRadius: 8, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{name}</span>
                <span style={{ background: color, color: '#fff', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>{status}</span>
            </div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 8 }}>{msg}</div>
            <div style={{ fontSize: 12, color: '#aabcc4', marginTop: 4 }}>Last: {fmtAge(lastRun, refMs)}</div>
        </div>
    );
}

export default function AuthHealthDashboard(props) {
    const initialNowMs = props.generatedAt && Number.isFinite(Date.parse(props.generatedAt))
        ? Date.parse(props.generatedAt)
        : null;
    const [nowMs, setNowMs] = useState(initialNowMs);
    const [refreshing, setRefreshing] = useState(false);
    const [state, setState] = useState({
        loading: !!props.clientMode,
        health: props.health || null,
        heartbeats: props.heartbeats || [],
        error: props.error || null,
        generatedAt: props.generatedAt || null,
    });
    const abortRef = useRef(null);

    useEffect(() => {
        setNowMs(Date.now());
    }, [state.generatedAt]);

    const loadAuthHealth = useCallback(async ({ isRefresh = false } = {}) => {
        if (!props.clientMode) {
            if (isRefresh && typeof window !== 'undefined') window.location.reload();
            return;
        }
        if (abortRef.current) {
            try { abortRef.current.abort(); } catch (_e) {}
        }
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        abortRef.current = controller;
        const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;

        if (isRefresh) {
            setRefreshing(true);
        } else {
            setState((s) => ({ ...s, loading: true, error: null }));
        }

        try {
            let token = await resolveFreshAccessToken(false);
            if (!token) {
                await clearStaleAuthAndRedirect();
                return;
            }
            const fetchData = (bearer) => fetch('/api/admin/auth-health-data?view=auth', {
                headers: { Authorization: `Bearer ${bearer}` },
                credentials: 'include',
                ...(controller ? { signal: controller.signal } : {}),
            });
            let res = await fetchData(token);
            if (res.status === 401) {
                const refreshed = await resolveFreshAccessToken(true);
                if (refreshed && refreshed !== token) {
                    token = refreshed;
                    res = await fetchData(token);
                }
            }
            if (res.status === 401) {
                await clearStaleAuthAndRedirect();
                return;
            }
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                setState((s) => ({ ...s, loading: false, error: json.error || `HTTP ${res.status}` }));
                return;
            }
            setState({
                loading: false,
                health: json.health || null,
                heartbeats: Array.isArray(json.heartbeats) ? json.heartbeats : [],
                error: json.error || null,
                generatedAt: json.generatedAt || new Date().toISOString(),
            });
        } catch (e) {
            const msg = e?.name === 'AbortError'
                ? 'Request Timed Out After 20s. Tap Retry To Reload.'
                : (e?.message || 'Failed To Load Health Data');
            setState((s) => ({ ...s, loading: false, error: msg }));
        } finally {
            if (timer) clearTimeout(timer);
            setRefreshing(false);
        }
    }, [props.clientMode]);

    useEffect(() => {
        if (!props.clientMode) return undefined;
        void loadAuthHealth({ isRefresh: false });
        return () => {
            if (abortRef.current) {
                try { abortRef.current.abort(); } catch (_e) {}
            }
        };
    }, [props.clientMode, loadAuthHealth]);

    const { loading, health, heartbeats, error, generatedAt } = state;
    if (loading && !health) return <main className={consoleStyles.surface} style={S.page}><div className={consoleStyles.state} style={S.info} role="status">Loading Auth Health...</div></main>;
    if (error && !health) return (
        <main className={consoleStyles.surface} style={S.page}>
            <div className={consoleStyles.state} style={S.err} role="alert">
                <div style={{ marginBottom: 12 }}>{error}</div>
                <button type="button" onClick={() => loadAuthHealth({ isRefresh: false })} style={S.btn}>Retry</button>
            </div>
        </main>
    );
    if (!health) return (
        <main className={consoleStyles.surface} style={S.page}>
            <div className={consoleStyles.state} style={S.info} role="status">
                <div style={{ marginBottom: 12 }}>No Health Data Yet - Wait For First Probe Runs (5-15 Min After Deploy).</div>
                <button type="button" onClick={() => loadAuthHealth({ isRefresh: false })} style={S.btn}>Refresh</button>
            </div>
        </main>
    );

    return (
        <main className={consoleStyles.surface} style={S.page}>
            <header style={S.header}>
                <div>
                    <h1 style={S.h1}>Auth Health - Unified</h1>
                    <p style={S.p}>
                        Generated {fmtAge(generatedAt, nowMs)}.{' '}
                        <button type="button" onClick={() => loadAuthHealth({ isRefresh: true })} disabled={refreshing} style={S.inlineRefreshBtn}>
                            {refreshing ? 'Refreshing...' : 'Refresh'}
                        </button>
                        {' · '}<a href="/admin/signup-health" style={S.link}>Signup-Only View</a>
                        {' · '}<a href="/admin/leads" style={S.link}>Facebook Leads CRM</a>
                    </p>
                </div>
            </header>

            <section className={consoleStyles.panel} style={S.section}>
                <h2 style={S.h2}>Flow Status</h2>
                <div style={S.grid}>
                    <FlowCard name="Signup" runs={health.signup_runs_15m} ok={health.signup_ok_15m} failed={health.signup_failed_1h} lastRun={health.signup_last_run} expectedCadenceMin={5} nowMs={nowMs} />
                    <FlowCard name="Login" runs={health.login_runs_15m} ok={health.login_ok_15m} failed={health.login_failed_1h} lastRun={health.login_last_run} expectedCadenceMin={5} nowMs={nowMs} />
                    <FlowCard name="Recovery (reset + magic link)" runs={health.recovery_runs_15m} ok={health.recovery_ok_15m} failed={health.recovery_failed_1h} lastRun={health.recovery_last_run} expectedCadenceMin={15} nowMs={nowMs} />
                    <FlowCard name="DB integrity (nightly)" runs={health.integrity_runs_24h} ok={health.integrity_runs_24h} failed={health.integrity_failed_1h} lastRun={health.integrity_last_run} expectedCadenceMin={1440} nowMs={nowMs} />
                    <FlowCard name="Email deliverability (nightly)" runs={health.email_runs_24h} ok={health.email_runs_24h} failed={health.email_failed_1h} lastRun={health.email_last_run} expectedCadenceMin={1440} nowMs={nowMs} />
                </div>
            </section>

            <section className={consoleStyles.panel} style={S.section}>
                <h2 style={S.h2}>Real-User Signal</h2>
                <div style={S.grid}>
                    <div className={consoleStyles.metric} style={S.statCard}><div style={S.statLabel}>Real Signups (24h)</div><div style={{ ...S.statValue, color: Number(health.real_signups_24h) === 0 ? '#ef4444' : '#fff' }}>{health.real_signups_24h}</div></div>
                    <div className={consoleStyles.metric} style={S.statCard}><div style={S.statLabel}>Real Signups (1h)</div><div style={S.statValue}>{health.real_signups_1h}</div></div>
                    <div className={consoleStyles.metric} style={S.statCard}><div style={S.statLabel}>Trigger Errors (1h)</div><div style={{ ...S.statValue, color: Number(health.trigger_errors_1h) > 0 ? '#ef4444' : '#fff' }}>{health.trigger_errors_1h}</div></div>
                </div>
            </section>

            <section className={consoleStyles.panel} style={S.section}>
                <h2 style={S.h2}>Recent Probe Heartbeats (Last 40)</h2>
                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Recent Probe Heartbeats">
                <table style={S.table}>
                    <thead><tr><th style={S.th}>When</th><th style={S.th}>Probe</th><th style={S.th}>Status</th><th style={S.th}>Duration</th></tr></thead>
                    <tbody>
                        {heartbeats.map((h) => (
                            <tr key={h.id}>
                                <td style={S.td}>{fmtAge(h.occurred_at, nowMs)}</td>
                                <td style={S.td}><code>{h.probe_name}</code></td>
                                <td style={S.td}><span style={{ background: h.status === 'ok' ? '#166534' : h.status === 'failed' ? '#991b1b' : h.status === 'skipped' ? '#475569' : '#713f12', color: '#fff', padding: '2px 8px', borderRadius: 8, fontSize: 12 }}>{h.status}</span></td>
                                <td style={S.td}>{h.duration_ms ? `${h.duration_ms}ms` : '-'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                </div>
            </section>

            <footer style={{ marginTop: 32, paddingTop: 16, borderTop: '1px solid #2a3a4a', color: '#aabcc4', fontSize: 12 }}>
                Backed By <code>Public.Auth_Health_View</code> + <code>Probe_Heartbeats</code>. Runbook: <a href="https://github.com/Smarter-Poker/Smarter-Poker-World-Hub/blob/main/docs/SIGNUP_RUNBOOK.md" style={S.link}>SIGNUP_RUNBOOK.Md</a>.
            </footer>
        </main>
    );
}

const S = {
    page: { minHeight: '100vh', padding: 32, background: '#0a1628', color: '#e5e7eb', fontFamily: 'system-ui, sans-serif', maxWidth: 1200, margin: '0 auto' },
    header: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 32 },
    h1: { fontSize: 28, fontWeight: 600, margin: '0 0 4px' },
    h2: { fontSize: 18, fontWeight: 600, margin: '0 0 16px' },
    p: { fontSize: 13, color: '#9ca3af', margin: 0 },
    section: { marginBottom: 32, padding: 24, background: '#0d1f35', borderRadius: 12, border: '1px solid #1e293b' },
    grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 },
    statCard: { background: '#1a2433', border: '1px solid #2a3a4a', borderRadius: 8, padding: 16 },
    statLabel: { fontSize: 12, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5 },
    statValue: { fontSize: 28, fontWeight: 600, marginTop: 4 },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
    th: { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #2a3a4a', color: '#9ca3af', fontWeight: 500, fontSize: 12, textTransform: 'uppercase' },
    td: { padding: '8px 12px', borderBottom: '1px solid #1e293b' },
    link: { color: '#00D4FF', textDecoration: 'none' },
    inlineRefreshBtn: { background: 'transparent', border: 'none', padding: 0, color: '#00D4FF', fontSize: 13, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' },
    btn: { minHeight: 36, padding: '8px 14px', background: '#1d4ed8', border: '1px solid #38bdf8', color: '#ffffff', fontSize: 12, fontWeight: 700, cursor: 'pointer' },
    info: { padding: 16, background: 'rgba(13,31,53,0.9)', border: '1px solid #2b4663', borderRadius: 8, color: '#bdd0e2' },
    err: { padding: 16, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, color: '#fca5a5' },
};
