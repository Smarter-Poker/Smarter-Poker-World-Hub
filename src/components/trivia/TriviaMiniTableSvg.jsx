import { useEffect, useMemo, useState } from 'react';
import { parsePokerMiniTable } from '../../lib/trivia/pokerMiniTableParser.mjs';
import {
    isFourColorDeckEnabled,
    TRIVIA_PREFERENCES_EVENT,
    TRIVIA_RUNTIME_SETTINGS_KEY,
} from '../../hooks/useTriviaPreferenceRuntime';

const SUIT_META = Object.freeze({
    s: { key: 'spades', symbol: '\u2660', label: 'Spades' },
    spades: { key: 'spades', symbol: '\u2660', label: 'Spades' },
    '\u2660': { key: 'spades', symbol: '\u2660', label: 'Spades' },
    h: { key: 'hearts', symbol: '\u2665', label: 'Hearts' },
    hearts: { key: 'hearts', symbol: '\u2665', label: 'Hearts' },
    '\u2665': { key: 'hearts', symbol: '\u2665', label: 'Hearts' },
    d: { key: 'diamonds', symbol: '\u2666', label: 'Diamonds' },
    diamonds: { key: 'diamonds', symbol: '\u2666', label: 'Diamonds' },
    '\u2666': { key: 'diamonds', symbol: '\u2666', label: 'Diamonds' },
    c: { key: 'clubs', symbol: '\u2663', label: 'Clubs' },
    clubs: { key: 'clubs', symbol: '\u2663', label: 'Clubs' },
    '\u2663': { key: 'clubs', symbol: '\u2663', label: 'Clubs' },
});

const FOUR_COLOR_SUIT_FILL = Object.freeze({
    spades: '#050607',
    hearts: '#ef4444',
    diamonds: '#1981ec',
    clubs: '#22c55e',
});

const TWO_COLOR_SUIT_FILL = Object.freeze({
    spades: '#050607',
    hearts: '#ef4444',
    diamonds: '#ef4444',
    clubs: '#050607',
});

function readDocumentFourColorPref() {
    if (typeof document !== 'undefined') {
        const attr = document.documentElement?.dataset?.triviaFourColorDeck;
        if (attr === 'false') return false;
        if (attr === 'true') return true;
    }
    return isFourColorDeckEnabled();
}

function normalizeCard(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        const m = /^(10|[2-9TJQKA])([shdc\u2660\u2665\u2666\u2663])$/i.exec(trimmed);
        if (!m) return null;
        const rank = m[1].toUpperCase() === 'T' ? '10' : m[1].toUpperCase();
        const suitInfo = SUIT_META[m[2].toLowerCase()] || SUIT_META[m[2]];
        if (!suitInfo) return null;
        return { rank, suit: suitInfo.key, symbol: suitInfo.symbol, label: suitInfo.label };
    }
    if (typeof raw === 'object') {
        const rawRank = String(raw.rank || raw.rankCode || '').trim().toUpperCase();
        if (!rawRank) return null;
        const rank = rawRank === 'T' ? '10' : rawRank;
        const rawSuit = String(raw.suit || raw.symbol || '').trim();
        const suitInfo = SUIT_META[rawSuit.toLowerCase()] || SUIT_META[rawSuit] || SUIT_META.s;
        return { rank, suit: suitInfo.key, symbol: suitInfo.symbol, label: suitInfo.label };
    }
    return null;
}

function MiniVectorCard({ card, x, y, width = 26, height = 36, fourColor = true }) {
    const palette = fourColor ? FOUR_COLOR_SUIT_FILL : TWO_COLOR_SUIT_FILL;
    const fill = palette[card.suit] || palette.spades;
    const isTen = card.rank === '10';
    return (
        <g transform={`translate(${x}, ${y})`}>
            <rect
                x="0"
                y="0"
                width={width}
                height={height}
                rx="4"
                ry="4"
                fill="#ffffff"
                stroke="#040d18"
                strokeWidth="1.2"
            />
            <text
                x={width / 2}
                y={height * 0.44}
                textAnchor="middle"
                fill={fill}
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="900"
                fontSize={isTen ? '10.5' : '12'}
                letterSpacing={isTen ? '-0.6' : '0'}
            >
                {card.rank}
            </text>
            <text
                x={width / 2}
                y={height * 0.84}
                textAnchor="middle"
                fill={fill}
                fontFamily="system-ui, -apple-system, sans-serif"
                fontWeight="700"
                fontSize="12"
            >
                {card.symbol}
            </text>
        </g>
    );
}

export default function TriviaMiniTableSvg({ text, fourColor = null }) {
    const [prefFourColor, setPrefFourColor] = useState(true);

    useEffect(() => {
        if (fourColor !== null) return undefined;
        setPrefFourColor(readDocumentFourColorPref());
        const onPrefChange = () => setPrefFourColor(readDocumentFourColorPref());
        const onStorage = (event) => {
            if (event?.key && event.key !== TRIVIA_RUNTIME_SETTINGS_KEY) return;
            setPrefFourColor(isFourColorDeckEnabled());
        };
        window.addEventListener(TRIVIA_PREFERENCES_EVENT, onPrefChange);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener(TRIVIA_PREFERENCES_EVENT, onPrefChange);
            window.removeEventListener('storage', onStorage);
        };
    }, [fourColor]);

    const parsed = useMemo(() => {
        const raw = String(text ?? '').trim();
        if (!raw) return null;
        try {
            return parsePokerMiniTable(raw);
        } catch {
            return null;
        }
    }, [text]);

    if (!parsed) return null;

    const boardCards = (Array.isArray(parsed.boardCards)
        ? parsed.boardCards
        : Array.isArray(parsed.board)
            ? parsed.board
            : [])
        .map(normalizeCard)
        .filter(Boolean)
        .slice(0, 5);

    const heroCards = (Array.isArray(parsed.heroCards)
        ? parsed.heroCards
        : Array.isArray(parsed.heroHand)
            ? parsed.heroHand
            : [])
        .map(normalizeCard)
        .filter(Boolean)
        .slice(0, 5);

    const potLabel = parsed.potBb || parsed.potLabel || parsed.pot || parsed.potSize || '';
    const heroPosition = parsed.heroPosition || parsed.position || '';
    const heroStack = parsed.effectiveStackBb || parsed.heroStack || parsed.effectiveStack || parsed.stack || '';
    const villainPosition = parsed.villainPosition || parsed.villain || '';
    const streetLabel = parsed.street || '';
    const gameFormatLabel = parsed.gameFormat || '';

    const hasTableSignal = boardCards.length >= 3
        || heroCards.length >= 2
        || Boolean(potLabel)
        || Boolean(heroPosition && heroStack);
    if (!hasTableSignal) return null;

    const useFourColor = fourColor !== null ? Boolean(fourColor) : prefFourColor;
    const ariaParts = ['Poker Table Diagram'];
    if (gameFormatLabel) ariaParts.push(gameFormatLabel);
    if (streetLabel) ariaParts.push(streetLabel);
    if (heroPosition) ariaParts.push(`Hero ${heroPosition}`);
    if (heroStack) ariaParts.push(`${heroStack}`);
    if (villainPosition) ariaParts.push(`Vs ${villainPosition}`);
    if (potLabel) ariaParts.push(`Pot ${potLabel}`);
    if (boardCards.length > 0) {
        ariaParts.push(`Board ${boardCards.map((c) => `${c.rank} Of ${c.label}`).join(', ')}`);
    }
    if (heroCards.length > 0) {
        ariaParts.push(`Hero Hand ${heroCards.map((c) => `${c.rank} Of ${c.label}`).join(', ')}`);
    }
    const ariaLabel = ariaParts.join(' - ');

    const cardW = 26;
    const cardH = 36;
    const cardGap = 5;
    const boardTotalW = boardCards.length > 0
        ? (boardCards.length * cardW) + ((boardCards.length - 1) * cardGap)
        : 0;
    const boardStartX = 180 - (boardTotalW / 2);

    const heroCardW = heroCards.length > 2 ? 24 : 26;
    const heroCardH = heroCards.length > 2 ? 34 : 36;
    const heroCardGap = heroCards.length > 2 ? 4 : 5;
    const heroTotalW = heroCards.length > 0
        ? (heroCards.length * heroCardW) + ((heroCards.length - 1) * heroCardGap)
        : 0;
    const heroStartX = 180 - (heroTotalW / 2);

    const heroBadgeText = [heroPosition, heroStack].filter(Boolean).join(' | ');

    return (
        <span
            data-trivia-mini-table="true"
            data-deck-palette={useFourColor ? 'four-color' : 'two-color'}
            style={{
                display: 'block',
                width: '100%',
                maxWidth: '380px',
                margin: '8px auto 10px',
            }}
        >
            <svg
                viewBox="0 0 360 156"
                width="360"
                height="156"
                role="img"
                aria-label={ariaLabel}
                focusable="false"
                style={{
                    display: 'block',
                    width: '100%',
                    height: 'auto',
                }}
            >
                {/* Outer dark ink backdrop */}
                <rect x="0" y="0" width="360" height="156" rx="14" fill="#040d18" stroke="#445e77" strokeWidth="1.5" />

                {/* Casino table rail and dark felt oval */}
                <rect x="16" y="16" width="328" height="122" rx="61" fill="#445e77" />
                <rect x="22" y="22" width="316" height="110" rx="55" fill="#0a1829" stroke="#86daff" strokeWidth="1.2" strokeOpacity="0.45" />

                {/* Villain seat badge (top-center) */}
                {villainPosition ? (
                    <g transform="translate(180, 14)">
                        <rect x="-58" y="-10" width="116" height="20" rx="10" fill="#050607" stroke="#ff5b6e" strokeWidth="1.2" />
                        <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fill="#f2f7ff"
                            fontFamily="system-ui, -apple-system, sans-serif"
                            fontWeight="700"
                            fontSize="9.5"
                        >
                            {`Villain: ${String(villainPosition).slice(0, 14)}`}
                        </text>
                    </g>
                ) : null}

                {/* Pot pill */}
                {potLabel ? (
                    <g transform={`translate(180, ${boardCards.length > 0 ? 41 : 64})`}>
                        <rect x="-54" y="-10" width="108" height="20" rx="10" fill="#040d18" stroke="#86daff" strokeWidth="1.2" />
                        <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fill="#86daff"
                            fontFamily="system-ui, -apple-system, sans-serif"
                            fontWeight="800"
                            fontSize="10"
                        >
                            {/^pot\b/i.test(String(potLabel)) ? String(potLabel).slice(0, 18) : `Pot ${String(potLabel).slice(0, 14)}`}
                        </text>
                    </g>
                ) : null}

                {/* Community board cards */}
                {boardCards.length > 0 ? (
                    <g aria-hidden="true">
                        {boardCards.map((card, idx) => (
                            <MiniVectorCard
                                key={`board-${card.rank}-${card.suit}-${idx}`}
                                card={card}
                                x={boardStartX + idx * (cardW + cardGap)}
                                y={potLabel ? 56 : 48}
                                width={cardW}
                                height={cardH}
                                fourColor={useFourColor}
                            />
                        ))}
                    </g>
                ) : null}

                {/* Hero hole cards */}
                {heroCards.length > 0 ? (
                    <g aria-hidden="true">
                        {heroCards.map((card, idx) => (
                            <MiniVectorCard
                                key={`hero-${card.rank}-${card.suit}-${idx}`}
                                card={card}
                                x={heroStartX + idx * (heroCardW + heroCardGap)}
                                y={boardCards.length > 0 ? 98 : 82}
                                width={heroCardW}
                                height={heroCardH}
                                fourColor={useFourColor}
                            />
                        ))}
                    </g>
                ) : null}

                {/* Hero position + stack badge (bottom-center) */}
                {heroBadgeText ? (
                    <g transform="translate(180, 142)">
                        <rect x="-86" y="-10" width="172" height="20" rx="10" fill="#050607" stroke="#4ade80" strokeWidth="1.2" />
                        <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fill="#4ade80"
                            fontFamily="system-ui, -apple-system, sans-serif"
                            fontWeight="800"
                            fontSize="9.5"
                        >
                            {`Hero ${heroBadgeText}`.slice(0, 28)}
                        </text>
                    </g>
                ) : null}
            </svg>
        </span>
    );
}
