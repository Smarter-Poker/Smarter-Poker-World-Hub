/** Report the exact served question. Eligibility decisions belong to the intake RPC. */
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import { getAccessToken } from '../../lib/authUtils';
import { toTitleCase } from '../../lib/trivia/titleCase';

const REASONS = [
    { id: 'wrong_answer', label: 'Wrong Answer' },
    { id: 'unclear',      label: 'Confusing Or Unclear' },
    { id: 'duplicate',    label: 'Seen This Before' },
    { id: 'broken',       label: 'Broken Or Typo' },
    { id: 'offensive',    label: 'Offensive Content' },
    { id: 'other',        label: 'Other' },
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReportQuestionButton({ questionId, sessionId, accountId, userToken, onDone }) {
    const [open, setOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState(null);
    const [note, setNote] = useState('');
    const requestRef = useRef(null);
    const receiptRef = useRef(null);
    const requestScope = `${accountId || ''}\u0000${sessionId || ''}\u0000${questionId || ''}`;
    const activeScopeRef = useRef(requestScope);
    // Fence the render-to-effect window as well as aborting in the effect.
    activeScopeRef.current = requestScope;

    useEffect(() => {
        requestRef.current?.abort();
        requestRef.current = null;
        setOpen(false);
        setSubmitting(false);
        setDone(false);
        setNote('');
        setError(null);
        return () => requestRef.current?.abort();
    }, [accountId, questionId, sessionId]);

    useEffect(() => {
        if (done) receiptRef.current?.focus();
    }, [done]);

    if (!questionId) return null;

    function dismiss() {
        if (requestRef.current) return;
        setNote('');
        setError(null);
        setOpen(false);
    }

    async function submit(reason) {
        if (requestRef.current || submitting || done) return;
        const controller = new AbortController();
        requestRef.current = controller;
        const submittedScope = requestScope;
        setSubmitting(true);
        setError(null);
        try {
            const freshToken = getAccessToken() || userToken;
            const res = await fetch('/api/trivia/report-question', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(freshToken ? { 'Authorization': `Bearer ${freshToken}` } : {}),
                },
                body: JSON.stringify({
                    question_id: questionId,
                    reason,
                    ...(note.trim() ? { note: note.trim() } : {}),
                    ...(typeof sessionId === 'string' && UUID_RE.test(sessionId)
                        ? { session_id: sessionId }
                        : {}),
                }),
                signal: controller.signal,
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
            if (requestRef.current !== controller
                || controller.signal.aborted
                || activeScopeRef.current !== submittedScope) return;
            if (json?.ok !== true || (json.deduped !== true && !UUID_RE.test(json.report_id))) {
                throw new Error('Report Not Confirmed. Try Again.');
            }
            setDone(json.deduped ? 'existing' : 'new');
            setNote('');
            setOpen(false);
            if (typeof onDone === 'function') onDone(json);
        } catch (e) {
            if (controller.signal.aborted
                || requestRef.current !== controller
                || activeScopeRef.current !== submittedScope) return;
            // Server errors arrive as raw strings ('Authentication required',
            // 'rate_limited'); print them in Title Case on the glass.
            setError(toTitleCase(String(e?.message || 'Could Not Submit Report').replace(/_/g, ' ')));
        } finally {
            if (requestRef.current === controller && activeScopeRef.current === submittedScope) {
                requestRef.current = null;
                setSubmitting(false);
            }
        }
    }

    if (done) {
        return (
            <div ref={receiptRef} tabIndex={-1} className="trivia-question-report-status" role="status">
                {done === 'existing' ? 'Already Reported. Thank You.' : 'Report Submitted. Thank You.'}
            </div>
        );
    }

    // The trigger stays mounted while the dialog is open so the dialog can
    // hand focus back to it on close.
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="trivia-question-report-trigger tc-word"
                aria-haspopup="dialog"
                aria-expanded={open}
            >
                Report Question
            </button>
            {open && createPortal(<TriviaConsoleDialog
                open={open}
                onClose={dismiss}
                eyebrow="Question Quality"
                title="Report Question"
                subtitle="Choose A Reason To Send Your Report"
                pill={submitting ? 'Sending' : 'Review'}
                secondaryAction={{ label: 'Cancel', onClick: dismiss, disabled: submitting }}
            >
                <label className="trivia-question-report-note">
                    <span>Review Notes (Optional) <span>{note.length}/500</span></span>
                    <textarea
                        value={note}
                        onChange={event => setNote(event.target.value)}
                        maxLength={500}
                        rows={2}
                        disabled={submitting}
                        placeholder="What should we check?"
                    />
                </label>
                <div className="trivia-question-report-reasons">
                    {REASONS.map(reason => (
                        <button
                            key={reason.id}
                            type="button"
                            onClick={() => submit(reason.id)}
                            disabled={submitting}
                            className="trivia-question-report-reason tc-word"
                        >
                            {reason.label}
                        </button>
                    ))}
                </div>
                {error ? <p className="trivia-question-report-error" role="alert">{error}</p> : null}
            </TriviaConsoleDialog>, document.body)}
        </>
    );
}
