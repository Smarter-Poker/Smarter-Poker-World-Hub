import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminQuestionEditorModal from './AdminQuestionEditorModal';

function formatToken(raw, fallback = 'General') {
    const clean = String(raw || '').trim();
    if (!clean) return fallback;
    return clean
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

function wrapCanvasLines(ctx, text, maxWidth, maxLines = 6) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
            if (lines.length >= maxLines - 1) break;
        }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function renderVerticalSpotCardDataUrl(questionRow, { revealAnswer = false } = {}) {
    if (typeof document === 'undefined' || !questionRow) return null;
    const width = 1080;
    const height = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Deep Navy SmarterDesign background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#040d18');
    bgGrad.addColorStop(0.55, '#0a1829');
    bgGrad.addColorStop(1, '#040d18');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Outer metallic frame
    drawRoundedRect(ctx, 48, 56, width - 96, height - 112, 32);
    ctx.fillStyle = 'rgba(10, 24, 41, 0.92)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#445e77';
    ctx.stroke();

    // Header badge
    ctx.fillStyle = '#86daff';
    ctx.font = '800 34px system-ui, -apple-system, sans-serif';
    ctx.fillText('Smarter.Poker Trivia Spot', 96, 152);

    const catLabel = formatToken(questionRow.category, 'Poker Strategy');
    const diffLabel = formatToken(questionRow.empiricalDifficulty || questionRow.labeledDifficulty, 'Medium');
    const accLabel = questionRow.accuracyPct !== null && questionRow.accuracyPct !== undefined
        ? `${questionRow.accuracyPct}% Field Solve Rate`
        : 'Live Poker Spot';

    // Category + Difficulty pill
    drawRoundedRect(ctx, 96, 192, 888, 72, 18);
    ctx.fillStyle = '#040d18';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#86daff';
    ctx.stroke();
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${catLabel}  |  ${diffLabel}  |  ${accLabel}`, 128, 238);

    // Mode tag
    ctx.fillStyle = revealAnswer ? '#4ade80' : '#86daff';
    ctx.font = '800 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(revealAnswer ? 'Answer Reveal Slide' : 'Can You Find The Best Play?', 96, 336);

    // Question text
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 44px system-ui, -apple-system, sans-serif';
    const qLines = wrapCanvasLines(ctx, questionRow.question || 'Poker Strategy Spot', width - 192, 6);
    let cursorY = 412;
    for (const line of qLines) {
        ctx.fillText(line, 96, cursorY);
        cursorY += 58;
    }

    // Options A-D
    const options = Array.isArray(questionRow.options) && questionRow.options.length > 0
        ? questionRow.options.slice(0, 4)
        : ['Option A', 'Option B', 'Option C', 'Option D'];
    const optionPcts = Array.isArray(questionRow.optionPcts) ? questionRow.optionPcts : [];
    const correctIndex = Number.isInteger(questionRow.correctIndex) ? questionRow.correctIndex : -1;

    cursorY = Math.max(cursorY + 42, 760);
    options.forEach((optText, idx) => {
        const isCorrect = revealAnswer && idx === correctIndex;
        const boxHeight = 148;
        drawRoundedRect(ctx, 96, cursorY, width - 192, boxHeight, 22);
        ctx.fillStyle = isCorrect ? 'rgba(74, 222, 128, 0.18)' : '#040d18';
        ctx.fill();
        ctx.lineWidth = isCorrect ? 4 : 2;
        ctx.strokeStyle = isCorrect ? '#4ade80' : '#445e77';
        ctx.stroke();

        // Option letter circle
        drawRoundedRect(ctx, 124, cursorY + 40, 68, 68, 16);
        ctx.fillStyle = isCorrect ? '#4ade80' : '#0c55c0';
        ctx.fill();
        ctx.fillStyle = isCorrect ? '#040d18' : '#f2f7ff';
        ctx.font = '800 34px system-ui, -apple-system, sans-serif';
        ctx.fillText(String.fromCharCode(65 + idx), 146, cursorY + 86);

        ctx.fillStyle = '#f2f7ff';
        ctx.font = '600 32px system-ui, -apple-system, sans-serif';
        const optLines = wrapCanvasLines(ctx, String(optText || ''), width - 410, 2);
        let optY = optLines.length > 1 ? cursorY + 62 : cursorY + 84;
        for (const ol of optLines) {
            ctx.fillText(ol, 218, optY);
            optY += 40;
        }

        if (revealAnswer && optionPcts[idx] !== undefined) {
            ctx.fillStyle = isCorrect ? '#4ade80' : '#86daff';
            ctx.font = '800 28px system-ui, -apple-system, sans-serif';
            ctx.fillText(`${optionPcts[idx]}%`, width - 210, cursorY + 84);
        }

        cursorY += boxHeight + 24;
    });

    if (revealAnswer && questionRow.explanation) {
        drawRoundedRect(ctx, 96, cursorY + 12, width - 192, 230, 20);
        ctx.fillStyle = 'rgba(12, 85, 192, 0.2)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#86daff';
        ctx.stroke();
        ctx.fillStyle = '#86daff';
        ctx.font = '800 26px system-ui, -apple-system, sans-serif';
        ctx.fillText('Key Takeaway', 128, cursorY + 56);
        ctx.fillStyle = '#f2f7ff';
        ctx.font = '500 28px system-ui, -apple-system, sans-serif';
        const expLines = wrapCanvasLines(ctx, questionRow.explanation, width - 256, 4);
        let expY = cursorY + 100;
        for (const el of expLines) {
            ctx.fillText(el, 128, expY);
            expY += 36;
        }
    }

    // Footer CTA
    ctx.fillStyle = '#bdd0e2';
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    ctx.fillText('Daily Poker Trivia & 1 PM / 8 PM CT Tournaments', 96, height - 156);
    ctx.fillStyle = '#86daff';
    ctx.font = '800 34px system-ui, -apple-system, sans-serif';
    ctx.fillText('smarter.poker/hub/trivia', 96, height - 104);

    return canvas.toDataURL('image/png');
}

function triggerPngDownload(dataUrl, filename) {
    if (!dataUrl || typeof document === 'undefined') return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

const SUB_VIEWS = [
    { id: 'digest', label: '1 PM Matinee Vs 8 PM Nightly Digest' },
    { id: 'telemetry', label: 'Empirical Question Telemetry' },
    { id: 'fairplay', label: 'Fair-Play Trust Score Drill-Down' },
];

const TELEMETRY_FILTERS = [
    { id: 'all', label: 'All Flagged' },
    { id: 'mismatch', label: 'Difficulty Mismatch' },
    { id: 'dead_distractor', label: 'Dead Distractors (<2%)' },
    { id: 'report_spike', label: '24h Report Spike' },
];

/**
 * Lazy-loaded Telemetry, Daily Slot Digest, Fair-Play Drill-Down, and 9:16 Spot Card
 * Exporter panel for /admin/trivia-pool.
 */
export default function AdminTelemetryAndDigestPanel({ fetchWithAuth, onMutated = null }) {
    const [subView, setSubView] = useState('digest');
    const [days, setDays] = useState(7);
    const [telemetryFilter, setTelemetryFilter] = useState('all');
    const [includeAnswerSlide, setIncludeAnswerSlide] = useState(true);
    const [selectedQuestionId, setSelectedQuestionId] = useState('');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [errorAuthHref, setErrorAuthHref] = useState('');
    const [exportStatus, setExportStatus] = useState('');
    const [obsCopyStatus, setObsCopyStatus] = useState('');
    const [rowActionState, setRowActionState] = useState({});
    const [busyRowIds, setBusyRowIds] = useState({});
    const [actionFeedback, setActionFeedback] = useState(null);
    const [editingRow, setEditingRow] = useState(null);
    const [batchDryRun, setBatchDryRun] = useState(null);
    const [batchBusy, setBatchBusy] = useState(false);
    const requestIdRef = useRef(0);
    const obsCopyTimerRef = useRef(null);

    useEffect(() => () => {
        if (obsCopyTimerRef.current) {
            window.clearTimeout(obsCopyTimerRef.current);
            obsCopyTimerRef.current = null;
        }
    }, []);

    const loadData = useCallback(async (targetDays = days) => {
        const requestId = requestIdRef.current + 1;
        requestIdRef.current = requestId;
        setLoading(true);
        setError('');
        setErrorAuthHref('');
        setRowActionState({});
        try {
            const resp = await fetchWithAuth(`/api/admin/trivia-telemetry?view=all&days=${targetDays}&limit=60`);
            const payload = await resp.json().catch(() => ({}));
            if (requestIdRef.current !== requestId) return;
            if (resp.status === 401) {
                setError('Operator Session Expired. Please Sign In Again.');
                setErrorAuthHref('/auth/login?redirect=%2Fadmin%2Ftrivia-pool');
                return;
            }
            if (!resp.ok || !payload?.success) {
                setError(payload?.error || 'Could Not Load Trivia Telemetry And Digest.');
                return;
            }
            setData(payload);
            if (Array.isArray(payload.telemetry) && payload.telemetry.length > 0) {
                setSelectedQuestionId((prev) => prev || payload.telemetry[0].questionId);
            }
        } catch {
            if (requestIdRef.current === requestId) {
                setError('Could Not Reach Trivia Telemetry Endpoint.');
            }
        } finally {
            if (requestIdRef.current === requestId) {
                setLoading(false);
            }
        }
    }, [days, fetchWithAuth]);

    useEffect(() => {
        void loadData(days);
    }, [days, loadData]);

    const handleCopyObsOverlayUrl = useCallback(async (aspect = '16:9') => {
        const origin = typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : 'https://smarter.poker';
        const overlayUrl = `${origin}/embed/trivia-live/latest?aspect=${aspect}&theme=transparent`;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(overlayUrl);
                setObsCopyStatus(`Copied ${aspect} OBS Overlay URL: ${overlayUrl}`);
            } else {
                setObsCopyStatus(`OBS ${aspect} Overlay URL: ${overlayUrl}`);
            }
        } catch {
            setObsCopyStatus(`OBS ${aspect} Overlay URL: ${overlayUrl}`);
        }
        if (obsCopyTimerRef.current) window.clearTimeout(obsCopyTimerRef.current);
        obsCopyTimerRef.current = window.setTimeout(() => {
            obsCopyTimerRef.current = null;
            setObsCopyStatus('');
        }, 4000);
    }, []);

    const handleTelemetryMutation = useCallback(async (row, action) => {
        if (!row?.questionId || busyRowIds[row.questionId]) return;
        const key = `${row.questionId}:${action}`;
        setBusyRowIds((prev) => ({ ...prev, [row.questionId]: true }));
        setRowActionState((prev) => ({ ...prev, [key]: 'busy' }));
        setActionFeedback(null);
        try {
            const payloadBody = action === 'apply_empirical_difficulty'
                ? {
                    action: 'apply_empirical_difficulty',
                    questionId: row.questionId,
                    empiricalDifficulty: String(row.empiricalDifficulty || 'medium').toLowerCase(),
                }
                : {
                    action: 'quarantine_question',
                    questionId: row.questionId,
                    reason: row.reportSpike
                        ? `Telemetry 24h Report Spike (${row.reports24h} reports)`
                        : 'Telemetry flagged question quarantine',
                };
            const resp = await fetchWithAuth('/api/admin/trivia-telemetry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payloadBody),
            });
            const result = await resp.json().catch(() => ({}));
            if (resp.status === 401) {
                setRowActionState((prev) => ({ ...prev, [key]: 'idle' }));
                setActionFeedback({
                    kind: 'error',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    actionHref: '/auth/login?redirect=%2Fadmin%2Ftrivia-pool',
                    actionLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && result?.requiresMfa === true) {
                setRowActionState((prev) => ({ ...prev, [key]: 'idle' }));
                const isEnrollment = result.requiresEnrollment === true;
                setActionFeedback({
                    kind: 'error',
                    text: isEnrollment
                        ? 'MFA Enrollment Required Before Executing Telemetry Writes.'
                        : (result.error || 'MFA Verification Required Before Executing Telemetry Writes.'),
                    actionHref: isEnrollment
                        ? '/auth/mfa?enroll=1&next=%2Fadmin%2Ftrivia-pool'
                        : '/auth/mfa?stepup=1&next=%2Fadmin%2Ftrivia-pool',
                    actionLabel: isEnrollment ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            if (!resp.ok || !result?.success) {
                setRowActionState((prev) => ({ ...prev, [key]: 'error' }));
                setActionFeedback({
                    kind: 'error',
                    text: `Telemetry Action Failed: ${result?.error || `HTTP ${resp.status}`}`,
                });
                return;
            }
            setRowActionState((prev) => ({ ...prev, [key]: 'done' }));
            setData((prev) => {
                if (!prev || !Array.isArray(prev.telemetry)) return prev;
                if (action === 'apply_empirical_difficulty') {
                    return {
                        ...prev,
                        telemetry: prev.telemetry.map((item) => (
                            item.questionId === row.questionId
                                ? {
                                    ...item,
                                    labeledDifficulty: result.difficulty || item.empiricalDifficulty,
                                    difficultyMismatched: false,
                                }
                                : item
                        )),
                    };
                }
                return {
                    ...prev,
                    telemetry: prev.telemetry.filter((item) => item.questionId !== row.questionId),
                };
            });
            setActionFeedback({
                kind: 'success',
                text: action === 'apply_empirical_difficulty'
                    ? `Updated Question ${String(row.questionId).slice(0, 8)} Difficulty To ${formatToken(result.difficulty || row.empiricalDifficulty)}.`
                    : `Quarantined Question ${String(row.questionId).slice(0, 8)} From Eligible Pool.`,
            });
            try {
                onMutated?.();
            } catch {
                // Non-blocking parent refresh callback
            }
        } catch {
            setRowActionState((prev) => ({ ...prev, [key]: 'error' }));
            setActionFeedback({ kind: 'error', text: 'Could Not Reach Trivia Telemetry Endpoint For Write Action.' });
        } finally {
            setBusyRowIds((prev) => {
                const next = { ...prev };
                delete next[row.questionId];
                return next;
            });
        }
    }, [busyRowIds, fetchWithAuth, onMutated]);

    const handleBatchApplyHumanMismatches = useCallback(async (dryRun = true) => {
        if (batchBusy) return;
        setBatchBusy(true);
        setActionFeedback(null);
        try {
            const resp = await fetchWithAuth('/api/admin/trivia-slo-and-integrity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'batch_apply_human_difficulty',
                    dryRun,
                    minHumanAnswers: 30,
                }),
            });
            const result = resp && typeof resp.json === 'function' ? await resp.json().catch(() => ({})) : {};
            if (!resp || resp.status === 401) {
                setActionFeedback({
                    kind: 'error',
                    text: 'Operator Session Expired. Please Sign In Again.',
                    actionHref: '/auth/login?redirect=%2Fadmin%2Ftrivia-pool',
                    actionLabel: 'Sign In Again',
                });
                return;
            }
            if (resp.status === 403 && result?.requiresMfa === true) {
                const isEnrollment = result.requiresEnrollment === true;
                setActionFeedback({
                    kind: 'error',
                    text: isEnrollment
                        ? 'MFA Enrollment Required Before Executing Batch Difficulty Writes.'
                        : (result.error || 'MFA Verification Required Before Executing Batch Difficulty Writes.'),
                    actionHref: isEnrollment
                        ? '/auth/mfa?enroll=1&next=%2Fadmin%2Ftrivia-pool'
                        : '/auth/mfa?stepup=1&next=%2Fadmin%2Ftrivia-pool',
                    actionLabel: isEnrollment ? 'Enroll MFA Now' : 'Verify MFA Step-Up',
                });
                return;
            }
            if (!resp.ok || result?.success === false) {
                setActionFeedback({
                    kind: 'error',
                    text: `Batch Human Mismatch Action Failed: ${result?.error || `HTTP ${resp.status}`}`,
                });
                return;
            }
            const candidateCount = Number(
                (dryRun ? result?.totalMatched : (result?.totalUpdated ?? result?.totalMatched))
                ?? result?.candidateCount
                ?? result?.matchedCount
                ?? result?.updatedCount
                ?? result?.affectedCount
                ?? (Array.isArray(result?.candidates) ? result.candidates.length : 0),
            ) || 0;
            if (dryRun) {
                setBatchDryRun({
                    count: candidateCount,
                    groups: result?.groups || null,
                    candidates: Array.isArray(result?.candidates) ? result.candidates : [],
                });
                setActionFeedback({
                    kind: 'success',
                    text: candidateCount > 0
                        ? `Dry-Run Preview Found ${candidateCount} Question(s) With >=30 Human Answers Ready To Re-Tier. Confirm Below To Apply.`
                        : 'Dry-Run Preview Found Zero Questions With >=30 Human Answers Needing Re-Tier.',
                });
                return;
            }
            setBatchDryRun(null);
            const receiptIds = Array.isArray(result?.receipts)
                ? result.receipts.map((r) => r?.receiptId).filter(Boolean).join(', ')
                : String(result?.receiptId || result?.receipt_id || '');
            setActionFeedback({
                kind: 'success',
                text: `Applied Empirical Human Difficulty To ${candidateCount} Question(s).${receiptIds ? ` Receipt(s) ${receiptIds}.` : ''}`,
            });
            void loadData(days);
            try {
                onMutated?.();
            } catch {
                // Non-blocking parent refresh callback
            }
        } catch {
            setActionFeedback({
                kind: 'error',
                text: 'Could Not Reach Batch Human Difficulty Endpoint.',
            });
        } finally {
            setBatchBusy(false);
        }
    }, [batchBusy, days, fetchWithAuth, loadData, onMutated]);

    const digestRows = useMemo(() => (Array.isArray(data?.digest) ? data.digest : []), [data]);
    const telemetryRows = useMemo(() => (Array.isArray(data?.telemetry) ? data.telemetry : []), [data]);
    const fairplayRows = useMemo(() => (Array.isArray(data?.fairplay) ? data.fairplay : []), [data]);

    const slotSummary = useMemo(() => {
        const build = (key) => {
            const rows = digestRows.filter((r) => r.slotKey === key);
            const settled = rows.filter((r) => r.lifecycleState === 'settled');
            const totalHumans = rows.reduce((sum, r) => sum + (Number(r.humanEntrants) || 0), 0);
            const totalTickets = rows.reduce((sum, r) => sum + (Number(r.seatTicketRedemptions) || 0), 0);
            const totalPool = rows.reduce((sum, r) => sum + (Number(r.prizePool) || 0), 0);
            return {
                events: rows.length,
                settled: settled.length,
                avgHumans: rows.length > 0 ? Math.round(totalHumans / rows.length) : 0,
                totalTickets,
                totalPool,
            };
        };
        return { matinee: build('matinee'), nightly: build('nightly') };
    }, [digestRows]);

    const filteredTelemetry = useMemo(() => {
        if (telemetryFilter === 'mismatch') return telemetryRows.filter((r) => r.difficultyMismatched);
        if (telemetryFilter === 'dead_distractor') return telemetryRows.filter((r) => r.deadDistractorCount > 0);
        if (telemetryFilter === 'report_spike') return telemetryRows.filter((r) => r.reportSpike);
        return telemetryRows;
    }, [telemetryFilter, telemetryRows]);

    const selectedQuestion = useMemo(
        () => telemetryRows.find((r) => r.questionId === selectedQuestionId) || telemetryRows[0] || null,
        [selectedQuestionId, telemetryRows],
    );

    const handleExportSpotCard = (row) => {
        const target = row || selectedQuestion;
        if (!target) {
            setExportStatus('Select A Telemetry Question Before Exporting A 9:16 Spot Card.');
            return;
        }
        const slug = String(target.questionId || 'spot').slice(0, 8);
        const promptUrl = renderVerticalSpotCardDataUrl(target, { revealAnswer: false });
        if (!promptUrl) {
            setExportStatus('Canvas Export Is Unavailable In This Browser Environment.');
            return;
        }
        triggerPngDownload(promptUrl, `smarter-poker-spot-${slug}-9x16.png`);
        if (includeAnswerSlide) {
            const revealUrl = renderVerticalSpotCardDataUrl(target, { revealAnswer: true });
            if (revealUrl) {
                triggerPngDownload(revealUrl, `smarter-poker-spot-${slug}-answer-9x16.png`);
            }
        }
        setExportStatus(
            includeAnswerSlide
                ? `Exported Spoiler-Free + Answer Reveal 9:16 PNG Cards For Spot ${slug}.`
                : `Exported Spoiler-Free 9:16 PNG Card For Spot ${slug}.`,
        );
    };

    return (
        <section
            data-admin-telemetry-panel="true"
            aria-label="Trivia Telemetry And Daily Slot Digest"
            style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: '1.12rem', color: '#f2f7ff' }}>
                        Telemetry, Daily Slot Health Digest, And Fair-Play Drill-Down
                    </h2>
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#bdd0e2' }}>
                        Side-By-Side 1 PM Matinee Vs 8 PM Nightly Performance, Empirical Question Calibration, Trust Score Inspection, And 9:16 Social Spot Card Exports.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                        aria-label="Digest Lookback Days"
                        value={days}
                        onChange={(e) => setDays(Number(e.target.value) || 7)}
                        style={{
                            minHeight: '44px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            background: '#040d18',
                            color: '#f2f7ff',
                            border: '1px solid #445e77',
                            fontSize: '13px',
                        }}
                    >
                        <option value={7}>Last 7 Days</option>
                        <option value={14}>Last 14 Days</option>
                        <option value={30}>Last 30 Days</option>
                    </select>
                    <button
                        type="button"
                        className="sd-button"
                        data-copy-obs-overlay-16-9="true"
                        onClick={() => void handleCopyObsOverlayUrl('16:9')}
                        style={{ minHeight: '44px', padding: '8px 12px', border: '1px solid #86daff', color: '#86daff' }}
                    >
                        Copy OBS Overlay URL (16:9)
                    </button>
                    <button
                        type="button"
                        className="sd-button"
                        data-copy-obs-overlay-9-16="true"
                        onClick={() => void handleCopyObsOverlayUrl('9:16')}
                        style={{ minHeight: '44px', padding: '8px 12px', border: '1px solid #445e77', color: '#bdd0e2' }}
                    >
                        Copy OBS 9:16
                    </button>
                    <button
                        type="button"
                        className="sd-button"
                        onClick={() => void loadData(days)}
                        disabled={loading}
                        style={{ minHeight: '44px', padding: '8px 14px' }}
                    >
                        {loading ? 'Refreshing...' : 'Refresh Telemetry'}
                    </button>
                </div>
            </div>

            {obsCopyStatus ? (
                <p role="status" aria-live="polite" style={{ margin: 0, color: '#4ade80', fontSize: '0.84rem', wordBreak: 'break-all' }}>
                    {obsCopyStatus}
                </p>
            ) : null}

            {actionFeedback ? (
                <div
                    role={actionFeedback.kind === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                    className="sd-panel"
                    style={{
                        padding: '10px 14px',
                        borderColor: actionFeedback.kind === 'error' ? '#ff5b6e' : '#4ade80',
                        color: actionFeedback.kind === 'error' ? '#ff5b6e' : '#4ade80',
                        fontSize: '0.86rem',
                        fontWeight: 600,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                    }}
                >
                    <span>{actionFeedback.text}</span>
                    {actionFeedback.actionHref ? (
                        <a
                            href={actionFeedback.actionHref}
                            className="sd-button sd-primary"
                            style={{
                                minHeight: '44px',
                                padding: '6px 14px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                textDecoration: 'none',
                                fontSize: '12.5px',
                                fontWeight: 700,
                            }}
                        >
                            {actionFeedback.actionLabel || 'Continue'}
                        </a>
                    ) : null}
                </div>
            ) : null}

            <div role="tablist" aria-label="Telemetry Sub-Views" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {SUB_VIEWS.map((tab) => {
                    const active = subView === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            data-telemetry-subview={tab.id}
                            onClick={() => setSubView(tab.id)}
                            style={{
                                minHeight: '44px',
                                padding: '8px 14px',
                                borderRadius: '8px',
                                fontSize: '13px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                border: active ? '1px solid #86daff' : '1px solid #445e77',
                                background: active ? 'rgba(12, 85, 192, 0.45)' : '#040d18',
                                color: active ? '#f2f7ff' : '#bdd0e2',
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {error ? (
                <div
                    role="alert"
                    className="sd-panel"
                    style={{
                        padding: '12px 14px',
                        borderColor: '#ff5b6e',
                        color: '#ff5b6e',
                        fontSize: '0.88rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                    }}
                >
                    <span>{error}</span>
                    {errorAuthHref ? (
                        <a
                            href={errorAuthHref}
                            className="sd-button sd-primary"
                            style={{
                                minHeight: '44px',
                                padding: '6px 14px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                textDecoration: 'none',
                                fontSize: '12.5px',
                                fontWeight: 700,
                            }}
                        >
                            Sign In Again
                        </a>
                    ) : null}
                </div>
            ) : null}

            {/* 9:16 Poker Spot Card Exporter Studio */}
            <div
                className="sd-panel"
                data-spot-card-exporter="true"
                style={{
                    padding: '12px 14px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                }}
            >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', flex: '1 1 320px' }}>
                    <strong style={{ fontSize: '13px', color: '#86daff' }}>9:16 Social Spot Card Exporter:</strong>
                    <select
                        aria-label="Select Question For 9:16 Export"
                        value={selectedQuestion?.questionId || ''}
                        onChange={(e) => setSelectedQuestionId(e.target.value)}
                        style={{
                            minHeight: '44px',
                            maxWidth: '380px',
                            flex: '1 1 220px',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            background: '#040d18',
                            color: '#f2f7ff',
                            border: '1px solid #445e77',
                            fontSize: '12.5px',
                        }}
                    >
                        {telemetryRows.length === 0 ? (
                            <option value="">No Telemetry Questions Loaded</option>
                        ) : (
                            telemetryRows.map((row) => (
                                <option key={row.questionId} value={row.questionId}>
                                    {`${formatToken(row.category)} (${row.accuracyPct ?? 0}%) - ${String(row.question || '').slice(0, 56)}`}
                                </option>
                            ))
                        )}
                    </select>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: '#bdd0e2', minHeight: '44px' }}>
                        <input
                            type="checkbox"
                            checked={includeAnswerSlide}
                            onChange={(e) => setIncludeAnswerSlide(e.target.checked)}
                        />
                        Include Answer Reveal Slide
                    </label>
                </div>
                <button
                    type="button"
                    className="sd-button sd-primary"
                    data-export-spot-card-btn="true"
                    disabled={!selectedQuestion}
                    onClick={() => handleExportSpotCard(selectedQuestion)}
                    style={{ minHeight: '44px', padding: '8px 16px' }}
                >
                    Export 9:16 Poker Spot Card (PNG)
                </button>
            </div>

            {exportStatus ? (
                <p role="status" aria-live="polite" style={{ margin: 0, color: '#4ade80', fontSize: '0.86rem' }}>
                    {exportStatus}
                </p>
            ) : null}

            {/* Sub-View 1: 1 PM Matinee Vs 8 PM Nightly Health Digest */}
            {subView === 'digest' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-telemetry-view="digest">
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                        <div className="sd-metric" style={{ padding: '14px', borderLeft: '3px solid #86daff' }}>
                            <div style={{ fontSize: '12px', color: '#bdd0e2' }}>1:00 PM CT Matinee ({days}d)</div>
                            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#f2f7ff', marginTop: '4px' }}>
                                {slotSummary.matinee.avgHumans} Avg Humans
                            </div>
                            <div style={{ fontSize: '12px', color: '#bdd0e2', marginTop: '4px' }}>
                                {`${slotSummary.matinee.settled}/${slotSummary.matinee.events} Settled | ${slotSummary.matinee.totalTickets} Tickets | ${slotSummary.matinee.totalPool.toLocaleString()} Pool`}
                            </div>
                        </div>
                        <div className="sd-metric" style={{ padding: '14px', borderLeft: '3px solid #4ade80' }}>
                            <div style={{ fontSize: '12px', color: '#bdd0e2' }}>8:00 PM CT Nightly ({days}d)</div>
                            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#f2f7ff', marginTop: '4px' }}>
                                {slotSummary.nightly.avgHumans} Avg Humans
                            </div>
                            <div style={{ fontSize: '12px', color: '#bdd0e2', marginTop: '4px' }}>
                                {`${slotSummary.nightly.settled}/${slotSummary.nightly.events} Settled | ${slotSummary.nightly.totalTickets} Tickets | ${slotSummary.nightly.totalPool.toLocaleString()} Pool`}
                            </div>
                        </div>
                    </div>

                    <div tabIndex={0} role="region" aria-label="1 PM Matinee Vs 8 PM Nightly Health Digest Table" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
                        {digestRows.length === 0 ? (
                            <div className="sd-panel" style={{ padding: '16px', color: '#bdd0e2', fontSize: '0.86rem' }}>
                                {loading ? 'Loading Daily Slot Digest...' : 'No Daily Tournament Instances Recorded In This Window.'}
                            </div>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                                <thead>
                                    <tr style={{ background: 'rgba(255,255,255,0.05)' }}>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Date</th>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Slot</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Human Entrants</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Seat Tickets</th>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>State</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Prize Pool</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Avg Answer Ms</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {digestRows.map((row) => (
                                        <tr key={row.tournamentId} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                            <td style={{ padding: '10px', color: '#f2f7ff' }}>{row.localDate || 'TBD'}</td>
                                            <td style={{ padding: '10px', fontWeight: 700, color: row.slotKey === 'matinee' ? '#86daff' : '#4ade80' }}>
                                                {row.slotLabel}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', color: '#f2f7ff', fontVariantNumeric: 'tabular-nums' }}>
                                                {row.humanEntrants.toLocaleString()} / {row.totalEntrants.toLocaleString()}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', color: '#86daff', fontVariantNumeric: 'tabular-nums' }}>
                                                {row.seatTicketRedemptions.toLocaleString()}
                                            </td>
                                            <td style={{ padding: '10px', color: row.lifecycleState === 'settled' ? '#4ade80' : '#bdd0e2' }}>
                                                {formatToken(row.lifecycleState, 'Scheduled')}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}>
                                                {row.prizePool.toLocaleString()}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2', fontVariantNumeric: 'tabular-nums' }}>
                                                {row.avgTiebreakMs > 0 ? `${row.avgTiebreakMs.toLocaleString()}ms` : 'N/A'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            ) : null}

            {/* Sub-View 2: Empirical Question Telemetry & Difficulty Calibration */}
            {subView === 'telemetry' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-telemetry-view="telemetry">
                    <div role="group" aria-label="Telemetry Filters" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        {TELEMETRY_FILTERS.map((pill) => {
                            const active = telemetryFilter === pill.id;
                            return (
                                <button
                                    key={pill.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setTelemetryFilter(pill.id)}
                                    style={{
                                        minHeight: '44px',
                                        padding: '8px 14px',
                                        borderRadius: '999px',
                                        fontSize: '12.5px',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        border: active ? '1px solid #86daff' : '1px solid #445e77',
                                        background: active ? 'rgba(12, 85, 192, 0.45)' : '#040d18',
                                        color: active ? '#f2f7ff' : '#bdd0e2',
                                    }}
                                >
                                    {pill.label}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            className="sd-button"
                            data-batch-apply-human-mismatches="true"
                            disabled={batchBusy}
                            onClick={() => void handleBatchApplyHumanMismatches(true)}
                            style={{
                                marginLeft: 'auto',
                                minHeight: '44px',
                                padding: '8px 14px',
                                borderRadius: '8px',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                border: '1px solid #4ade80',
                                background: 'rgba(74, 222, 128, 0.14)',
                                color: '#bbf7d0',
                            }}
                        >
                            {batchBusy ? 'Checking Mismatches...' : 'Batch Apply Human Mismatches (>=30 Human)'}
                        </button>
                    </div>

                    {batchDryRun ? (
                        <div
                            role="status"
                            data-batch-human-mismatch-preview="true"
                            className="sd-panel"
                            style={{
                                padding: '12px 14px',
                                borderColor: '#86daff',
                                background: 'rgba(12, 85, 192, 0.18)',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '10px',
                                fontSize: '13px',
                                color: '#f2f7ff',
                            }}
                        >
                            <span>
                                {`Dry-Run Preview: ${batchDryRun.count} Question(s) With >=30 Human Answers Will Be Re-Tiered To Their Empirical Human Difficulty.`}
                            </span>
                            <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
                                {batchDryRun.count > 0 ? (
                                    <button
                                        type="button"
                                        className="sd-button sd-primary"
                                        data-confirm-batch-apply-human-mismatches="true"
                                        disabled={batchBusy}
                                        onClick={() => void handleBatchApplyHumanMismatches(false)}
                                        style={{
                                            minHeight: '44px',
                                            padding: '6px 14px',
                                            borderRadius: '6px',
                                            border: '1px solid #4ade80',
                                            background: '#166534',
                                            color: '#f2f7ff',
                                            fontWeight: 700,
                                            fontSize: '12.5px',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {batchBusy ? 'Applying...' : `Confirm Apply (${batchDryRun.count})`}
                                    </button>
                                ) : null}
                                <button
                                    type="button"
                                    className="sd-button"
                                    disabled={batchBusy}
                                    onClick={() => setBatchDryRun(null)}
                                    style={{
                                        minHeight: '44px',
                                        padding: '6px 12px',
                                        borderRadius: '6px',
                                        border: '1px solid #445e77',
                                        background: '#040d18',
                                        color: '#bdd0e2',
                                        fontWeight: 700,
                                        fontSize: '12.5px',
                                        cursor: 'pointer',
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : null}

                    <div tabIndex={0} role="region" aria-label="Empirical Question Telemetry Table" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
                        {filteredTelemetry.length === 0 ? (
                            <div className="sd-panel" style={{ padding: '16px', color: '#bdd0e2', fontSize: '0.86rem' }}>
                                {loading ? 'Loading Empirical Question Telemetry...' : 'No Questions Match The Selected Telemetry Filter.'}
                            </div>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                                <thead>
                                    <tr style={{ background: 'rgba(255,255,255,0.05)' }}>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Question</th>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Labeled Vs Empirical</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Accuracy / Median</th>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Signals</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredTelemetry.map((row) => {
                                        const applyKey = `${row.questionId}:apply_empirical_difficulty`;
                                        const quarantineKey = `${row.questionId}:quarantine_question`;
                                        const applyStatus = rowActionState[applyKey] || 'idle';
                                        const quarantineStatus = rowActionState[quarantineKey] || 'idle';
                                        const rowBusy = Boolean(busyRowIds[row.questionId]) || applyStatus === 'busy' || quarantineStatus === 'busy';
                                        const safeOptionPcts = Array.isArray(row.optionPcts) ? row.optionPcts : [];
                                        const hasHumanTelemetry = Number.isFinite(Number(row.humanAnswers)) && Number(row.humanAnswers) > 0;
                                        const isFlagged = Boolean(row.reportSpike || row.difficultyMismatched || row.deadDistractorCount > 0);
                                        return (
                                            <tr key={row.questionId} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                                <td style={{ padding: '10px', color: '#f2f7ff', maxWidth: '340px' }}>
                                                    <div style={{ lineHeight: 1.4 }}>{row.question}</div>
                                                    <div style={{ fontSize: '12px', color: '#bdd0e2', marginTop: '3px' }}>
                                                        {`${formatToken(row.category)} | ${row.totalAnswers ?? 0} Answers${safeOptionPcts.length > 0 ? ` | Picks: ${safeOptionPcts.map((p, i) => `${String.fromCharCode(65 + i)}:${p}%`).join(' ')}` : ''}`}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '10px', color: row.difficultyMismatched ? '#86daff' : '#bdd0e2' }}>
                                                    <div>{`Labeled: ${formatToken(row.labeledDifficulty)}`}</div>
                                                    <div style={{ fontWeight: 700, color: row.difficultyMismatched ? '#4ade80' : '#bdd0e2' }}>
                                                        {`Empirical: ${formatToken(row.empiricalDifficulty)}`}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#f2f7ff' }}>
                                                    <div>{row.accuracyPct !== null && row.accuracyPct !== undefined ? `${row.accuracyPct}%` : 'N/A'}</div>
                                                    {hasHumanTelemetry ? (
                                                        <div
                                                            data-human-telemetry-badge="true"
                                                            style={{ fontSize: '11.5px', color: '#86daff', fontWeight: 700 }}
                                                        >
                                                            {`Human: ${row.humanAccuracyPct !== null && row.humanAccuracyPct !== undefined ? `${row.humanAccuracyPct}%` : 'N/A'} (${Number(row.humanAnswers).toLocaleString()})`}
                                                        </div>
                                                    ) : null}
                                                    <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                                        {row.medianResponseMs > 0 ? `${row.medianResponseMs.toLocaleString()}ms` : 'N/A'}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '10px' }}>
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                                        {row.reportSpike ? (
                                                            <span style={{ padding: '2px 8px', borderRadius: '999px', border: '1px solid #ff5b6e', color: '#ff5b6e', fontSize: '12px', fontWeight: 700 }}>
                                                                {`Report Spike (${row.reports24h}/24h)`}
                                                            </span>
                                                        ) : null}
                                                        {row.difficultyMismatched ? (
                                                            <span style={{ padding: '2px 8px', borderRadius: '999px', border: '1px solid #86daff', color: '#86daff', fontSize: '12px', fontWeight: 700 }}>
                                                                Miscalibrated
                                                            </span>
                                                        ) : null}
                                                        {row.deadDistractorCount > 0 ? (
                                                            <span style={{ padding: '2px 8px', borderRadius: '999px', border: '1px solid #445e77', color: '#bdd0e2', fontSize: '12px', fontWeight: 700 }}>
                                                                {`${row.deadDistractorCount} Dead Distractor${row.deadDistractorCount === 1 ? '' : 's'} (<2%)`}
                                                            </span>
                                                        ) : null}
                                                        {!row.reportSpike && !row.difficultyMismatched && row.deadDistractorCount === 0 ? (
                                                            <span style={{ color: '#4ade80', fontSize: '12px', fontWeight: 700 }}>Calibrated</span>
                                                        ) : null}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '10px', textAlign: 'right' }}>
                                                    <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '6px' }}>
                                                        {row.difficultyMismatched ? (
                                                            <button
                                                                type="button"
                                                                className="sd-button"
                                                                data-apply-empirical-difficulty={row.questionId}
                                                                disabled={rowBusy || applyStatus === 'done'}
                                                                onClick={() => void handleTelemetryMutation(row, 'apply_empirical_difficulty')}
                                                                style={{
                                                                    minHeight: '44px',
                                                                    padding: '6px 10px',
                                                                    fontSize: '12px',
                                                                    border: '1px solid #4ade80',
                                                                    color: '#4ade80',
                                                                }}
                                                            >
                                                                {applyStatus === 'busy'
                                                                    ? 'Applying...'
                                                                    : applyStatus === 'done'
                                                                        ? 'Applied'
                                                                        : 'Apply Empirical Difficulty'}
                                                            </button>
                                                        ) : null}
                                                        {isFlagged ? (
                                                            <button
                                                                type="button"
                                                                className="sd-button"
                                                                data-quarantine-telemetry-question={row.questionId}
                                                                disabled={rowBusy || quarantineStatus === 'done'}
                                                                onClick={() => void handleTelemetryMutation(row, 'quarantine_question')}
                                                                style={{
                                                                    minHeight: '44px',
                                                                    padding: '6px 10px',
                                                                    fontSize: '12px',
                                                                    border: '1px solid #ff5b6e',
                                                                    color: '#ff5b6e',
                                                                }}
                                                            >
                                                                {quarantineStatus === 'busy'
                                                                    ? 'Quarantining...'
                                                                    : quarantineStatus === 'done'
                                                                        ? 'Quarantined'
                                                                        : 'Quarantine'}
                                                            </button>
                                                        ) : null}
                                                        <button
                                                            type="button"
                                                            className="sd-button"
                                                            data-edit-telemetry-question={row.questionId}
                                                            onClick={() => setEditingRow(row)}
                                                            style={{
                                                                minHeight: '44px',
                                                                padding: '6px 12px',
                                                                fontSize: '12px',
                                                                border: '1px solid #86daff',
                                                                color: '#86daff',
                                                            }}
                                                        >
                                                            Edit Question
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="sd-button"
                                                            onClick={() => {
                                                                setSelectedQuestionId(row.questionId);
                                                                handleExportSpotCard(row);
                                                            }}
                                                            style={{ minHeight: '44px', padding: '6px 12px', fontSize: '12px' }}
                                                        >
                                                            Export 9:16 PNG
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
                </div>
            ) : null}

            {/* Sub-View 3: Fair-Play Trust Score Drill-Down */}
            {subView === 'fairplay' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-telemetry-view="fairplay">
                    <div tabIndex={0} role="region" aria-label="Fair-Play Trust Score Drill-Down Table" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
                        {fairplayRows.length === 0 ? (
                            <div className="sd-panel" style={{ padding: '16px', color: '#bdd0e2', fontSize: '0.86rem' }}>
                                {loading ? 'Loading Fair-Play Integrity Signals...' : 'Zero Integrity Signal Records Found.'}
                            </div>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                                <thead>
                                    <tr style={{ background: 'rgba(255,255,255,0.05)' }}>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Player / Mode</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Trust / Risk</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Response Curve</th>
                                        <th style={{ padding: '10px', textAlign: 'right', color: '#bdd0e2' }}>Blur / Copy / Paste</th>
                                        <th style={{ padding: '10px', textAlign: 'left', color: '#bdd0e2' }}>Risk Flags</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {fairplayRows.map((row) => (
                                        <tr key={row.id || row.sessionId} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                            <td style={{ padding: '10px', color: '#f2f7ff' }}>
                                                <div style={{ fontWeight: 700 }}>{row.displayName}</div>
                                                <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                                    {`${formatToken(row.mode)} | Accuracy ${row.accuracyPct !== null ? `${row.accuracyPct}%` : 'N/A'}`}
                                                </div>
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                                <div style={{ fontWeight: 800, color: row.trustScore < 40 ? '#ff5b6e' : row.trustScore < 70 ? '#86daff' : '#4ade80' }}>
                                                    {`Trust ${row.trustScore}/100`}
                                                </div>
                                                <div style={{ fontSize: '12px', color: '#bdd0e2' }}>{`Risk ${row.riskScore}`}</div>
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#f2f7ff' }}>
                                                <div>{`Avg ${row.avgAnswerMs !== null ? `${row.avgAnswerMs}ms` : 'N/A'}`}</div>
                                                <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                                    {`Min ${row.minAnswerMs !== null ? `${row.minAnswerMs}ms` : 'N/A'} | Fast ${row.fastCorrectCount}`}
                                                </div>
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#bdd0e2' }}>
                                                {`${row.tabBlurCount} / ${row.copyAttemptCount} / ${row.pasteAttemptCount}`}
                                            </td>
                                            <td style={{ padding: '10px', color: '#bdd0e2' }}>
                                                {Array.isArray(row.riskFlags) && row.riskFlags.length > 0
                                                    ? row.riskFlags.map((flag) => formatToken(flag)).join(', ')
                                                    : 'Clean'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            ) : null}

            <AdminQuestionEditorModal
                isOpen={Boolean(editingRow)}
                questionRow={editingRow}
                fetchWithAuth={fetchWithAuth}
                onClose={() => setEditingRow(null)}
                onSaved={() => {
                    setEditingRow(null);
                    void loadData(days);
                    try {
                        onMutated?.();
                    } catch {
                        // Non-blocking parent refresh callback
                    }
                }}
            />
        </section>
    );
}
