import { useCallback, useEffect, useState } from 'react';

/**
 * Lazy-loaded Player Question Reports Triage Panel for /admin/trivia-pool.
 * Connects to /api/admin/trivia-reports-workbench (Bearer + MFA on POST).
 */
export default function AdminPlayerReportsPanel({ fetchWithAuth, onTriaged }) {
    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [busyId, setBusyId] = useState('');
    const [feedback, setFeedback] = useState('');

    const loadReports = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-reports-workbench?limit=100');
            const payload = await resp.json().catch(() => ({}));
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
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-reports-workbench', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reportId, state }),
            });
            const payload = await resp.json().catch(() => ({}));
            if (!resp.ok || !payload?.success) {
                setError(payload?.error || 'Could Not Triage Report.');
                return;
            }
            setFeedback(`Report Marked ${state}.`);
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
                <p role="alert" style={{ margin: 0, color: '#fca5a5', fontSize: '0.88rem' }}>{error}</p>
            ) : null}
            {feedback ? (
                <p role="status" style={{ margin: 0, color: '#86efac', fontSize: '0.88rem' }}>{feedback}</p>
            ) : null}

            {!loading && reports.length === 0 ? (
                <div className="sd-panel" style={{ padding: '16px', color: '#bdd0e2' }}>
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
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
                                    <strong style={{ color: '#86daff' }}>{report.reason || 'other'}</strong>
                                    <span style={{ color: '#bdd0e2' }}>
                                        State: {report.state || 'open'} | Question: {String(report.question_id || '').slice(0, 8)}
                                    </span>
                                </div>
                                {report.question ? (
                                    <p style={{ margin: 0, color: '#f2f7ff', fontSize: '0.92rem' }}>{report.question}</p>
                                ) : null}
                                {report.note ? (
                                    <p style={{ margin: 0, color: '#bdd0e2', fontSize: '0.84rem' }}>Player Note: {report.note}</p>
                                ) : null}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    <button
                                        type="button"
                                        className="sd-button sd-primary"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'upheld')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        Uphold Report
                                    </button>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'dismissed')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        Dismiss
                                    </button>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        disabled={isBusy}
                                        onClick={() => void handleTriage(id, 'duplicate')}
                                        style={{ minHeight: '44px', padding: '8px 14px' }}
                                    >
                                        Mark Duplicate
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
