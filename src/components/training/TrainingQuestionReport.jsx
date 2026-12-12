import React, { useEffect, useState } from 'react';
import { authedFetch } from '../../lib/authUtils';
import { buildForensicSpotReportBundle } from '../../lib/training/wave16Core.mjs';

const REASONS = [
    ['inaccurate_answer', 'Answer'],
    ['unclear_wording', 'Wording'],
    ['illegal_action', 'Actions'],
    ['visual_mismatch', 'Visual'],
];

/**
 * The same canonical reporting control is used by the poker table and the
 * psychology trainer. Keeping it here prevents one gameplay family from
 * silently losing the audit/reporting path when its feedback UI changes.
 */
export default function TrainingQuestionReport({
    gameId,
    question,
    attemptId = null,
    snapshotKey = null,
    trainerConfig = null,
    actionTimeline = null,
}) {
    const [state, setState] = useState({
        open: false,
        submitting: false,
        sent: false,
        error: '',
    });

    const questionId = question?.id || question?.scenario?.id;

    useEffect(() => {
        setState({ open: false, submitting: false, sent: false, error: '' });
    }, [questionId]);

    const submit = async (reason) => {
        if (!gameId || !questionId) {
            setState((current) => ({
                ...current,
                error: 'This Question Has No Canonical Report Id.',
            }));
            return;
        }

        setState({ open: true, submitting: true, sent: false, error: '' });
        try {
            const viewport = typeof window !== 'undefined'
                ? {
                    width: window.innerWidth,
                    height: window.innerHeight,
                    dpr: window.devicePixelRatio || 1,
                }
                : null;
            const resolvedAttemptId = attemptId || question?.attemptId || null;
            const resolvedSnapshotKey = snapshotKey || question?.snapshotKey || question?.solverProvenance?.snapshotKey || null;
            const diagnosticBundle = buildForensicSpotReportBundle({
                question,
                attemptId: resolvedAttemptId,
                snapshotKey: resolvedSnapshotKey,
                commitSha: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || null,
                viewport,
                trainerConfig,
                actionTimeline,
            });
            const response = await authedFetch('/api/training/report-question', {
                method: 'POST',
                body: JSON.stringify({ gameId, questionId, reason, diagnosticBundle }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data.success === false) {
                throw new Error(data.error || `Report failed (${response.status})`);
            }
            setState({ open: false, submitting: false, sent: true, error: '' });
        } catch (error) {
            setState({
                open: true,
                submitting: false,
                sent: false,
                error: error?.message || 'Could Not Submit Report.',
            });
        }
    };

    return (
        <div style={{ display: 'contents' }}>
            <button
                type="button"
                onClick={() => setState((current) => ({
                    ...current,
                    open: !current.open,
                    sent: false,
                    error: '',
                }))}
                aria-expanded={state.open}
                style={{
                    minHeight: 44,
                    padding: '8px 16px',
                    borderRadius: 8,
                    border: '2px solid transparent',
                    background: 'linear-gradient(180deg, #34434c 0%, #0d1b25 12%, #030a0e 52%, #07151d 86%, #142e3b 100%) padding-box, linear-gradient(180deg, #cde7f8 0%, #7ba0bc 38%, #47647a 74%, #8db2cc 100%) border-box',
                    backgroundOrigin: 'border-box',
                    color: state.sent ? '#22C55E' : '#E4E6EB',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                }}
            >
                {state.sent ? 'Report Sent' : 'Report'}
            </button>
            {state.open && (
                <div
                    role="group"
                    aria-label="Report Question Problem"
                    style={{
                        flexBasis: '100%',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                        gap: 8,
                        paddingTop: 6,
                    }}
                >
                    <span
                        data-forensic-report-bundle="true"
                        style={{
                            flexBasis: '100%',
                            textAlign: 'center',
                            fontSize: 12,
                            fontWeight: 700,
                            color: '#38BDF8',
                        }}
                    >
                        Includes Forensic Spot Receipt
                    </span>
                    {REASONS.map(([reason, label]) => (
                        <button
                            type="button"
                            key={reason}
                            disabled={state.submitting}
                            onClick={() => submit(reason)}
                            style={{
                                minHeight: 44,
                                padding: '6px 14px',
                                borderRadius: 8,
                                border: '2px solid transparent',
                                background: 'linear-gradient(180deg, #3d1c23 0%, #1c0b10 60%, #110609 100%) padding-box, linear-gradient(180deg, #cde7f8 0%, #7ba0bc 38%, #47647a 74%, #8db2cc 100%) border-box',
                                backgroundOrigin: 'border-box',
                                color: '#fecaca',
                                fontSize: 13,
                                fontWeight: 700,
                                cursor: state.submitting ? 'wait' : 'pointer',
                            }}
                        >
                            {label}
                        </button>
                    ))}
                    {state.error && (
                        <span
                            role="alert"
                            style={{ flexBasis: '100%', color: '#EF4444', fontSize: 12 }}
                        >
                            {state.error}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
