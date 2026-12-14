import { useCallback, useEffect, useState } from 'react';

const DIFFICULTIES = [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
];

function normalizeFetchResponse(raw) {
    if (raw && typeof raw === 'object' && 'response' in raw) {
        return raw.response;
    }
    return raw;
}

function resolveQuestionId(row) {
    return String(row?.questionId || row?.question_id || row?.id || '').trim();
}

function resolveInitialDifficulty(row) {
    const raw = String(
        row?.difficulty
        || row?.labeledDifficulty
        || row?.labeled_difficulty
        || row?.empiricalDifficulty
        || 'medium',
    ).trim().toLowerCase();
    return ['easy', 'medium', 'hard'].includes(raw) ? raw : 'medium';
}

function resolveInitialOptions(row) {
    if (Array.isArray(row?.options) && row.options.length >= 2) {
        return row.options.slice(0, 4).map((opt) => String(opt ?? ''));
    }
    return ['', '', '', ''];
}

function resolveInitialCorrectIndex(row, optionCount) {
    const raw = Number(row?.correctIndex ?? row?.correct_index ?? 0);
    if (!Number.isInteger(raw) || raw < 0) return 0;
    return Math.min(Math.max(0, optionCount - 1), raw);
}

/**
 * MFA-aware Inline Question Editor & Validator Preview Modal for /admin/trivia-pool.
 * Supports live validation previews (`action: 'preview'`) and immutable revision
 * saves (`action: 'save'`) against POST /api/admin/trivia-question-edit.
 */
export default function AdminQuestionEditorModal({
    isOpen = false,
    questionRow = null,
    fetchWithAuth = null,
    onClose = null,
    onSaved = null,
    nextPath = '/admin/trivia-pool',
}) {
    const questionId = resolveQuestionId(questionRow);
    const [question, setQuestion] = useState('');
    const [options, setOptions] = useState(['', '', '', '']);
    const [correctIndex, setCorrectIndex] = useState(0);
    const [explanation, setExplanation] = useState('');
    const [difficulty, setDifficulty] = useState('medium');
    const [category, setCategory] = useState('');
    const [reason, setReason] = useState('');
    const [previewBusy, setPreviewBusy] = useState(false);
    const [saveBusy, setSaveBusy] = useState(false);
    const [previewReport, setPreviewReport] = useState(null);
    const [feedback, setFeedback] = useState(null);

    const encodedNext = encodeURIComponent(nextPath || '/admin/trivia-pool');

    const callAuthed = useCallback(async (url, init = {}) => {
        if (typeof fetchWithAuth === 'function') {
            const raw = await fetchWithAuth(url, init);
            return normalizeFetchResponse(raw);
        }
        return fetch(url, init);
    }, [fetchWithAuth]);

    useEffect(() => {
        if (!isOpen || !questionRow) return undefined;
        const initOptions = resolveInitialOptions(questionRow);
        const initQuestion = String(questionRow.question || questionRow.question_preview || questionRow.questionPreview || '');
        const initExplanation = String(questionRow.explanation || '');
        const initDiff = resolveInitialDifficulty(questionRow);
        const initCorrect = resolveInitialCorrectIndex(questionRow, initOptions.length);
        const initCategory = String(questionRow.category || '');

        setQuestion(initQuestion);
        setOptions(initOptions);
        setCorrectIndex(initCorrect);
        setExplanation(initExplanation);
        setDifficulty(initDiff);
        setCategory(initCategory);
        setReason('');
        setPreviewReport(null);
        setFeedback(null);
        return undefined;
    }, [isOpen, questionRow]);

    useEffect(() => {
        if (!isOpen || typeof window === 'undefined') return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape' && !saveBusy) {
                onClose?.();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose, saveBusy]);

    if (!isOpen || !questionRow) return null;

    const cleanOptions = options.map((opt) => String(opt || '').trim());
    const trimmedReason = reason.trim();
    const reasonValid = trimmedReason.length >= 8;

    const buildRequestPayload = (action) => ({
        action,
        questionId,
        question: question.trim(),
        options: cleanOptions,
        correctIndex,
        explanation: explanation.trim(),
        difficulty,
        ...(category ? { category } : {}),
        reason: trimmedReason,
    });

    const handleOptionChange = (index, value) => {
        setOptions((prev) => prev.map((item, idx) => (idx === index ? value : item)));
    };

    const handleAddOption = () => {
        if (options.length >= 4) return;
        setOptions((prev) => [...prev, '']);
    };

    const handleRemoveOption = (index) => {
        if (options.length <= 2) return;
        setOptions((prev) => {
            const next = prev.filter((_, idx) => idx !== index);
            setCorrectIndex((curr) => {
                if (curr === index) return 0;
                if (curr > index) return curr - 1;
                return Math.min(curr, next.length - 1);
            });
            return next;
        });
    };

    const handleRunPreview = async () => {
        if (previewBusy || saveBusy) return;
        setPreviewBusy(true);
        setFeedback(null);
        try {
            const resp = await callAuthed('/api/admin/trivia-question-edit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildRequestPayload('preview')),
            });
            const payload = resp && typeof resp.json === 'function' ? await resp.json().catch(() => ({})) : {};
            if (!resp || resp.status === 401) {
                setFeedback({
                    kind: 'auth',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    href: `/auth/login?redirect=${encodedNext}`,
                    linkLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && payload?.requiresMfa === true) {
                const enroll = payload.requiresEnrollment === true;
                setFeedback({
                    kind: 'mfa',
                    text: enroll
                        ? 'MFA Enrollment Required Before Using Question Editor.'
                        : (payload.error || 'MFA Verification Required Before Using Question Editor.'),
                    href: enroll
                        ? `/auth/mfa?enroll=1&next=${encodedNext}`
                        : `/auth/mfa?stepup=1&next=${encodedNext}`,
                    linkLabel: enroll ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            const errors = Array.isArray(payload?.errors)
                ? payload.errors
                : (Array.isArray(payload?.validation?.errors) ? payload.validation.errors : []);
            const warnings = Array.isArray(payload?.warnings)
                ? payload.warnings
                : (Array.isArray(payload?.validation?.warnings) ? payload.validation.warnings : []);
            const truthReport = payload?.truthReport || payload?.truth_report || payload?.validation?.truthReport || null;
            setPreviewReport({
                valid: resp.ok && payload?.valid !== false && errors.length === 0,
                errors,
                warnings,
                truthReport,
                status: resp.status,
            });
            if (!resp.ok && resp.status !== 422) {
                setFeedback({
                    kind: 'error',
                    text: payload?.error || `Validator Preview Failed (HTTP ${resp.status}).`,
                });
            }
        } catch {
            setFeedback({
                kind: 'error',
                text: 'Could Not Reach Live Validator Preview Endpoint.',
            });
        } finally {
            setPreviewBusy(false);
        }
    };

    const handleSaveRevision = async () => {
        if (saveBusy || previewBusy) return;
        if (!question.trim()) {
            setFeedback({ kind: 'error', text: 'Question Prompt Is Required.' });
            return;
        }
        if (cleanOptions.length < 2 || cleanOptions.some((opt) => !opt)) {
            setFeedback({ kind: 'error', text: 'Fill In All Answer Options (2 To 4 Choices).' });
            return;
        }
        if (!reasonValid) {
            setFeedback({ kind: 'error', text: 'Enter An Operator Revision Reason Of At Least 8 Characters.' });
            return;
        }
        setSaveBusy(true);
        setFeedback(null);
        try {
            const resp = await callAuthed('/api/admin/trivia-question-edit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildRequestPayload('save')),
            });
            const payload = resp && typeof resp.json === 'function' ? await resp.json().catch(() => ({})) : {};
            if (!resp || resp.status === 401) {
                setFeedback({
                    kind: 'auth',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    href: `/auth/login?redirect=${encodedNext}`,
                    linkLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && payload?.requiresMfa === true) {
                const enroll = payload.requiresEnrollment === true;
                setFeedback({
                    kind: 'mfa',
                    text: enroll
                        ? 'MFA Enrollment Required Before Saving Immutable Revisions.'
                        : (payload.error || 'MFA Step-Up Verification Required Before Saving Immutable Revisions.'),
                    href: enroll
                        ? `/auth/mfa?enroll=1&next=${encodedNext}`
                        : `/auth/mfa?stepup=1&next=${encodedNext}`,
                    linkLabel: enroll ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            if (resp.status === 422) {
                const errors = Array.isArray(payload?.errors)
                    ? payload.errors
                    : (Array.isArray(payload?.validation?.errors) ? payload.validation.errors : [payload?.error || 'Validation Failed']);
                const warnings = Array.isArray(payload?.warnings)
                    ? payload.warnings
                    : (Array.isArray(payload?.validation?.warnings) ? payload.validation.warnings : []);
                const truthReport = payload?.truthReport || payload?.truth_report || payload?.validation?.truthReport || null;
                setPreviewReport({
                    valid: false,
                    errors,
                    warnings,
                    truthReport,
                    status: 422,
                });
                setFeedback({
                    kind: 'error',
                    text: 'Revision Blocked By Validator (HTTP 422). Fix Errors Below Before Saving.',
                });
                return;
            }
            if (!resp.ok || payload?.success === false) {
                setFeedback({
                    kind: 'error',
                    text: payload?.error || `Save Immutable Revision Failed (HTTP ${resp.status}).`,
                });
                return;
            }
            const receiptId = payload?.receiptId || payload?.revisionId || payload?.revision_id || '';
            setFeedback({
                kind: 'success',
                text: receiptId
                    ? `Immutable Revision Saved. Receipt ${String(receiptId)}.`
                    : 'Immutable Revision Saved Successfully.',
            });
            try {
                onSaved?.(payload);
            } catch {
                // Non-blocking parent callback
            }
        } catch {
            setFeedback({
                kind: 'error',
                text: 'Could Not Reach Question Edit Endpoint.',
            });
        } finally {
            setSaveBusy(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-question-editor-title"
            data-admin-question-editor="true"
            data-question-id={questionId}
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1300,
                background: 'rgba(2, 8, 16, 0.88)',
                padding: '16px',
                overflowY: 'auto',
                overflowX: 'clip',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'flex-start',
            }}
        >
            <div
                className="sd-panel"
                style={{
                    width: '100%',
                    maxWidth: '780px',
                    margin: '20px auto',
                    padding: '20px',
                    borderRadius: '12px',
                    background: '#0a1829',
                    border: '1px solid #86daff',
                    color: '#f2f7ff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>
                            Immutable Revision Editor
                        </span>
                        <h2 id="admin-question-editor-title" style={{ margin: '4px 0 0', fontSize: '1.18rem', color: '#f2f7ff' }}>
                            Edit Trivia Question And Validator Preview
                        </h2>
                        <div style={{ fontSize: '12px', color: '#bdd0e2', marginTop: '4px' }}>
                            {`Question ID: ${questionId || 'Unknown'}${category ? ` | Category: ${category}` : ''}`}
                        </div>
                    </div>
                    <button
                        type="button"
                        className="sd-button"
                        disabled={saveBusy}
                        onClick={() => onClose?.()}
                        style={{
                            minHeight: '44px',
                            padding: '8px 14px',
                            borderRadius: '8px',
                            border: '1px solid #445e77',
                            background: '#040d18',
                            color: '#f2f7ff',
                            fontWeight: 700,
                            cursor: 'pointer',
                        }}
                    >
                        Close
                    </button>
                </div>

                {feedback ? (
                    <div
                        role={feedback.kind === 'success' ? 'status' : 'alert'}
                        aria-live="polite"
                        data-mfa-stepup-required={feedback.kind === 'mfa' ? 'true' : undefined}
                        style={{
                            padding: '12px 14px',
                            borderRadius: '8px',
                            border: `1px solid ${feedback.kind === 'success' ? '#4ade80' : (feedback.kind === 'mfa' ? '#86daff' : '#ff5b6e')}`,
                            background: feedback.kind === 'success'
                                ? 'rgba(74, 222, 128, 0.14)'
                                : (feedback.kind === 'mfa' ? 'rgba(12, 85, 192, 0.24)' : 'rgba(239, 68, 68, 0.14)'),
                            color: feedback.kind === 'success' ? '#bbf7d0' : (feedback.kind === 'mfa' ? '#f2f7ff' : '#fecaca'),
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            fontSize: '13px',
                            fontWeight: 600,
                        }}
                    >
                        <span>{feedback.text}</span>
                        {feedback.href ? (
                            <a
                                href={feedback.href}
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
                                {feedback.linkLabel || 'Continue'}
                            </a>
                        ) : null}
                    </div>
                ) : null}

                <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                    Question Text
                    <textarea
                        rows={3}
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        data-editor-field="question"
                        placeholder="Enter Verified Poker Trivia Question Prompt"
                        style={{
                            width: '100%',
                            boxSizing: 'border-box',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid #445e77',
                            background: '#040d18',
                            color: '#f2f7ff',
                            fontSize: '14px',
                            resize: 'vertical',
                        }}
                    />
                </label>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                            {`Answer Options (${options.length} Of 4)`}
                        </span>
                        {options.length < 4 ? (
                            <button
                                type="button"
                                className="sd-button"
                                onClick={handleAddOption}
                                style={{
                                    minHeight: '36px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid #86daff',
                                    background: '#040d18',
                                    color: '#86daff',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Add Option
                            </button>
                        ) : null}
                    </div>
                    {options.map((optVal, idx) => (
                        <div key={`opt-${idx}`} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <span
                                style={{
                                    width: '32px',
                                    minHeight: '44px',
                                    borderRadius: '8px',
                                    background: idx === correctIndex ? '#166534' : '#040d18',
                                    border: `1px solid ${idx === correctIndex ? '#4ade80' : '#445e77'}`,
                                    color: idx === correctIndex ? '#bbf7d0' : '#86daff',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 800,
                                    fontSize: '13px',
                                    flexShrink: 0,
                                }}
                            >
                                {String.fromCharCode(65 + idx)}
                            </span>
                            <input
                                type="text"
                                aria-label={`Option ${String.fromCharCode(65 + idx)}`}
                                data-editor-option={idx}
                                value={optVal}
                                onChange={(e) => handleOptionChange(idx, e.target.value)}
                                placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                                style={{
                                    flex: '1 1 auto',
                                    minHeight: '44px',
                                    padding: '8px 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #445e77',
                                    background: '#040d18',
                                    color: '#f2f7ff',
                                    fontSize: '13.5px',
                                }}
                            />
                            {options.length > 2 ? (
                                <button
                                    type="button"
                                    onClick={() => handleRemoveOption(idx)}
                                    aria-label={`Remove Option ${String.fromCharCode(65 + idx)}`}
                                    style={{
                                        minHeight: '44px',
                                        padding: '8px 10px',
                                        borderRadius: '8px',
                                        border: '1px solid #445e77',
                                        background: '#040d18',
                                        color: '#ff5b6e',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Remove
                                </button>
                            ) : null}
                        </div>
                    ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                        Correct Option
                        <select
                            aria-label="Correct Option"
                            data-editor-field="correctIndex"
                            value={correctIndex}
                            onChange={(e) => setCorrectIndex(Number(e.target.value) || 0)}
                            style={{
                                minHeight: '44px',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                border: '1px solid #445e77',
                                background: '#040d18',
                                color: '#f2f7ff',
                                fontSize: '13.5px',
                            }}
                        >
                            {options.map((optVal, idx) => (
                                <option key={`correct-${idx}`} value={idx}>
                                    {`Option ${String.fromCharCode(65 + idx)}${optVal.trim() ? `: ${optVal.trim().slice(0, 40)}` : ''}`}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                        Difficulty Tier
                        <select
                            aria-label="Difficulty Tier"
                            data-editor-field="difficulty"
                            value={difficulty}
                            onChange={(e) => setDifficulty(e.target.value)}
                            style={{
                                minHeight: '44px',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                border: '1px solid #445e77',
                                background: '#040d18',
                                color: '#f2f7ff',
                                fontSize: '13.5px',
                            }}
                        >
                            {DIFFICULTIES.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                    Explanation
                    <textarea
                        rows={3}
                        value={explanation}
                        onChange={(e) => setExplanation(e.target.value)}
                        data-editor-field="explanation"
                        placeholder="Explain Why The Correct Play Or Rule Answer Is Accurate"
                        style={{
                            width: '100%',
                            boxSizing: 'border-box',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid #445e77',
                            background: '#040d18',
                            color: '#f2f7ff',
                            fontSize: '13.5px',
                            resize: 'vertical',
                        }}
                    />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#bdd0e2' }}>
                    {`Operator Revision Reason (Min 8 Characters - ${trimmedReason.length}/8)`}
                    <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        data-editor-field="reason"
                        placeholder="Describe The Audit Reason For This Revision (At Least 8 Characters)"
                        style={{
                            width: '100%',
                            boxSizing: 'border-box',
                            minHeight: '44px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${reason.length > 0 && !reasonValid ? '#ff5b6e' : '#445e77'}`,
                            background: '#040d18',
                            color: '#f2f7ff',
                            fontSize: '13.5px',
                        }}
                    />
                </label>

                {previewReport ? (
                    <section
                        data-validator-preview-report="true"
                        aria-label="Live Validator Preview Results"
                        style={{
                            padding: '14px',
                            borderRadius: '8px',
                            background: '#040d18',
                            border: `1px solid ${previewReport.errors.length > 0 ? '#ff5b6e' : '#4ade80'}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <strong style={{ fontSize: '13px', color: previewReport.errors.length > 0 ? '#ff5b6e' : '#4ade80' }}>
                                {previewReport.errors.length > 0
                                    ? `Validator Found ${previewReport.errors.length} Error(s)`
                                    : 'Validator Preview Passed With Zero Errors'}
                            </strong>
                            <span style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                {`${previewReport.warnings.length} Warning(s)`}
                            </span>
                        </div>

                        {previewReport.errors.length > 0 ? (
                            <div>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#ff5b6e', marginBottom: '4px' }}>Errors</div>
                                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: '#fecaca', lineHeight: 1.5 }}>
                                    {previewReport.errors.map((err, idx) => (
                                        <li key={`err-${idx}`}>{typeof err === 'string' ? err : JSON.stringify(err)}</li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}

                        {previewReport.warnings.length > 0 ? (
                            <div>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff', marginBottom: '4px' }}>Warnings</div>
                                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: '#bdd0e2', lineHeight: 1.5 }}>
                                    {previewReport.warnings.map((warn, idx) => (
                                        <li key={`warn-${idx}`}>{typeof warn === 'string' ? warn : JSON.stringify(warn)}</li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}

                        {previewReport.truthReport ? (
                            <div data-validator-truth-report="true">
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#4ade80', marginBottom: '4px' }}>
                                    Truth Report
                                </div>
                                {typeof previewReport.truthReport === 'string' ? (
                                    <p style={{ margin: 0, fontSize: '12.5px', color: '#f2f7ff' }}>{previewReport.truthReport}</p>
                                ) : (
                                    <pre
                                        style={{
                                            margin: 0,
                                            padding: '10px',
                                            borderRadius: '6px',
                                            background: '#0a1829',
                                            border: '1px solid #445e77',
                                            color: '#cfe4f5',
                                            fontSize: '12px',
                                            overflowX: 'auto',
                                            whiteSpace: 'pre-wrap',
                                        }}
                                    >
                                        {JSON.stringify(previewReport.truthReport, null, 2)}
                                    </pre>
                                )}
                            </div>
                        ) : null}
                    </section>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '10px', paddingTop: '6px' }}>
                    <button
                        type="button"
                        className="sd-button"
                        data-run-validator-preview="true"
                        disabled={previewBusy || saveBusy}
                        onClick={() => void handleRunPreview()}
                        style={{
                            minHeight: '44px',
                            padding: '8px 16px',
                            borderRadius: '8px',
                            border: '1px solid #86daff',
                            background: '#040d18',
                            color: '#86daff',
                            fontWeight: 700,
                            fontSize: '13px',
                            cursor: 'pointer',
                        }}
                    >
                        {previewBusy ? 'Running Validator...' : 'Run Live Validator Preview'}
                    </button>
                    <button
                        type="button"
                        className="sd-button sd-primary"
                        data-save-immutable-revision="true"
                        disabled={saveBusy || previewBusy || !reasonValid}
                        onClick={() => void handleSaveRevision()}
                        style={{
                            minHeight: '44px',
                            padding: '8px 18px',
                            borderRadius: '8px',
                            border: '1px solid #4ade80',
                            background: reasonValid ? '#166534' : 'rgba(22, 101, 52, 0.4)',
                            color: '#f2f7ff',
                            fontWeight: 700,
                            fontSize: '13px',
                            cursor: reasonValid ? 'pointer' : 'not-allowed',
                        }}
                    >
                        {saveBusy ? 'Saving Revision...' : 'Save Immutable Revision'}
                    </button>
                </div>
            </div>
        </div>
    );
}
