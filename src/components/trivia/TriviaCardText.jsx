import { toTitleCase } from '../../lib/trivia/titleCase';
import { Fragment, useMemo } from 'react';
import {
    expandPokerPositionsForDisplay,
    parseStructuredTriviaQuestion,
    tokenizePokerCardText,
} from '../../lib/trivia/pokerCardText.mjs';
import PokerCardSvg from './PokerCardSvg';
import TriviaSpotContextBar from './TriviaSpotContextBar';
import TriviaMiniTableSvg from './TriviaMiniTableSvg';

function renderCardGraphic(token, key, size = 'hero', extraClass = '') {
    const dims = size === 'board' || size === 'hole'
        ? { width: 54, height: 76 }
        : size === 'mini'
            ? { width: 22, height: 31 }
            : { width: 26, height: 36 };
    return (
        <PokerCardSvg
            key={key}
            rank={token.rankCode || token.rank}
            suit={token.suit}
            size={size}
            className={extraClass}
            title={`${token.rank} Of ${token.label || token.suit}`}
            width={dims.width}
            height={dims.height}
        />
    );
}

function renderCardPill(token, key) {
    return (
        <span
            key={key}
            className={`trivia-card-pill trivia-card-pill--${token.suit}`}
            aria-label={`${token.rank} of ${token.suit}`}
        >
            <span className="trivia-card-pill__rank">{token.rank}</span>
            <span className="trivia-card-pill__suit" aria-hidden="true">{token.symbol}</span>
        </span>
    );
}

/**
 * Renders an inline token stream. Consecutive card tokens are grouped inside a
 * `.trivia-card-group` span so two-card starting hands (e.g. Q♠ 5♠) sit
 * neatly together with no awkward mid-hand line breaks. When `cardStyle="hole"`,
 * cards render at full board size paired in Club Arena hole-card style.
 */
function renderInlineTokens(tokens, { formatText, cardStyle = 'pill', cardSize = 'hero', keyPrefix = 't' }) {
    const out = [];
    let i = 0;
    while (i < tokens.length) {
        const token = tokens[i];
        if (token.type === 'text') {
            const value = typeof formatText === 'function' ? formatText(token.value) : token.value;
            out.push(<Fragment key={`${keyPrefix}-${i}`}>{value}</Fragment>);
            i += 1;
            continue;
        }

        // Collect contiguous cards (allowing a single space between adjacent explicit cards).
        const run = [token];
        let j = i + 1;
        while (j < tokens.length) {
            if (tokens[j].type === 'card') {
                run.push(tokens[j]);
                j += 1;
            } else if (
                tokens[j].type === 'text'
                && /^\s+$/.test(tokens[j].value)
                && j + 1 < tokens.length
                && tokens[j + 1].type === 'card'
            ) {
                run.push(tokens[j + 1]);
                j += 2;
            } else {
                break;
            }
        }

        const isHole = cardStyle === 'hole';
        const isSvgGraphic = cardStyle === 'image' || cardStyle === 'mini' || isHole;
        const resolvedSize = isHole ? 'hole' : cardStyle === 'mini' ? 'mini' : cardSize;
        const groupClass = isHole
            ? 'trivia-card-group trivia-card-group--hole'
            : 'trivia-card-group';

        out.push(
            <span key={`${keyPrefix}-g-${i}`} className={groupClass}>
                {run.map((card, cIdx) => (
                    isSvgGraphic
                        ? renderCardGraphic(card, `${keyPrefix}-c-${i}-${cIdx}`, resolvedSize)
                        : renderCardPill(card, `${keyPrefix}-c-${i}-${cIdx}`)
                ))}
            </span>,
        );
        i = j;
    }
    return out;
}

/**
 * Renders poker trivia copy with crisp vector #SMARTERDESIGN playing cards.
 *
 * - `cardStyle="mini"`: crisp inline vector playing cards for answers & explanations.
 * - `cardStyle="hole"`: full board-size paired Club Arena hole cards for hand-only answer options.
 * - `structured={true}` (question headings across all Trivia modes): automatically
 *   formats poker scenarios into a clean 3-line layout:
 *     1. Situation & hero hand (crisp vector cards, generous vertical clearance)
 *     2. "The Board Is" + large crisp vector board cards with street gaps
 *     3. Bold closing question prompt ("What Is The GTO Play?")
 */
export default function TriviaCardText({
    text,
    formatText = toTitleCase,
    structured = false,
    cardStyle = 'pill',
    showMiniTable = false,
}) {
    const raw = String(text ?? '');
    const allowMiniTable = Boolean(showMiniTable || (structured && raw.length >= 45));

    const parsed = useMemo(() => {
        if (!structured) return null;
        return parseStructuredTriviaQuestion(raw);
    }, [raw, structured]);

    const flatTokens = useMemo(() => {
        if (structured && parsed?.structured) return null;
        return tokenizePokerCardText(raw, { expandHands: true });
    }, [parsed, raw, structured]);

    const setupLineTokens = useMemo(() => {
        if (!structured || !parsed?.structured) return [];
        const lines = Array.isArray(parsed.setupLines) && parsed.setupLines.length > 0
            ? parsed.setupLines
            : (parsed.setupLine ? [parsed.setupLine] : []);
        return lines.map((line) =>
            tokenizePokerCardText(expandPokerPositionsForDisplay(line), {
                expandHands: true,
                usedCards: parsed.usedCards,
            }),
        );
    }, [parsed, structured]);

    const promptTokens = useMemo(() => {
        if (!structured || !parsed?.structured || !parsed.promptLine) return [];
        return tokenizePokerCardText(expandPokerPositionsForDisplay(parsed.promptLine), {
            expandHands: true,
            usedCards: parsed.usedCards,
        });
    }, [parsed, structured]);

    if (!raw) return null;

    if (structured && parsed?.structured) {
        const hasBoard = parsed.boardCards.length > 0;
        const boardAlt = parsed.boardCards.map((c) => `${c.rank} Of ${c.label || c.suit}`).join(', ');
        return (
            <span className="trivia-q-structured" data-structured-question="true">
                <TriviaSpotContextBar text={raw} />
                {allowMiniTable ? <TriviaMiniTableSvg text={raw} /> : null}
                {setupLineTokens.length > 0 ? (
                    <span className="trivia-q-line trivia-q-line--setup">
                        {setupLineTokens.map((lineTokens, lineIdx) => (
                            <span key={`street-${lineIdx}`} className="trivia-q-street-line">
                                {renderInlineTokens(lineTokens, {
                                    formatText,
                                    cardStyle: 'image',
                                    cardSize: 'hero',
                                    keyPrefix: `setup-${lineIdx}`,
                                })}
                            </span>
                        ))}
                    </span>
                ) : null}

                {hasBoard ? (
                    <span
                        className="trivia-q-line trivia-q-line--board"
                        aria-label={`${parsed.boardLabel}: ${boardAlt}`}
                    >
                        <span className="trivia-q-board-label">{parsed.boardLabel}</span>
                        <span className="trivia-q-board-cards">
                            {parsed.boardCards.map((card, idx) => {
                                const prevStreet = idx > 0 ? parsed.boardCards[idx - 1].street : null;
                                const streetGap = prevStreet && card.street && card.street !== prevStreet
                                    ? 'trivia-card-img--street-gap'
                                    : '';
                                return renderCardGraphic(card, `board-${idx}`, 'board', streetGap);
                            })}
                        </span>
                    </span>
                ) : null}

                {parsed.promptLine ? (
                    <span className="trivia-q-line trivia-q-line--prompt">
                        {renderInlineTokens(promptTokens, {
                            formatText,
                            cardStyle: 'image',
                            cardSize: 'hero',
                            keyPrefix: 'prompt',
                        })}
                    </span>
                ) : null}
            </span>
        );
    }

    if (!flatTokens || flatTokens.length === 0) return null;
    if (allowMiniTable) {
        return (
            <>
                <TriviaMiniTableSvg text={raw} />
                {renderInlineTokens(flatTokens, {
                    formatText,
                    cardStyle: structured ? 'image' : cardStyle,
                    cardSize: 'hero',
                    keyPrefix: 'flat',
                })}
            </>
        );
    }
    return renderInlineTokens(flatTokens, {
        formatText,
        cardStyle: structured ? 'image' : cardStyle,
        cardSize: 'hero',
        keyPrefix: 'flat',
    });
}
