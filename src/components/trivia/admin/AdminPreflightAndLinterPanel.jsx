import { useMemo, useState } from 'react';
import { lintTriviaQuestion } from '../../../lib/trivia/questionQualityLinter.mjs';

function formatLintIssue(code) {
    const clean = String(code || '').trim();
    if (!clean) return '';
    return clean
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

/**
 * Lazy-loaded 1 PM Matinee & 8 PM Nightly CT Go/No-Go Preflight Runner, Fair-Play
 * Integrity Anomaly Scorecard, and Pre-Publish Question Quality Linter for /admin/trivia-pool.
 */
export default function AdminPreflightAndLinterPanel({ fetchWithAuth }) {
    const [preflight, setPreflight] = useState(null);
    const [preflightBusy, setPreflightBusy] = useState(false);
    const [preflightError, setPreflightError] = useState('');
    const [preflightAuthExpired, setPreflightAuthExpired] = useState(false);

    // Pre-publish question linter sandbox state
    const [draftQuestion, setDraftQuestion] = useState('');
    const [draftOptions, setDraftOptions] = useState(['', '', '', '']);
    const [draftCorrect, setDraftCorrect] = useState(0);
    const [draftExplanation, setDraftExplanation] = useState('');

    const runPreflight = async () => {
        setPreflightBusy(true);
        setPreflightError('');
        setPreflightAuthExpired(false);
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-preflight');
            const payload = await resp.json().catch(() => ({}));
            if (resp.status === 401) {
                setPreflightAuthExpired(true);
                setPreflightError('Operator Session Expired. Please Sign In Again.');
                return;
            }
            if (!resp.ok || !payload?.success) {
                setPreflightError(payload?.error || 'Tournament Preflight Request Failed.');
                return;
            }
            setPreflight(payload);
        } catch {
            setPreflightError('Could Not Reach The Tournament Preflight Service. Please Try Again.');
        } finally {
            setPreflightBusy(false);
        }
    };

    const clearDraft = () => {
        setDraftQuestion('');
        setDraftOptions(['', '', '', '']);
        setDraftCorrect(0);
        setDraftExplanation('');
    };

    const lintResult = useMemo(() => {
        if (!draftQuestion.trim()) return null;
        return lintTriviaQuestion({
            question: draftQuestion,
            options: draftOptions,
            correctIndex: draftCorrect,
            explanation: draftExplanation,
        });
    }, [draftCorrect, draftExplanation, draftOptions, draftQuestion]);

    const hasDraftInput = Boolean(
        draftQuestion.trim() || draftExplanation.trim() || draftOptions.some((opt) => opt.trim()),
    );
    const passPct = preflight && preflight.totalCount > 0
        ? Math.round((preflight.passedCount / preflight.totalCount) * 100)
        : 0;
    const activeSlotBanner = useMemo(() => {
        const instances = Array.isArray(preflight?.upcomingInstances) ? preflight.upcomingInstances : [];
        if (instances.length === 0) return '1 PM MATINEE / 8 PM NIGHTLY CT';
        const labels = new Set(instances.map((item) => String(item?.slotLabel || '').toUpperCase()).filter(Boolean));
        const hasMatinee = [...labels].some((l) => l.includes('MATINEE') || l.includes('1:00 PM') || l.includes('1 PM'));
        const hasNightly = [...labels].some((l) => l.includes('NIGHTLY') || l.includes('8:00 PM') || l.includes('8 PM'));
        if (hasMatinee && hasNightly) return '1 PM MATINEE / 8 PM NIGHTLY CT';
        if (hasMatinee) return '1 PM MATINEE CT';
        if (hasNightly) return '8 PM NIGHTLY CT';
        return '1 PM MATINEE / 8 PM NIGHTLY CT';
    }, [preflight?.upcomingInstances]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px' }}>
            <section
                className="sd-panel"
                data-admin-nightly-preflight-panel="true"
                aria-label="1 PM Matinee & 8 PM Nightly CT Go/No-Go Preflight And Integrity Anomalies"
                style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', color: '#f2f7ff' }}>
                            1 PM Matinee &amp; 8 PM Nightly CT Go/No-Go Preflight And Fair-Play Anomaly Scanner
                        </h3>
                        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#bdd0e2' }}>
                            Verifies Release Flags, Pool Depth, Open Reports, SEO Catalog, Active 1 PM Matinee &amp; 8 PM Nightly CT Instances, And Pre-Payout Fair-Play Anomalies In One Pass.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="sd-button sd-primary"
                        data-run-750-preflight="true"
                        disabled={preflightBusy}
                        onClick={() => void runPreflight()}
                        style={{ minHeight: '44px', padding: '8px 16px' }}
                    >
                        {preflightBusy ? 'Running Preflight...' : 'Run 1 PM / 8 PM CT Preflight'}
                    </button>
                </div>

                {preflightError ? (
                    <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                        <p style={{ margin: 0, color: '#ff5b6e', fontSize: '0.86rem' }}>{preflightError}</p>
                        {preflightAuthExpired ? (
                            <a
                                href="/auth/login?redirect=%2Fadmin%2Ftrivia-pool"
                                className="sd-button sd-primary"
                                style={{ minHeight: '44px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', textDecoration: 'none', fontSize: '12.5px' }}
                            >
                                Sign In Again
                            </a>
                        ) : null}
                    </div>
                ) : null}

                {preflight ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div
                            role="status"
                            aria-live="polite"
                            style={{ fontSize: '0.9rem', fontWeight: 700, color: preflight.ok ? '#4ade80' : '#ff5b6e' }}
                        >
                            {preflight.ok
                                ? `GO FOR ${activeSlotBanner} (${preflight.passedCount}/${preflight.totalCount} Checks Passed In ${preflight.durationMs}ms)`
                                : `ATTENTION REQUIRED (${preflight.passedCount}/${preflight.totalCount} Checks Passed)`}
                        </div>
                        <div
                            role="progressbar"
                            aria-label="Nightly Preflight Pass Rate"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={passPct}
                            style={{
                                width: '100%',
                                height: '8px',
                                borderRadius: '999px',
                                background: '#040d18',
                                border: '1px solid #243951',
                                overflow: 'hidden',
                            }}
                        >
                            <div
                                style={{
                                    width: `${passPct}%`,
                                    height: '100%',
                                    background: preflight.ok ? '#4ade80' : '#ff5b6e',
                                    borderRadius: '999px',
                                }}
                            />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                            {(preflight.checks || []).map((chk) => (
                                <div
                                    key={chk.id}
                                    style={{
                                        padding: '10px 12px',
                                        borderRadius: '8px',
                                        border: `1px solid ${chk.passed ? 'rgba(74, 222, 128, 0.55)' : 'rgba(255, 91, 110, 0.55)'}`,
                                        background: '#040d18',
                                    }}
                                >
                                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: chk.passed ? '#4ade80' : '#ff5b6e' }}>
                                        {chk.passed ? 'PASS' : 'FAIL'} | {chk.label}
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#bdd0e2', marginTop: '3px' }}>{chk.detail}</div>
                                </div>
                            ))}
                        </div>
                        {preflight.integrityAnomalies ? (
                            <div
                                data-integrity-anomaly-summary="true"
                                style={{
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #445e77',
                                    background: '#040d18',
                                    fontSize: '0.84rem',
                                    color: '#bdd0e2',
                                }}
                            >
                                <strong style={{ color: '#86daff' }}>Fair-Play Anomaly Queue:</strong>{' '}
                                {preflight.integrityAnomalies.criticalCount} Critical | {preflight.integrityAnomalies.highCount} High | {preflight.integrityAnomalies.watchCount} Watch | {preflight.integrityAnomalies.velocityAlertCount} Velocity Alerts
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </section>

            <section
                className="sd-panel"
                data-admin-question-linter="true"
                aria-label="Pre-Publish Question Quality Linter"
                style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', color: '#f2f7ff' }}>
                            Pre-Publish Question Quality Linter
                        </h3>
                        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#bdd0e2' }}>
                            Check Mobile Compact Fit, Longest-Option-Is-Correct Bias, Duplicate Options, And Explanation Completeness Before Adding Questions To The Pool.
                        </p>
                    </div>
                    {hasDraftInput ? (
                        <button
                            type="button"
                            className="sd-button"
                            onClick={clearDraft}
                            style={{ minHeight: '44px', padding: '8px 14px' }}
                        >
                            Clear Draft
                        </button>
                    ) : null}
                </div>
                <textarea
                    rows={2}
                    value={draftQuestion}
                    onChange={(e) => setDraftQuestion(e.target.value)}
                    placeholder="Paste Draft Question Prompt..."
                    aria-label="Draft Question Prompt"
                    style={{ padding: '10px', borderRadius: '8px', background: '#040d18', color: '#f2f7ff', border: '1px solid #445e77' }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
                    {draftOptions.map((opt, idx) => (
                        <input
                            key={idx}
                            type="text"
                            value={opt}
                            onChange={(e) => {
                                const next = [...draftOptions];
                                next[idx] = e.target.value;
                                setDraftOptions(next);
                            }}
                            placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                            aria-label={`Draft Option ${String.fromCharCode(65 + idx)}`}
                            style={{ minHeight: '44px', padding: '8px 10px', borderRadius: '8px', background: '#040d18', color: '#f2f7ff', border: '1px solid #445e77' }}
                        />
                    ))}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.84rem', color: '#bdd0e2' }}>
                        Correct Slot:{' '}
                        <select
                            value={draftCorrect}
                            onChange={(e) => setDraftCorrect(Number(e.target.value))}
                            style={{ minHeight: '44px', padding: '6px 10px', borderRadius: '8px', background: '#040d18', color: '#f2f7ff', border: '1px solid #445e77' }}
                        >
                            <option value={0}>A (0)</option>
                            <option value={1}>B (1)</option>
                            <option value={2}>C (2)</option>
                            <option value={3}>D (3)</option>
                        </select>
                    </label>
                    <input
                        type="text"
                        value={draftExplanation}
                        onChange={(e) => setDraftExplanation(e.target.value)}
                        placeholder="Explanation (Min 25 Chars)..."
                        aria-label="Draft Explanation"
                        style={{ flex: '1 1 260px', minHeight: '44px', padding: '8px 10px', borderRadius: '8px', background: '#040d18', color: '#f2f7ff', border: '1px solid #445e77' }}
                    />
                </div>
                {lintResult ? (
                    <div
                        role="status"
                        aria-live="polite"
                        data-linter-result-score={lintResult.score}
                        style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${lintResult.valid ? 'rgba(74, 222, 128, 0.55)' : 'rgba(255, 91, 110, 0.55)'}`,
                            background: '#040d18',
                            fontSize: '0.85rem',
                            color: '#f2f7ff',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                        }}
                    >
                        <strong>Quality Score: {lintResult.score}/100 ({lintResult.valid ? 'Ready' : 'Blocked'})</strong>
                        {lintResult.errors.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                                <span style={{ color: '#ff5b6e', fontWeight: 700, fontSize: '12px' }}>Errors:</span>
                                {lintResult.errors.map((errCode) => (
                                    <span
                                        key={errCode}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: '999px',
                                            border: '1px solid #ff5b6e',
                                            color: '#ff5b6e',
                                            fontSize: '12px',
                                        }}
                                    >
                                        {formatLintIssue(errCode)}
                                    </span>
                                ))}
                            </div>
                        ) : null}
                        {lintResult.warnings.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                                <span style={{ color: '#86daff', fontWeight: 700, fontSize: '12px' }}>Warnings:</span>
                                {lintResult.warnings.map((warnCode) => (
                                    <span
                                        key={warnCode}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: '999px',
                                            border: '1px solid #86daff',
                                            color: '#86daff',
                                            fontSize: '12px',
                                        }}
                                    >
                                        {formatLintIssue(warnCode)}
                                    </span>
                                ))}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </section>
        </div>
    );
}
