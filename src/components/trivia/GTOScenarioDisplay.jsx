/**
 * GTOScenarioDisplay - the solver reveal, printed on the console glass.
 *
 * Every solver field keeps its meaning and is printed as a label / value row
 * or a labelled block on the Trivia console glass: the solver line, its
 * frequency, verified EV in big blinds, crisp inline playing cards in every
 * explanation, and an automatic, 100% self-contained deterministic Visual
 * Analysis Card (zero paid AI image calls).
 */

import { useId, useMemo, useState } from 'react';
import { toTitleCase } from '../../lib/trivia/titleCase';
import { canRenderStrategyVisualCard } from '../../lib/trivia/strategyVisualCardPolicy.mjs';
import TriviaCardText from './TriviaCardText';
import DeterministicGtoVisualCard from './DeterministicGtoVisualCard';
import DeterministicPotOddsBar from './DeterministicPotOddsBar';
import styles from './GTOScenarioDisplay.module.css';

// Format poker text: enforce BB/SB spacing and capitalization rules
const formatPokerText = (text) => {
    if (!text) return text;
    return text
        .replace(/(\d+)\s*(BB|bb|Bb|bB)/g, '$1BB')
        .replace(/\b(btn|Btn)\b/gi, 'BTN')
        .replace(/\b(sb|Sb|sB)\b/gi, 'SB')
        .replace(/\b(bb|Bb)\b/g, 'BB')
        .replace(/\b(utg|Utg)\b/gi, 'UTG')
        .replace(/\b(hj|Hj)\b/gi, 'HJ')
        .replace(/\b(co|Co)\b/gi, 'CO')
        .replace(/\b(mp|Mp)\b/gi, 'MP')
        .replace(/\bip\b/gi, 'IP')
        .replace(/\boop\b/gi, 'OOP')
        .replace(/\bgto\b/gi, 'GTO')
        .replace(/\bicm\b/gi, 'ICM')
        .replace(/\bev\b/gi, 'EV')
        .replace(/\bbig[- ]blind(s?)\b/gi, 'Big-Blind$1')
        .replace(/\bsmall[- ]blind(s?)\b/gi, 'Small-Blind$1');
};

/**
 * Action ink mapping, canonical #SMARTERDESIGN palette only.
 */
const ACTION_INKS = {
    'RAISE': 'green',
    'BET': 'green',
    '3-BET': 'green',
    '4-BET': 'blue',
    'CALL': 'blue',
    'CHECK': 'silver',
    'FOLD': 'red',
    'ALL-IN': 'blue',
    'SHOVE': 'blue',
};

const INK_COLORS = {
    green: { color: '#4ade80', glow: 'rgb(74 222 128 / 30%)' },
    blue: { color: '#86daff', glow: 'rgb(134 218 255 / 30%)' },
    silver: { color: '#bdd0e2', glow: 'rgb(189 208 226 / 30%)' },
    red: { color: '#ff5b6e', glow: 'rgb(255 91 110 / 30%)' },
};

const getActionInk = (action) => {
    const upper = String(action ?? '').toUpperCase();
    if (ACTION_INKS[upper]) return ACTION_INKS[upper];
    if (upper.includes('FOLD')) return 'red';
    if (upper.includes('CHECK')) return 'silver';
    if (upper.includes('CALL')) return 'blue';
    return 'green';
};

const getActionColors = (action) => INK_COLORS[getActionInk(action)] || INK_COLORS.green;

/** Back-compat helper for anything that imported the old single-color idea. */
export const getActionColor = (action) => getActionColors(action).color;

// Collapsible section: a lit label on the glass that opens and closes the block beneath it.
const CollapsibleSection = ({ title, children, defaultOpen = true }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    const reactId = useId();
    const contentId = `gto-section-${reactId}`;
    const headerId = `gto-header-${reactId}`;

    return (
        <div className={styles.section}>
            <button
                type="button"
                id={headerId}
                className={styles.sectionHeader}
                onClick={() => setIsOpen((open) => !open)}
                aria-expanded={isOpen}
                aria-controls={contentId}
            >
                <span className={styles.sectionTitle}>{title}</span>
                <span className={styles.sectionState} aria-hidden="true">{isOpen ? 'Hide' : 'Show'}</span>
            </button>
            <div
                id={contentId}
                role="region"
                aria-labelledby={headerId}
                className={styles.sectionBody}
                hidden={!isOpen}
            >
                {children}
            </div>
        </div>
    );
};

export default function GTOScenarioDisplay({
    action,
    confidence,
    preferredFrequency,
    explanation,
    gtoApproach,
    evAnalysis,
    alternateLines = [],
    frequencyRows = [],
    rangeSummary,
    isCorrectAnswer,
    showDetails = true,
    imageUrl,
    questionId,
    sessionId,
    accountId,
    mode,
    question,
    questionText,
    category,
}) {
    const panelHeadingId = useId();
    const actionInk = getActionInk(action);

    const resolvedCategory = category
        || (question && typeof question === 'object' ? question.category : null);
    const resolvedQuestionText = questionText
        || (question && typeof question === 'object' ? question.question : '');

    const hasAuthoritativeSolverEvidence = (Array.isArray(frequencyRows) && frequencyRows.length > 0)
        || (evAnalysis?.value !== null
            && evAnalysis?.value !== undefined
            && Number.isFinite(Number(evAnalysis.value)));

    // Deterministic visual card renders automatically whenever verified solver
    // evidence is attached to an eligible strategy mode — zero AI API calls.
    const showDeterministicCard = hasAuthoritativeSolverEvidence
        && canRenderStrategyVisualCard(mode, resolvedCategory);

    const lines = useMemo(() => (Array.isArray(alternateLines) ? alternateLines : []), [alternateLines]);
    const mixRows = useMemo(() => (Array.isArray(frequencyRows) ? frequencyRows : []), [frequencyRows]);

    const evValueNumber = (evAnalysis?.value !== null && evAnalysis?.value !== undefined)
        ? Number(evAnalysis.value)
        : NaN;
    const hasEvValue = Number.isFinite(evValueNumber);
    const evUnitLabel = typeof evAnalysis?.unitLabel === 'string' && evAnalysis.unitLabel
        ? evAnalysis.unitLabel
        : 'Big Blinds';
    const evDisplay = hasEvValue
        ? `${evValueNumber >= 0 ? '+' : ''}${evValueNumber} ${evUnitLabel}`
        : null;
    const evEvidenceLabel = hasEvValue
        && typeof evAnalysis?.sourceLabel === 'string'
        && typeof evAnalysis?.provenanceLabel === 'string'
        ? `${evAnalysis.sourceLabel}. ${evAnalysis.provenanceLabel}.`
        : null;
    const hasEvSection = hasEvValue || Boolean(evAnalysis?.description);

    const frequencyNumber = (preferredFrequency !== null && preferredFrequency !== undefined)
        ? Number(preferredFrequency)
        : (confidence !== null && confidence !== undefined ? Number(confidence) : NaN);
    const hasFrequency = Number.isFinite(frequencyNumber);
    const frequencyDisplay = hasFrequency ? `${Math.round(frequencyNumber)}%` : null;

    return (
        <section className={styles.panel} aria-labelledby={panelHeadingId} data-verdict={isCorrectAnswer ? 'correct' : 'incorrect'}>
            <h3 id={panelHeadingId} className={styles.kicker}>
                Jarvis Solver Analysis
            </h3>

            {/* Recommended line, solver frequency, and verified EV printed as engraved rows */}
            <ul className="tc-rows" aria-label="Solver recommendation">
                <li className="tc-row">
                    <span className="tc-row__label">Solver Line</span>
                    <span className={`tc-row__value ${styles.actionText} tc-ink--${actionInk}`}>
                        <TriviaCardText
                            text={action || 'Solver Line'}
                            formatText={(s) => formatPokerText(toTitleCase(s))}
                            cardStyle="mini"
                        />
                    </span>
                </li>
                {frequencyDisplay && (
                    <li className="tc-row">
                        <span className="tc-row__label">Preferred Line Frequency</span>
                        <span className="tc-row__value">{frequencyDisplay}</span>
                    </li>
                )}
                {evDisplay && (
                    <li className="tc-row">
                        <span className="tc-row__label">Verified EV</span>
                        <span className={`tc-row__value tc-ink--${evValueNumber >= 0 ? 'green' : 'red'}`}>
                            {evDisplay}
                        </span>
                    </li>
                )}
                {evEvidenceLabel && (
                    <li className="tc-row">
                        <span className="tc-row__label">EV Evidence</span>
                        <span className="tc-row__value">{evEvidenceLabel}</span>
                    </li>
                )}
            </ul>

            {/* Automatic, 100% deterministic, zero-cost Visual Analysis Card */}
            {showDeterministicCard ? (
                <DeterministicGtoVisualCard
                    action={action}
                    preferredFrequency={hasFrequency ? frequencyNumber : null}
                    evDisplay={evDisplay}
                    frequencyRows={mixRows}
                    questionText={resolvedQuestionText}
                    explanation={explanation}
                    category={resolvedCategory}
                />
            ) : imageUrl ? (
                <div className={styles.aiPanelContainer}>
                    <img
                        src={imageUrl}
                        alt={`GTO Analysis: ${action || 'Recommended Action'}`}
                        className={styles.aiPanelImage}
                    />
                </div>
            ) : null}

            {/* Deterministic zero-cost Pot-Odds Vs Hand Equity comparison bar */}
            <DeterministicPotOddsBar
                questionText={resolvedQuestionText}
                explanation={explanation}
            />

            {/* Content Sections — all card notations render as crisp vector playing cards */}
            {showDetails && (
                <div className={styles.sectionsContainer}>
                    {explanation && (
                        <CollapsibleSection title="Explanation" defaultOpen={true}>
                            <p className={styles.explanationText}>
                                <TriviaCardText
                                    text={explanation}
                                    formatText={(s) => formatPokerText(toTitleCase(s))}
                                    cardStyle="mini"
                                />
                            </p>
                        </CollapsibleSection>
                    )}

                    {hasEvSection && (
                        <CollapsibleSection title="EV Analysis" defaultOpen={true}>
                            {hasEvValue && (
                                <p className={`${styles.evValue} tc-ink--${evValueNumber >= 0 ? 'green' : 'red'}`}>
                                    {evDisplay}
                                </p>
                            )}
                            {evAnalysis?.description && (
                                <p className={styles.explanationText}>
                                    <TriviaCardText
                                        text={evAnalysis.description}
                                        formatText={(s) => formatPokerText(toTitleCase(s))}
                                        cardStyle="mini"
                                    />
                                </p>
                            )}
                        </CollapsibleSection>
                    )}

                    {gtoApproach && (
                        <CollapsibleSection title="GTO Approach" defaultOpen={false}>
                            <p className={styles.explanationText}>
                                <TriviaCardText
                                    text={gtoApproach}
                                    formatText={(s) => formatPokerText(toTitleCase(s))}
                                    cardStyle="mini"
                                />
                            </p>
                        </CollapsibleSection>
                    )}

                    {mixRows.length > 0 && (
                        <CollapsibleSection title="Range And Frequency Mix" defaultOpen={false}>
                            {rangeSummary && (
                                <p className={styles.rangeSummary}>
                                    <TriviaCardText
                                        text={rangeSummary}
                                        formatText={(s) => formatPokerText(toTitleCase(s))}
                                        cardStyle="mini"
                                    />
                                </p>
                            )}
                            <ul className={`tc-rows ${styles.frequencyList}`} aria-label="Solver action frequencies">
                                {mixRows.map((line, index) => {
                                    const frequency = Number(line?.frequency);
                                    return (
                                        <li key={`${line?.action || 'line'}-${index}`} className={`tc-row ${styles.frequencyRow}`}>
                                            <span className={`tc-row__label tc-ink--${getActionInk(line?.action)}`}>
                                                {line?.action || 'Solver Line'}
                                            </span>
                                            <span className="tc-row__value">
                                                {Number.isFinite(frequency) ? `${frequency}% Of Solver Mix` : 'Frequency Not Released'}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </CollapsibleSection>
                    )}

                    {lines.length > 0 && (
                        <CollapsibleSection
                            title={`${lines.length} Alternate ${lines.length === 1 ? 'Line' : 'Lines'}`}
                            defaultOpen={false}
                        >
                            <ul className="tc-rows">
                                {lines.map((line, idx) => {
                                    const freq = Number(line?.frequency);
                                    return (
                                        <li key={`${line?.action || 'line'}-${idx}`} className={`tc-row ${styles.alternateLine}`}>
                                            <span className={styles.lineHead}>
                                                <span className={`${styles.lineActionText} tc-ink--${getActionInk(line?.action)}`}>
                                                    {line?.action || 'Alternate'}
                                                </span>
                                                {Number.isFinite(freq) && (
                                                    <span className={styles.lineFrequency}>
                                                        {`${Math.round(freq)}% Frequency`}
                                                    </span>
                                                )}
                                            </span>
                                            {line?.description && (
                                                <span className={styles.lineDescription}>
                                                    <TriviaCardText
                                                        text={line.description}
                                                        formatText={(s) => formatPokerText(toTitleCase(s))}
                                                        cardStyle="mini"
                                                    />
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </CollapsibleSection>
                    )}
                </div>
            )}
        </section>
    );
}

export function GTOScenarioCompact({ action, confidence, explanation }) {
    const actionInk = getActionInk(action);
    const confidenceNumber = Number(confidence);
    const hasConfidence = confidence !== null
        && confidence !== undefined
        && Number.isFinite(confidenceNumber);

    return (
        <div className={styles.compact}>
            <div className={styles.compactHeader}>
                <span className={`${styles.compactAction} tc-ink--${actionInk}`}>
                    {action || 'Solver Line'}
                </span>
                {hasConfidence && (
                    <span className={styles.compactConfidence}>
                        {Math.round(confidenceNumber)}% Solver
                    </span>
                )}
            </div>
            {explanation && (
                <p className={styles.compactExplanation}>
                    <TriviaCardText
                        text={explanation}
                        formatText={(s) => formatPokerText(toTitleCase(s))}
                        cardStyle="mini"
                    />
                </p>
            )}
        </div>
    );
}
