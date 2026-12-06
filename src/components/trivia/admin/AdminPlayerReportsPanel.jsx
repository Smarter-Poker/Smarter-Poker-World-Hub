import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

function formatTitleToken(raw, fallback = 'Other') {
    const text = String(raw || '').trim();
    if (!text) return fallback;
    return text
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
}

/**
 * Lazy-loaded Player Question Reports Triage Panel for /admin/trivia-pool.
 * Connects to /api/admin/trivia-reports-workbench (Bearer + canCurate + MFA on POST).
 */
export default function AdminPlayerReportsPanel({ fetchWithAuth, onTriaged }) {
    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [mfaRequired, setMfaRequired] = useState(false);
    const [busyId, setBusyId] = useState('');
    const [feedback, setFeedback] = useState('');

    const loadReports = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-reports-workbench?limit=100');
            const payload = await resp.json().catch(() => ({}));
            if (resp.status === 401) {
                setError('Operator Session Expired. Please Sign In Again.');
                return;
            }
            if (!resp.ok || !payload?.success) {
                setError(payload?.error || 'Could Not Load Player Reports Queue.');
                return;
            }
            setReports(Array.isArray(payload.reports) ? payload.reports : []);
        } catch {
            setError('Could Not Reach Player Reports Workbench.');
        } finally {
            setLoading(false);
        }
    }, [fetchWithAuth]);

    useEffect(() => {
        void loadReports();
    }, [loadReports]);

    const handleTriage = async (reportId, state) => {
        if (!reportId || busyId) return;
        setBusyId(reportId);
        setFeedback('');
        setError('');
        setMfaRequired(false);
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-reports-workbench', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reportId, state }),
            });
            const payload = await resp.json().catch(() => ({}));
            if (resp.status === 401) {
                setError('Operator Session Expired. Please Sign In Again.');
                return;
            }
            if (resp.status === 403 && payload?.requiresMfa === true) {
                setMfaRequired(true);
                setError(payload?.error || 'Multi-Factor Verification Is Required Before Triaging Reports.');
                return;
            }
            if (!resp.ok || !payload?.success) {
                setError(payload?.error || 'Could Not Triage Report.');
                return;
            }
            setFeedback(`Report Marked ${formatTitleToken(state, 'Updated')}.`);
            await loadReports();
            onTriaged?.();
        } catch {
            setError('Report Triage Request Failed.');
        } finally {
            setBusyId('');
        }
    };

    return (
        <section
            data-admin-player-reports="true"
            aria-label="Player Question Reports Queue"
            style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#f2f7ff' }}>
                        Player Question Reports ({reports.length})
                    </h2>
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#bdd0e2' }}>
                        Upholding A Valid Report Keeps The Question Quarantined And Credits The Reporter On Their Trivia Stats Page.
                    </p>
                </div>
                <button
                    type="button"
                    className="sd-button"
                    onClick={() => void loadReports()}
                    disabled={loading}
                    style={{ minHeight: '44px', minWidth: '44px', padding: '8px 14px' }}
                >
                    {loading ? 'Refreshing...' : 'Refresh Reports'}
                </button>
            </div>

            {error ? (
                <div
                    role="alert"
                    className="sd-panel"
                    style={{
                        padding: '12px 14px',
                        borderColor: '#ff5b6e',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                    }}
                >
                    <p style={{ margin: 0, color: '#ff5b6e', fontSize: '0.88rem' }}>{error}</p>
                    {mfaRequired ? (
                        <Link
                            href="/auth/mfa?redirect=/admin/trivia-pool"
                            className="sd-button sd-primary"
                            data-admin-reports-mfa-link="true"
                            style={{ minHeight: '44px', padding: '8px 14px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                        >
                            Complete MFA Verification
                        </Link>
                    ) : null}
                </div>
            ) : null}
            {feedback ? (
                <p role="status" aria-live="polite" style={{ margin: 0, color: '#4ade80', fontSize: '0.88rem' }}>{feedback}</p>
            ) : null}

            {loading && reports.length === 0 ? (
                <div className="sd-panel" role="status" aria-live="polite" style={{ padding: '16px', color: '#bdd0e2', fontSize: '0.88rem' }}>
                    Loading Open Player Question Reports...
                </div>
            ) : !loading && reports.length === 0 ? (
                <div className="sd-panel" style={{ padding: '16px', color: '#bdd0e2', fontSize: '0.88rem' }}>
                    Zero Open Player Question Reports. The Pool Is Clean.
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {reports.map((report) => {
                        const id = report.id || report.report_id;
                        const isBusy = busyId === id;
                        return (
                            <article
                                key={id}
                                className="sd-panel"
                                style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.84rem' }}>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                                        <span
                                            style={{
                                                padding: '3px 10px',
                                                borderRadius: '999px',
                                                border: '1px solid #86daff',
                                                background: '#040d18',
                                                color: '#86daff',
                                                fontSize: '12px',
                                                fontWeight: 700,
                                            }}
                                        >
                                            {formatTitleToken(report.reason, 'Other')}
                                        </span>
                                        {report.category ? (
                                            <span style={{ color: '#bdd0e2', fontSize: '12px' }}>
                                                {formatTitleToken(report.category, 'General')}
                                                {report.difficulty ? ` | ${formatTitleToken(report.difficulty, 'Medium')}` : ''}
                                            </span>
                                        ) : null}
                                    </div>
                                    <span style={{ color: '#bdd0e2', fontSize: '12px' }}>
                                        State: {formatTitleToken(report.state, 'Open')} | Question: {String(report.question_id || '').slice(0, 8)}
                                    </span>
                                </div>
                                {report.question ? (
                                    <p style={{ margin: 0, color: '#f2f7ff', fontSize: '0.94rem', lineHeight: 1.45 }}>{report.question}</p>
                                ) : (
                                    <p style={{ margin: 0, color: '#9ab0c7', fontSize: '0.84rem' }}>
                                        Question Text Unavailable For This Record.
                                    </p>
                                )}
                                {Array.isArray(report.options) && report.options.length > 0 ? (
                                    <ol style={{ margin: '2px 0 0', paddingLeft: '18px', color: '#bdd0e2', fontSize: '0.82rem', display: 'grid', gap: '2px' }}>
                                        {report.options.map((opt, idx) => (
                                            <li key={idx} style={{ color: idx === report.correct_index ? '#4ade80' : '#bdd0e2' }}>
                                                {opt}{idx === report.correct_index ? ' (Keyed Answer)' : ''}
                                            </li>
                                        ))}
                                    </ol>
                                ) : null}
                                {report.note ? (
                                    <p style={{ margin: 0, color: '#86daff', fontSize: '0.84rem' }}>Player Note: {report.note}</p>
                                ) : null}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                                    <button
                                        type="button"
                                        className="sd-button sd-primary"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'upheld')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        {isBusy ? 'Updating...' : 'Uphold Report'}
                                    </button>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'dismissed')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        {isBusy ? 'Updating...' : 'Dismiss'}
                                    </button>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'duplicate')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        {isBusy ? 'Updating...' : 'Mark Duplicate'}
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
