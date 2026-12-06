import { useMemo } from 'react';
import { extractPokerMathBreakdown } from '../../lib/trivia/pokerMathBreakdown.mjs';

/**
 * Compact 1-line deterministic poker-math breakdown callout rendered inside
 * Trivia reveal modals, Study review cards, and public SEO quiz explanations
 * whenever the spot involves explicit Pot Odds, Outs, SPR, MDF, or ICM math.
 */
export default function TriviaFormulaPill({ question = '', explanation = '', category = '' }) {
    const breakdown = useMemo(
        () => extractPokerMathBreakdown({ question, explanation, category }),
        [question, explanation, category],
    );

    if (!breakdown) return null;

    return (
        <aside
            data-trivia-formula-pill="true"
            data-formula-kind={breakdown.kind}
            aria-label={breakdown.label}
            style={{
                marginTop: '10px',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid #445e77',
                borderLeft: '3px solid #86daff',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
            }}
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span
                    style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        color: '#86daff',
                    }}
                >
                    {breakdown.label}
                </span>
                <code
                    style={{
                        fontSize: '12.5px',
                        fontWeight: 700,
                        color: '#f2f7ff',
                        background: '#040d18',
                        border: '1px solid #243951',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        maxWidth: '100%',
                        overflowWrap: 'anywhere',
                    }}
                >
                    {breakdown.formula}
                </code>
            </div>
            <p style={{ margin: 0, fontSize: '12.5px', color: '#bdd0e2', lineHeight: 1.45 }}>
                {breakdown.takeaway}
            </p>
        </aside>
    );
}
