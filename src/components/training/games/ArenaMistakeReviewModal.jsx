import React, { memo, useEffect } from 'react';
import { flopLabelPt, flopExplanationPt } from '../../../lib/training/flopPortuguese.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const NAV_BTN_STYLE = {
    minHeight: 44,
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
    pt = false,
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
            lang={pt ? 'pt-BR' : undefined}
            aria-label={pt ? 'Revisão de erros' : 'Session Mistake Review'}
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
                {pt ? `Revisão de erros · ${idx + 1} / ${mistakes.length}` : `Session Mistake Review | ${idx + 1} / ${mistakes.length} (${countLabel(mistakes.length, 'Mistake')})`}
            </div>

            <div
                style={{
                    width: '100%',
                    maxWidth: 400,
                    minHeight: 0,
                    overflowY: 'auto',
                    overflowWrap: 'anywhere',
                    boxSizing: 'border-box',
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
                    {`${pt ? 'Mão' : 'Hand'}: ${(mistake.heroCards || []).join(' ') || '?'}${mistake.heroPosition ? ` (${mistake.heroPosition})` : ''}`}
                </div>

                {Array.isArray(mistake.boardCards) && mistake.boardCards.length > 0 && (
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                        {`${pt ? 'Mesa' : 'Board'}: ${mistake.boardCards.join(' ')}`}
                    </div>
                )}

                <div style={{ fontSize: 12, fontWeight: 700, color: '#EF4444' }}>
                    {pt ? 'Sua ação: ' + flopLabelPt(mistake.selectedLabel ?? mistake.selectedAnswer ?? '-') : `Your Action: ${mistake.selectedAnswer ?? '-'}`}
                </div>

                <div style={{ fontSize: 12, fontWeight: 700, color: '#38BDF8' }}>
                    {pt ? 'Resposta revisada: ' + flopLabelPt(mistake.correctLabel ?? mistake.correctAnswer ?? '-') : `Correct Action: ${mistake.correctAnswer ?? '-'}`}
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
                    {pt ? ({ wrong: 'Erro', inaccuracy: 'Imprecisão', blunder: 'Erro grave' }[mistake.classification] || 'Erro') : mistake.classification || 'Mistake'}
                    {mistake.evLossMeasured === true && Number.isFinite(mistake.evLoss)
                        ? ` | ${mistake.evLoss > 0 ? '-' : ''}${mistake.evLoss.toFixed(2)} BB`
                        : pt ? ' | EV não medido' : ' | EV Unmeasured'}
                </div>

                {mistake.explanation && (
                    <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
                        {pt ? flopExplanationPt(mistake.explanation) : mistake.explanation}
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
                    {pt ? 'Anterior' : 'Previous'}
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
                    {pt ? 'Próxima' : 'Next'}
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
                    {pt ? 'Fechar' : 'Close'}
                </button>
            </div>
        </div>
    );
}

export default memo(ArenaMistakeReviewModal);
