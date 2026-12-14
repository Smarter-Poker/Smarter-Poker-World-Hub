import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const LCP_BUDGET_MS = 2500;
const INP_BUDGET_MS = 200;
const CLS_BUDGET = 0.10;

function normalizeFetchResponse(raw) {
    if (raw && typeof raw === 'object' && 'response' in raw) {
        return raw.response;
    }
    return raw;
}

function numOrNull(val) {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
}

function formatToken(raw, fallback = 'Unknown') {
    const clean = String(raw || '').trim();
    if (!clean) return fallback;
    return clean
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

function evaluateSurfaceBudget(row) {
    const lcp = numOrNull(row?.p75LcpMs ?? row?.p75_lcp_ms ?? row?.lcpP75 ?? row?.lcp_p75_ms);
    const inp = numOrNull(row?.p75InpMs ?? row?.p75_inp_ms ?? row?.inpP75 ?? row?.inp_p75_ms);
    const cls = numOrNull(row?.p75Cls ?? row?.p75_cls ?? row?.clsP75 ?? row?.cls_p75);
    const lcpOk = lcp === null || lcp <= LCP_BUDGET_MS;
    const inpOk = inp === null || inp <= INP_BUDGET_MS;
    const clsOk = cls === null || cls <= CLS_BUDGET;
    return {
        lcp,
        inp,
        cls,
        lcpOk,
        inpOk,
        clsOk,
        allOk: lcpOk && inpOk && clsOk,
    };
}

function BudgetPill({ ok, label }) {
    return (
        <span
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '2px 8px',
                borderRadius: '999px',
                border: `1px solid ${ok ? '#4ade80' : '#ff5b6e'}`,
                background: ok ? 'rgba(74, 222, 128, 0.14)' : 'rgba(255, 91, 110, 0.14)',
                color: ok ? '#4ade80' : '#ff5b6e',
                fontSize: '11.5px',
                fontWeight: 700,
                whiteSpace: 'nowrap',
            }}
        >
            {label}
        </span>
    );
}

/**
 * First-Party RUM SLO Dashboard & Real-Time Fair-Play Anomaly Triage Queue
 * for /admin/trivia-operations.
 */
export default function AdminRumSloAndIntegrityPanel({ fetchWithAuth = null }) {
    const [days, setDays] = useState(7);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [sessionExpired, setSessionExpired] = useState(false);
    const [pruneBusy, setPruneBusy] = useState(false);
    const [triageBusyIds, setTriageBusyIds] = useState({});
    const [triageNotes, setTriageNotes] = useState({});
    const [actionFeedback, setActionFeedback] = useState(null);
    const reqIdRef = useRef(0);

    const callAuthed = useCallback(async (url, init = {}) => {
        if (typeof fetchWithAuth === 'function') {
            const raw = await fetchWithAuth(url, init);
            return normalizeFetchResponse(raw);
        }
        return fetch(url, init);
    }, [fetchWithAuth]);

    const loadPanelData = useCallback(async (targetDays = days) => {
        const reqId = reqIdRef.current + 1;
        reqIdRef.current = reqId;
        setLoading(true);
        setError('');
        setSessionExpired(false);
        try {
            const resp = await callAuthed(`/api/admin/trivia-slo-and-integrity?days=${targetDays}`, {
                method: 'GET',
                cache: 'no-store',
            });
            if (reqIdRef.current !== reqId) return;
            if (!resp || resp.status === 401) {
                setSessionExpired(true);
                setError('Operator Session Expired. Please Sign In Again.');
                return;
            }
            const payload = typeof resp.json === 'function' ? await resp.json().catch(() => null) : null;
            if (reqIdRef.current !== reqId) return;
            if (!resp.ok || payload?.success === false) {
                setError(payload?.error || `Could Not Load RUM SLO And Integrity Data (HTTP ${resp.status}).`);
                return;
            }
            setData(payload || {});
        } catch {
            if (reqIdRef.current === reqId) {
                setError('Could Not Reach RUM SLO And Integrity Endpoint.');
            }
        } finally {
            if (reqIdRef.current === reqId) {
                setLoading(false);
            }
        }
    }, [callAuthed, days]);

    useEffect(() => {
        void loadPanelData(days);
        return () => {
            reqIdRef.current += 1;
        };
    }, [days, loadPanelData]);

    const rumSurfaces = useMemo(() => {
        const raw = data?.rum?.surfaces
            || data?.slo?.surfaces
            || data?.rumSurfaces
            || data?.surfaces
            || [];
        return Array.isArray(raw) ? raw : [];
    }, [data]);

    const integritySignals = useMemo(() => {
        const raw = data?.integrity?.signals
            || data?.integrityQueue
            || data?.integritySignals
            || data?.signals
            || [];
        return Array.isArray(raw)
            ? raw.filter((row) => {
                const risk = numOrNull(row?.riskScore ?? row?.risk_score);
                return risk === null || risk >= 30;
            })
            : [];
    }, [data]);

    const handlePruneTelemetry = async () => {
        if (pruneBusy) return;
        setPruneBusy(true);
        setActionFeedback(null);
        try {
            const resp = await callAuthed('/api/admin/trivia-slo-and-integrity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'prune_telemetry',
                    retentionDays: 30,
                }),
            });
            const payload = resp && typeof resp.json === 'function' ? await resp.json().catch(() => ({})) : {};
            if (!resp || resp.status === 401) {
                setActionFeedback({
                    kind: 'error',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    href: '/auth/login?redirect=%2Fadmin%2Ftrivia-operations',
                    linkLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && payload?.requiresMfa === true) {
                const enroll = payload.requiresEnrollment === true;
                setActionFeedback({
                    kind: 'mfa',
                    text: enroll
                        ? 'MFA Enrollment Required Before Pruning Telemetry.'
                        : (payload.error || 'MFA Step-Up Verification Required Before Pruning Telemetry.'),
                    href: enroll
                        ? '/auth/mfa?enroll=1&next=%2Fadmin%2Ftrivia-operations'
                        : '/auth/mfa?stepup=1&next=%2Fadmin%2Ftrivia-operations',
                    linkLabel: enroll ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            if (!resp.ok || payload?.success === false) {
                setActionFeedback({
                    kind: 'error',
                    text: payload?.error || `Prune Telemetry Failed (HTTP ${resp.status}).`,
                });
                return;
            }
            const prunedCount = payload?.total_deleted
                ?? payload?.totalDeleted
                ?? payload?.prunedCount
                ?? payload?.deletedCount
                ?? payload?.deleted
                ?? (
                    (Number(payload?.deleted_rum_events || 0)
                    + Number(payload?.deleted_push_outbox || 0)
                    + Number(payload?.deleted_integrity_signals || 0))
                );
            const receipt = payload?.receiptId || payload?.receipt_id || '';
            setActionFeedback({
                kind: 'success',
                text: `Pruned ${Number(prunedCount || 0).toLocaleString()} Telemetry Rows Older Than 30 Days.${receipt ? ` Receipt ${receipt}.` : ''}`,
            });
            void loadPanelData(days);
        } catch {
            setActionFeedback({ kind: 'error', text: 'Could Not Reach Prune Telemetry Endpoint.' });
        } finally {
            setPruneBusy(false);
        }
    };

    const handleTriageSignal = async (signalRow, triageAction) => {
        const signalId = String(signalRow?.id || signalRow?.signalId || signalRow?.signal_id || '').trim();
        if (!signalId || triageBusyIds[signalId]) return;
        setTriageBusyIds((prev) => ({ ...prev, [signalId]: true }));
        setActionFeedback(null);
        try {
            const rawNote = String(triageNotes[signalId] || '').trim();
            const note = rawNote.length >= 8
                ? rawNote
                : rawNote.length > 0
                    ? `Operator Triage (${formatToken(triageAction)}): ${rawNote}`
                    : `Operator Triage (${formatToken(triageAction)}) From Trivia Operations`;
            const resp = await callAuthed('/api/admin/trivia-slo-and-integrity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'triage_signal',
                    signalId,
                    triageAction,
                    note,
                }),
            });
            const payload = resp && typeof resp.json === 'function' ? await resp.json().catch(() => ({})) : {};
            if (!resp || resp.status === 401) {
                setActionFeedback({
                    kind: 'error',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    href: '/auth/login?redirect=%2Fadmin%2Ftrivia-operations',
                    linkLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && payload?.requiresMfa === true) {
                const enroll = payload.requiresEnrollment === true;
                setActionFeedback({
                    kind: 'mfa',
                    text: enroll
                        ? 'MFA Enrollment Required Before Triaging Integrity Signals.'
                        : (payload.error || 'MFA Step-Up Verification Required Before Triaging Integrity Signals.'),
                    href: enroll
                        ? '/auth/mfa?enroll=1&next=%2Fadmin%2Ftrivia-operations'
                        : '/auth/mfa?stepup=1&next=%2Fadmin%2Ftrivia-operations',
                    linkLabel: enroll ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            if (!resp.ok || payload?.success === false) {
                setActionFeedback({
                    kind: 'error',
                    text: payload?.error || `Integrity Signal Triage Failed (HTTP ${resp.status}).`,
                });
                return;
            }
            const receipt = payload?.receiptId || payload?.receipt_id || '';
            setActionFeedback({
                kind: 'success',
                text: `Recorded ${formatToken(triageAction)} On Signal ${signalId.slice(0, 8)}.${receipt ? ` Receipt ${receipt}.` : ''}`,
            });
            void loadPanelData(days);
        } catch {
            setActionFeedback({ kind: 'error', text: 'Could Not Reach Integrity Signal Triage Endpoint.' });
        } finally {
            setTriageBusyIds((prev) => {
                const next = { ...prev };
                delete next[signalId];
                return next;
            });
        }
    };

    const thStyle = {
        padding: '10px 10px',
        textAlign: 'left',
        color: '#bdd0e2',
        background: '#111d29',
        borderBottom: '1px solid #34475a',
        fontSize: '12px',
        fontWeight: 700,
        whiteSpace: 'nowrap',
    };
    const tdStyle = {
        padding: '10px 10px',
        borderBottom: '1px solid #223141',
        color: '#f2f7ff',
        fontSize: '12.5px',
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ fontSize: '13px', color: '#bdd0e2' }}>
                    {`Core Web Vitals SLO Budgets (LCP <= ${LCP_BUDGET_MS}ms | INP <= ${INP_BUDGET_MS}ms | CLS <= ${CLS_BUDGET.toFixed(2)}) And Fair-Play Anomaly Triage.`}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    <select
                        aria-label="RUM SLO Lookback Window"
                        value={days}
                        onChange={(e) => setDays(Number(e.target.value) || 7)}
                        style={{
                            minHeight: '44px',
                            padding: '8px 12px',
                            borderRadius: '6px',
                            border: '1px solid #445e77',
                            background: '#09111a',
                            color: '#f2f7ff',
                            fontSize: '12.5px',
                        }}
                    >
                        <option value={7}>Last 7 Days</option>
                        <option value={14}>Last 14 Days</option>
                        <option value={30}>Last 30 Days</option>
                    </select>
                    <button
                        type="button"
                        className="sd-button"
                        data-prune-telemetry-btn="true"
                        disabled={pruneBusy}
                        onClick={() => void handlePruneTelemetry()}
                        style={{
                            minHeight: '44px',
                            padding: '8px 14px',
                            borderRadius: '6px',
                            border: '1px solid #86daff',
                            background: '#09111a',
                            color: '#86daff',
                            fontWeight: 700,
                            fontSize: '12.5px',
                            cursor: 'pointer',
                        }}
                    >
                        {pruneBusy ? 'Pruning...' : 'Prune Telemetry (>30d)'}
                    </button>
                    <button
                        type="button"
                        className="sd-button"
                        disabled={loading}
                        onClick={() => void loadPanelData(days)}
                        style={{
                            minHeight: '44px',
                            padding: '8px 14px',
                            borderRadius: '6px',
                            border: '1px solid #445e77',
                            background: '#0c55c0',
                            color: '#f2f7ff',
                            fontWeight: 700,
                            fontSize: '12.5px',
                            cursor: 'pointer',
                        }}
                    >
                        {loading ? 'Refreshing...' : 'Refresh SLO & Queue'}
                    </button>
                </div>
            </div>

            {actionFeedback ? (
                <div
                    role={actionFeedback.kind === 'success' ? 'status' : 'alert'}
                    aria-live="polite"
                    data-mfa-stepup-required={actionFeedback.kind === 'mfa' ? 'true' : undefined}
                    style={{
                        padding: '12px 14px',
                        borderRadius: '8px',
                        border: `1px solid ${actionFeedback.kind === 'success' ? '#4ade80' : (actionFeedback.kind === 'mfa' ? '#86daff' : '#ff5b6e')}`,
                        background: actionFeedback.kind === 'success'
                            ? 'rgba(74, 222, 128, 0.14)'
                            : (actionFeedback.kind === 'mfa' ? 'rgba(12, 85, 192, 0.24)' : 'rgba(239, 68, 68, 0.14)'),
                        color: actionFeedback.kind === 'success' ? '#bbf7d0' : (actionFeedback.kind === 'mfa' ? '#f2f7ff' : '#fecaca'),
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        fontSize: '13px',
                        fontWeight: 600,
                    }}
                >
                    <span>{actionFeedback.text}</span>
                    {actionFeedback.href ? (
                        <a
                            href={actionFeedback.href}
                            className="sd-button sd-primary"
                            style={{
                                minHeight: '44px',
                                padding: '8px 14px',
                                borderRadius: '6px',
                                border: '1px solid #86daff',
                                background: '#0c55c0',
                                color: '#f2f7ff',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                fontWeight: 700,
                            }}
                        >
                            {actionFeedback.linkLabel || 'Verify MFA Step-Up'}
                        </a>
                    ) : null}
                </div>
            ) : null}

            {error ? (
                <div
                    role="alert"
                    style={{
                        padding: '12px 14px',
                        borderRadius: '8px',
                        border: '1px solid #ff5b6e',
                        background: 'rgba(239, 68, 68, 0.14)',
                        color: '#fecaca',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        fontSize: '13px',
                    }}
                >
                    <span>{error}</span>
                    {sessionExpired ? (
                        <a
                            href="/auth/login?redirect=%2Fadmin%2Ftrivia-operations"
                            style={{
                                minHeight: '44px',
                                padding: '8px 14px',
                                borderRadius: '6px',
                                border: '1px solid #86daff',
                                background: '#0c55c0',
                                color: '#f2f7ff',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                fontWeight: 700,
                            }}
                        >
                            Sign In Again
                        </a>
                    ) : null}
                </div>
            ) : null}

            {/* Section 1: First-Party RUM SLO Dashboard */}
            <section
                data-admin-rum-slo-panel="true"
                aria-label="First-Party RUM SLO Dashboard"
                style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
                <h3 style={{ margin: 0, fontSize: '15px', color: '#86daff', fontWeight: 700 }}>
                    First-Party RUM SLO Dashboard
                </h3>
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Per-Surface RUM SLO Table"
                    style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%', border: '1px solid #283746', borderRadius: '8px' }}
                >
                    {loading && rumSurfaces.length === 0 ? (
                        <div style={{ padding: '16px', color: '#bdd0e2', fontSize: '13px' }}>
                            Loading RUM SLO Telemetry...
                        </div>
                    ) : rumSurfaces.length === 0 ? (
                        <div style={{ padding: '16px', color: '#bdd0e2', fontSize: '13px' }}>
                            No First-Party RUM Samples Recorded In This Window.
                        </div>
                    ) : (
                        <table style={{ width: '100%', minWidth: '760px', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={thStyle}>Surface</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Samples</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>P75 LCP</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>P75 INP</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>P75 CLS</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>P95 API</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>API Errors</th>
                                    <th style={thStyle}>Budget Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rumSurfaces.map((row, idx) => {
                                    const surfaceName = String(row.surface || row.route || `surface_${idx}`);
                                    const samples = numOrNull(row.samples ?? row.sampleCount ?? row.sample_count) ?? 0;
                                    const p95Api = numOrNull(row.p95ApiMs ?? row.p95_api_ms ?? row.apiP95Ms);
                                    const apiErrors = numOrNull(row.apiErrors ?? row.api_errors ?? row.apiErrorCount ?? row.api_error_count) ?? 0;
                                    const budget = evaluateSurfaceBudget(row);
                                    return (
                                        <tr key={surfaceName}>
                                            <td style={{ ...tdStyle, fontWeight: 700 }}>{surfaceName}</td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>{samples.toLocaleString()}</td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>
                                                {budget.lcp !== null ? (
                                                    <BudgetPill ok={budget.lcpOk} label={`${Math.round(budget.lcp)}ms`} />
                                                ) : '-'}
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>
                                                {budget.inp !== null ? (
                                                    <BudgetPill ok={budget.inpOk} label={`${Math.round(budget.inp)}ms`} />
                                                ) : '-'}
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>
                                                {budget.cls !== null ? (
                                                    <BudgetPill ok={budget.clsOk} label={budget.cls.toFixed(3)} />
                                                ) : '-'}
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right', color: '#bdd0e2' }}>
                                                {p95Api !== null ? `${Math.round(p95Api)}ms` : '-'}
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right', color: apiErrors > 0 ? '#ff5b6e' : '#4ade80' }}>
                                                {apiErrors.toLocaleString()}
                                            </td>
                                            <td style={tdStyle}>
                                                <BudgetPill
                                                    ok={budget.allOk}
                                                    label={budget.allOk ? 'Within Budget' : 'SLO Breach'}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </section>

            {/* Section 2: Real-Time Fair-Play Anomaly Triage Queue */}
            <section
                data-admin-integrity-queue="true"
                aria-label="Real-Time Fair-Play Anomaly Triage Queue"
                style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
                <h3 style={{ margin: 0, fontSize: '15px', color: '#86daff', fontWeight: 700 }}>
                    {`Real-Time Fair-Play Anomaly Triage Queue (Risk >= 30 | ${integritySignals.length} Flagged)`}
                </h3>
                <div
                    tabIndex={0}
                    role="region"
                    aria-label="Fair-Play Anomaly Triage Table"
                    style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%', border: '1px solid #283746', borderRadius: '8px' }}
                >
                    {loading && integritySignals.length === 0 ? (
                        <div style={{ padding: '16px', color: '#bdd0e2', fontSize: '13px' }}>
                            Loading Fair-Play Anomaly Queue...
                        </div>
                    ) : integritySignals.length === 0 ? (
                        <div style={{ padding: '16px', color: '#bdd0e2', fontSize: '13px' }}>
                            Zero Flagged Integrity Signals With Risk Score 30 Or Higher In This Window.
                        </div>
                    ) : (
                        <table style={{ width: '100%', minWidth: '920px', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={thStyle}>Player</th>
                                    <th style={thStyle}>Mode</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Risk Score</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Tab Blurs</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Copy / Paste</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Min / Avg Ms</th>
                                    <th style={thStyle}>Operator Note</th>
                                    <th style={{ ...thStyle, textAlign: 'right' }}>Triage Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {integritySignals.map((sig) => {
                                    const signalId = String(sig.id || sig.signalId || sig.signal_id || '');
                                    const username = String(sig.username || sig.displayName || sig.display_name || `Player ${signalId.slice(0, 6)}`);
                                    const mode = formatToken(sig.mode, 'Solo');
                                    const riskScore = numOrNull(sig.riskScore ?? sig.risk_score) ?? 0;
                                    const tabBlurs = numOrNull(sig.tabBlurCount ?? sig.tab_blur_count) ?? 0;
                                    const copies = numOrNull(sig.copyAttemptCount ?? sig.copy_attempt_count) ?? 0;
                                    const pastes = numOrNull(sig.pasteAttemptCount ?? sig.paste_attempt_count) ?? 0;
                                    const minMs = numOrNull(sig.minAnswerMs ?? sig.min_answer_ms);
                                    const avgMs = numOrNull(sig.avgAnswerMs ?? sig.avg_answer_ms);
                                    const triageStatus = String(sig.triageStatus || sig.triage_status || sig.resolution || '');
                                    const busy = Boolean(triageBusyIds[signalId]);
                                    return (
                                        <tr key={signalId || `${username}-${mode}`}>
                                            <td style={{ ...tdStyle, fontWeight: 700 }}>
                                                <div>{username}</div>
                                                {triageStatus ? (
                                                    <div style={{ fontSize: '11.5px', color: '#86daff', marginTop: '2px' }}>
                                                        {`Status: ${formatToken(triageStatus)}`}
                                                    </div>
                                                ) : null}
                                            </td>
                                            <td style={tdStyle}>{mode}</td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>
                                                <BudgetPill ok={riskScore < 50} label={`${riskScore}`} />
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>{tabBlurs.toLocaleString()}</td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>{`${copies} / ${pastes}`}</td>
                                            <td style={{ ...tdStyle, textAlign: 'right', color: '#bdd0e2' }}>
                                                {`${minMs !== null ? `${Math.round(minMs)}ms` : '-'} / ${avgMs !== null ? `${Math.round(avgMs)}ms` : '-'}`}
                                            </td>
                                            <td style={{ ...tdStyle, whiteSpace: 'normal', minWidth: '170px' }}>
                                                <input
                                                    type="text"
                                                    aria-label={`Triage Note For ${username}`}
                                                    value={triageNotes[signalId] || ''}
                                                    onChange={(e) => setTriageNotes((prev) => ({ ...prev, [signalId]: e.target.value }))}
                                                    placeholder="Optional Triage Note"
                                                    style={{
                                                        width: '100%',
                                                        minHeight: '38px',
                                                        boxSizing: 'border-box',
                                                        padding: '6px 8px',
                                                        borderRadius: '6px',
                                                        border: '1px solid #3a4c5e',
                                                        background: '#09111a',
                                                        color: '#f2f7ff',
                                                        fontSize: '12px',
                                                    }}
                                                />
                                            </td>
                                            <td style={{ ...tdStyle, textAlign: 'right' }}>
                                                <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '6px' }}>
                                                    <button
                                                        type="button"
                                                        data-triage-action="dismiss"
                                                        disabled={busy || !signalId}
                                                        onClick={() => void handleTriageSignal(sig, 'dismiss')}
                                                        style={{
                                                            minHeight: '44px',
                                                            padding: '6px 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid #4ade80',
                                                            background: 'rgba(74, 222, 128, 0.14)',
                                                            color: '#bbf7d0',
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        Dismiss
                                                    </button>
                                                    <button
                                                        type="button"
                                                        data-triage-action="warn"
                                                        disabled={busy || !signalId}
                                                        onClick={() => void handleTriageSignal(sig, 'warn')}
                                                        style={{
                                                            minHeight: '44px',
                                                            padding: '6px 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid #86daff',
                                                            background: 'rgba(12, 85, 192, 0.34)',
                                                            color: '#f2f7ff',
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        Warn
                                                    </button>
                                                    <button
                                                        type="button"
                                                        data-triage-action="flag_review"
                                                        disabled={busy || !signalId}
                                                        onClick={() => void handleTriageSignal(sig, 'flag_review')}
                                                        style={{
                                                            minHeight: '44px',
                                                            padding: '6px 10px',
                                                            borderRadius: '6px',
                                                            border: '1px solid #ff5b6e',
                                                            background: '#671b24',
                                                            color: '#f2f7ff',
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        Flag Review
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </section>
        </div>
    );
}
