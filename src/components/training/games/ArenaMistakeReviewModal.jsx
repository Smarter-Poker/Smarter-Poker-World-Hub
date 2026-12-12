import React, { memo, useEffect } from 'react';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const NAV_BTN_STYLE = {
    minHeight: 36,
    padding: '8px 16px',
    borderRadius: 6,
    border: '1px solid rgba(148, 163, 184, 0.35)',
    background: 'rgba(15, 23, 42, 0.85)',
    color: '#E4E6EB',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    letterSpacing: '0.03em',
};

function ArenaMistakeReviewModal({
    open = false,
    mistakes = [],
    currentIndex = 0,
    onChangeIndex,
    onClose,
    overlayStyle = null,
}) {
    useEffect(() => {
        if (!open || !Array.isArray(mistakes) || mistakes.length === 0) return undefined;
        if (typeof window === 'undefined') return undefined;
        const handleKeyDown = (event) => {
            if (event.key === 'Escape' && typeof onClose === 'function') {
                event.preventDefault();
                event.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, mistakes, onClose]);

    if (!open || !Array.isArray(mistakes) || mistakes.length === 0) return null;

    const idx = Math.max(0, Math.min(currentIndex, mistakes.length - 1));
    const mistake = mistakes[idx];
    if (!mistake) return null;

    const resolvedZIndex = Number.isFinite(Number(overlayStyle?.zIndex))
        ? Number(overlayStyle.zIndex)
        : 1350;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Session Mistake Review"
            data-arena-mistake-review="true"
            data-mistake-review-modal="true"
            onClick={(event) => {
                if (event.target === event.currentTarget && typeof onClose === 'function') {
                    onClose();
                }
            }}
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: resolvedZIndex,
                background: 'rgba(5, 10, 20, 0.95)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                padding: 20,
                ...overlayStyle,
            }}
        >
            <div
                style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: '#EF4444',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                }}
            >
                {`Session Mistake Review | ${idx + 1} / ${mistakes.length} (${countLabel(mistakes.length, 'Mistake')})`}
            </div>

            <div
                style={{
                    width: '100%',
                    maxWidth: 400,
                    padding: '14px 16px',
                    background: 'rgba(15, 23, 42, 0.92)',
                    borderRadius: 8,
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                }}
            >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#E4E6EB' }}>
                    {`Hand: ${(mistake.heroCards || []).join(' ') || '?'}${mistake.heroPosition ? ` (${mistake.heroPosition})` : ''}`}
                </div>

                {Array.isArray(mistake.boardCards) && mistake.boardCards.length > 0 && (
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                        {`Board: ${mistake.boardCards.join(' ')}`}
                    </div>
                )}

                <div style={{ fontSize: 12, fontWeight: 700, color: '#EF4444' }}>
                    {`Your Action: ${mistake.selectedAnswer ?? '-'}`}
                </div>

                <div style={{ fontSize: 12, fontWeight: 700, color: '#22C55E' }}>
                    {`Correct Action: ${mistake.correctAnswer ?? '-'}`}
                </div>

                <div
                    style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#38BDF8',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                    }}
                >
                    {mistake.classification || 'Mistake'}
                    {mistake.evLossMeasured === true && Number.isFinite(mistake.evLoss)
                        ? ` | ${mistake.evLoss > 0 ? '-' : ''}${mistake.evLoss.toFixed(2)} BB`
                        : ' | EV Unmeasured'}
                </div>

                {mistake.explanation && (
                    <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
                        {mistake.explanation}
                    </div>
                )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                    type="button"
                    onClick={() => onChangeIndex?.((prev) => Math.max(0, prev - 1))}
                    disabled={idx === 0}
                    style={{
                        ...NAV_BTN_STYLE,
                        opacity: idx === 0 ? 0.45 : 1,
                        cursor: idx === 0 ? 'not-allowed' : 'pointer',
                    }}
                >
                    Previous
                </button>
                <button
                    type="button"
                    onClick={() => onChangeIndex?.((prev) => Math.min(mistakes.length - 1, prev + 1))}
                    disabled={idx >= mistakes.length - 1}
                    style={{
                        ...NAV_BTN_STYLE,
                        opacity: idx >= mistakes.length - 1 ? 0.45 : 1,
                        cursor: idx >= mistakes.length - 1 ? 'not-allowed' : 'pointer',
                    }}
                >
                    Next
                </button>
                <button
                    type="button"
                    onClick={() => onClose?.()}
                    style={{
                        ...NAV_BTN_STYLE,
                        border: '1px solid rgba(239, 68, 68, 0.5)',
                        background: 'rgba(239, 68, 68, 0.14)',
                        color: '#EF4444',
                    }}
                >
                    Close
                </button>
            </div>
        </div>
    );
}

export default memo(ArenaMistakeReviewModal);
