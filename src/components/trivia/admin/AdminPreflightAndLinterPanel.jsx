import { useMemo, useState } from 'react';
import { lintTriviaQuestion } from '../../../lib/trivia/questionQualityLinter.mjs';

/**
 * Lazy-loaded 7:50 PM Go/No-Go Preflight Runner, Fair-Play Integrity Anomaly
 * Scorecard, and Pre-Publish Question Quality Linter for /admin/trivia-pool.
 */
export default function AdminPreflightAndLinterPanel({ fetchWithAuth }) {
    const [preflight, setPreflight] = useState(null);
    const [preflightBusy, setPreflightBusy] = useState(false);
    const [preflightError, setPreflightError] = useState('');

    // Pre-publish question linter sandbox state
    const [draftQuestion, setDraftQuestion] = useState('');
    const [draftOptions, setDraftOptions] = useState(['', '', '', '']);
    const [draftCorrect, setDraftCorrect] = useState(0);
    const [draftExplanation, setDraftExplanation] = useState('');

    const runPreflight = async () => {
        setPreflightBusy(true);
        setPreflightError('');
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-preflight');
            const payload = await resp.json().catch(() => ({}));
            if (!resp.ok || !payload?.success) {
                setPreflightError(payload?.error || '7:50 PM Preflight Request Failed.');
                return;
            }
            setPreflight(payload);
        } catch {
            setPreflightError('Could Not Reach /api/admin/trivia-preflight.');
        } finally {
            setPreflightBusy(false);
        }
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

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px' }}>
            <section
                className="sd-panel"
                data-admin-nightly-preflight-panel="true"
                aria-label="7:50 PM Go/No-Go Preflight And Integrity Anomalies"
                style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '1rem', color: '#f2f7ff' }}>
                            7:50 PM CT Go/No-Go Preflight & Fair-Play Anomaly Scanner
                        </h3>
                        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#bdd0e2' }}>
                            Verifies release flags, pool depth, open reports, SEO catalog, active Nightly instance, and pre-payout fair-play anomalies in one pass.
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
                        {preflightBusy ? 'Running Preflight...' : 'Run 7:50 PM Preflight'}
                    </button>
                </div>

                {preflightError ? (
                    <p role="alert" style={{ margin: 0, color: '#fca5a5', fontSize: '0.86rem' }}>{preflightError}</p>
                ) : null}

                {preflight ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 700, color: preflight.ok ? '#86efac' : '#fca5a5' }}>
                            {preflight.ok
                                ? `GO FOR 8 PM CT (${preflight.passedCount}/${preflight.totalCount} Checks Passed In ${preflight.durationMs}ms)`
                                : `ATTENTION REQUIRED (${preflight.passedCount}/${preflight.totalCount} Checks Passed)`}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                            {(preflight.checks || []).map((chk) => (
                                <div
                                    key={chk.id}
                                    style={{
                                        padding: '10px 12px',
                                        borderRadius: '8px',
                                        border: `1px solid ${chk.passed ? 'rgba(74, 222, 128, 0.55)' : 'rgba(248, 113, 113, 0.55)'}`,
                                        background: '#050607',
                                    }}
                                >
                                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: chk.passed ? '#86efac' : '#fca5a5' }}>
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
                                    background: '#050607',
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
                <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', color: '#f2f7ff' }}>
                        Pre-Publish Question Quality Linter
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#bdd0e2' }}>
                        Check mobile compact fit, longest-option-is-correct bias, duplicate options, and explanation completeness before adding questions to the pool.
                    </p>
                </div>
                <textarea
                    rows={2}
                    value={draftQuestion}
                    onChange={(e) => setDraftQuestion(e.target.value)}
                    placeholder="Paste draft question prompt..."
                    aria-label="Draft Question Prompt"
                    style={{ padding: '10px', borderRadius: '8px', background: '#050607', color: '#f2f7ff', border: '1px solid #445e77' }}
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
                            style={{ minHeight: '44px', padding: '8px 10px', borderRadius: '8px', background: '#050607', color: '#f2f7ff', border: '1px solid #445e77' }}
                        />
                    ))}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.84rem', color: '#bdd0e2' }}>
                        Correct Slot:{' '}
                        <select
                            value={draftCorrect}
                            onChange={(e) => setDraftCorrect(Number(e.target.value))}
                            style={{ minHeight: '44px', padding: '6px 10px', borderRadius: '8px', background: '#050607', color: '#f2f7ff', border: '1px solid #445e77' }}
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
                        placeholder="Explanation (min 25 chars)..."
                        aria-label="Draft Explanation"
                        style={{ flex: '1 1 260px', minHeight: '44px', padding: '8px 10px', borderRadius: '8px', background: '#050607', color: '#f2f7ff', border: '1px solid #445e77' }}
                    />
                </div>
                {lintResult ? (
                    <div
                        role="status"
                        data-linter-result-score={lintResult.score}
                        style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${lintResult.valid ? 'rgba(74, 222, 128, 0.55)' : 'rgba(248, 113, 113, 0.55)'}`,
                            background: '#050607',
                            fontSize: '0.85rem',
                            color: '#f2f7ff',
                        }}
                    >
                        <strong>Quality Score: {lintResult.score}/100 ({lintResult.valid ? 'Ready' : 'Blocked'})</strong>
                        {lintResult.errors.length > 0 ? (
                            <div style={{ color: '#fca5a5', marginTop: '4px' }}>Errors: {lintResult.errors.join(', ')}</div>
                        ) : null}
                        {lintResult.warnings.length > 0 ? (
                            <div style={{ color: '#fde68a', marginTop: '4px' }}>Warnings: {lintResult.warnings.join(', ')}</div>
                        ) : null}
                    </div>
                ) : null}
            </section>
        </div>
    );
}
