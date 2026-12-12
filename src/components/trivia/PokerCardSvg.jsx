/**
 * Crisp 4-color inline vector playing card renderer for Smarter.Poker Trivia.
 *
 * Uses pure SVG paths (exact 5:7 casino card ratio, viewBox 0 0 100 140) so
 * every card renders with razor-sharp edges at 1x, 2x, 3x, and 4x Retina DPI
 * at any size (mini, inline/hero, board, hole-card answers, and visual cards)
 * with zero bitmap blur, zero distortion, and 0ms network latency.
 */

import { useEffect, useState } from 'react';
import { isFourColorDeckEnabled, TRIVIA_PREFERENCES_EVENT, TRIVIA_RUNTIME_SETTINGS_KEY } from '../../hooks/useTriviaPreferenceRuntime';

const SUIT_STYLES_FOUR_COLOR = Object.freeze({
    spades:   { fill: '#111827', label: 'Spades' },
    hearts:   { fill: '#dc2626', label: 'Hearts' },
    diamonds: { fill: '#1d4ed8', label: 'Diamonds' },
    clubs:    { fill: '#15803d', label: 'Clubs' },
});

const SUIT_STYLES_TWO_COLOR = Object.freeze({
    spades:   { fill: '#111827', label: 'Spades' },
    hearts:   { fill: '#dc2626', label: 'Hearts' },
    diamonds: { fill: '#dc2626', label: 'Diamonds' },
    clubs:    { fill: '#111827', label: 'Clubs' },
});

function readDocumentFourColorPref() {
    if (typeof document !== 'undefined') {
        const attr = document.documentElement?.dataset?.triviaFourColorDeck;
        if (attr === 'false') return false;
        if (attr === 'true') return true;
    }
    return isFourColorDeckEnabled();
}

const SIZE_DIMS = Object.freeze({
    mini:  { width: 22, height: 31 },
    hero:  { width: 26, height: 36 },
    board: { width: 54, height: 76 },
    hole:  { width: 54, height: 76 },
});

function SuitPath({ suit, fill }) {
    if (suit === 'hearts') {
        return (
            <path
                d="M 0 -10 C -5 -18 -18 -14 -18 -3 C -18 7 -6 14 0 21 C 6 14 18 7 18 -3 C 18 -14 5 -18 0 -10 Z"
                fill={fill}
            />
        );
    }
    if (suit === 'diamonds') {
        return (
            <path
                d="M 0 -20 L 16 0 L 0 20 L -16 0 Z"
                fill={fill}
            />
        );
    }
    if (suit === 'clubs') {
        return (
            <g fill={fill}>
                <circle cx="0" cy="-10" r="8.2" />
                <circle cx="-9.2" cy="2.2" r="8.2" />
                <circle cx="9.2" cy="2.2" r="8.2" />
                <path d="M -3.4 4 L 3.4 4 L 6.2 19 L -6.2 19 Z" />
            </g>
        );
    }
    // Spades (default)
    return (
        <path
            d="M 0 -20 C -6 -12 -18 -4 -18 5 C -18 12 -12 15 -6 13 C -4 12 -2.5 10.5 -1.8 9.2 L -5.5 20 L 5.5 20 L 1.8 9.2 C 2.5 10.5 4 12 6 13 C 12 15 18 12 18 5 C 18 -4 6 -12 0 -20 Z"
            fill={fill}
        />
    );
}

export default function PokerCardSvg({
    rank,
    suit = 'spades',
    size = 'hero',
    className = '',
    title,
    fourColor = null,
}) {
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

    const useFourColor = fourColor !== null ? Boolean(fourColor) : prefFourColor;
    const palette = useFourColor ? SUIT_STYLES_FOUR_COLOR : SUIT_STYLES_TWO_COLOR;
    const suitKey = palette[suit] ? suit : 'spades';
    const suitCfg = palette[suitKey];
    const dims = SIZE_DIMS[size] || SIZE_DIMS.hero;
    const displayRank = rank === 'T' ? '10' : String(rank || '').toUpperCase();
    const isTen = displayRank === '10';
    const ariaLabel = title || `${displayRank} Of ${suitCfg.label}`;

    return (
        <svg
            className={`trivia-card-img trivia-card-img--${size}${className ? ` ${className}` : ''}`}
            data-deck-palette={useFourColor ? 'four-color' : 'two-color'}
            viewBox="0 0 100 140"
            width={dims.width}
            height={dims.height}
            role="img"
            aria-label={ariaLabel}
            focusable="false"
        >
            {/* Crisp ivory-white casino card face */}
            <rect
                x="1.5"
                y="1.5"
                width="97"
                height="137"
                rx="10"
                ry="10"
                fill="#ffffff"
                stroke="#0a1829"
                strokeWidth="3"
            />
            <rect
                x="4.5"
                y="4.5"
                width="91"
                height="131"
                rx="7.5"
                ry="7.5"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="1.2"
            />

            {/* Top-left crisp corner rank */}
            <text
                x={isTen ? '10' : '12'}
                y="34"
                fill={suitCfg.fill}
                fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
                fontWeight="900"
                fontSize={isTen ? '28' : '32'}
                letterSpacing={isTen ? '-2.2' : '-0.5'}
            >
                {displayRank}
            </text>

            {/* Top-left corner suit pip */}
            <g transform="translate(22, 52) scale(0.55)">
                <SuitPath suit={suitKey} fill={suitCfg.fill} />
            </g>

            {/* Bold lower-center primary suit pip for instant 50ms readability */}
            <g transform="translate(56, 94) scale(1.42)">
                <SuitPath suit={suitKey} fill={suitCfg.fill} />
            </g>
        </svg>
    );
}
