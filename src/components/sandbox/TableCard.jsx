/**
 * TableCard: the Club Arena playing card face used by every World Hub table
 * surface, and the WinningCardsContext that highlights a winning five.
 *
 * It lives in its own module so a page that only draws cards (a Poker Academy
 * lesson, an exam board) does not have to download the whole interactive
 * SandboxPokerTable, its seat geometry, its theme catalog and framer-motion to
 * do it. SandboxPokerTable re-exports both names, so existing imports from
 * './SandboxPokerTable' keep working unchanged.
 */
import React, { useEffect, useState } from 'react';
import { resolveArenaCardUrl } from '../../lib/clubArenaCardUrl.js';

// ═══════════════════════════════════════════════════════════════════════════
// CLUB ARENA 4-COLOR / 2-COLOR PLAYING CARD COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

const SUIT_MAP = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const RANK_MAP = {
    'A': 'a', '2': '2', '3': '3', '4': '4', '5': '5',
    '6': '6', '7': '7', '8': '8', '9': '9', 'T': '10',
    'J': 'j', 'Q': 'q', 'K': 'k',
};

const FOUR_COLOR_SUIT = { s: '#111827', h: '#C81E2B', d: '#0F52BA', c: '#16794B' };
const TWO_COLOR_SUIT = { s: '#111827', h: '#C81E2B', d: '#C81E2B', c: '#111827' };
const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };

export const COLORBLIND_SUIT = Object.freeze({
    s: Object.freeze({ color: '#0F172A', bg: '#E2E8F0', symbol: '♠', badge: 'S' }),
    h: Object.freeze({ color: '#DC2626', bg: '#FECACA', symbol: '♥', badge: 'H' }),
    d: Object.freeze({ color: '#1D4ED8', bg: '#BFDBFE', symbol: '♦', badge: 'D' }),
    c: Object.freeze({ color: '#0D9488', bg: '#CCFBF1', symbol: '♣', badge: 'C' }),
});

export const WinningCardsContext = React.createContext(null);

export function TableCard({ card, style = {}, deckStyle = '4color' }) {
    // Tier 0: Club Arena 4-color WebP deck (/hub/club-arena/cards/4color/...) or 2-color (/cards/...)
    // Tier 1: World Hub bundled PNG deck (/cards/...)
    // Tier 2: Crisp typography fallback
    const [fallbackTier, setFallbackTier] = useState(0);
    const raw = typeof card === 'string' ? card.trim() : '';
    const winningCards = React.useContext(WinningCardsContext);
    const winning = winningCards?.includes(raw);
    const activeDeckStyle =
        deckStyle === 'colorblind' ? 'colorblind' : deckStyle === '2color' ? '2color' : '4color';

    useEffect(() => { setFallbackTier(0); }, [raw, activeDeckStyle]);

    if (!raw) return null;

    const rankChar = raw.slice(0, -1).toUpperCase().replace(/^10$/, 'T');
    const suitChar = raw[raw.length - 1]?.toLowerCase();
    const suitName = SUIT_MAP[suitChar];
    const rankName = RANK_MAP[rankChar];
    const cbSuit = COLORBLIND_SUIT[suitChar] || COLORBLIND_SUIT.s;
    const suitPalette = activeDeckStyle === '2color' ? TWO_COLOR_SUIT : FOUR_COLOR_SUIT;
    const suitColor =
        activeDeckStyle === 'colorblind' ? cbSuit.color : (suitPalette[suitChar] || '#111827');
    const rankDisplay = rankChar === 'T' ? '10' : rankChar || '?';

    const wrapperStyle = {
        width: 45, height: 63,
        background: '#FFFFFF', borderRadius: 6,
        boxShadow: '0 6px 14px rgba(0,0,0,0.62), 0 1px 3px rgba(0,0,0,0.48)',
        overflow: 'hidden',
        border:
            activeDeckStyle === 'colorblind'
                ? `2px solid ${suitColor}`
                : '1px solid rgba(15, 23, 42, 0.24)',
        boxSizing: 'border-box',
        ...style,
        ...(winningCards && (winning ? { outline: '3px solid #b3e8ff', outlineOffset: 1 } : { opacity: 0.42 })),
    };

    if (activeDeckStyle === 'colorblind') {
        const h = Number(wrapperStyle.height) || 63;
        return (
            <span
                style={{
                    ...wrapperStyle,
                    background: '#FFFFFF',
                    border: `2px solid ${suitColor}`,
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    padding: 2,
                    color: suitColor,
                    fontWeight: 900,
                    lineHeight: 1,
                    fontFamily: "'Inter',-apple-system,sans-serif",
                }}
                aria-label={raw}
                data-arena-card={raw}
                data-winning-card={winning}
                data-deck-style="colorblind"
            >
                <span style={{ fontSize: Math.max(12, Math.round(h * 0.28)), fontWeight: 900, lineHeight: 1 }}>
                    {rankDisplay}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 2, lineHeight: 1 }}>
                    <span aria-hidden="true" style={{ fontSize: Math.max(12, Math.round(h * 0.24)), lineHeight: 1 }}>
                        {cbSuit.symbol}
                    </span>
                    <span
                        data-suit-badge={cbSuit.badge}
                        style={{
                            fontSize: 12,
                            fontWeight: 900,
                            lineHeight: 1,
                            padding: '1px 3px',
                            borderRadius: suitChar === 'd' ? 2 : 4,
                            background: cbSuit.bg,
                            border: `1px solid ${suitColor}`,
                            color: suitColor,
                        }}
                    >
                        {cbSuit.badge}
                    </span>
                </span>
            </span>
        );
    }

    const maxImageTier = activeDeckStyle === '2color' ? 1 : 2;
    const primaryUrl = resolveArenaCardUrl(suitName, rankName, activeDeckStyle);
    const showTextFallback = fallbackTier >= maxImageTier || !suitName || !rankName || !primaryUrl;

    if (showTextFallback) {
        const h = Number(wrapperStyle.height) || 63;
        return (
            <span style={{
                ...wrapperStyle,
                display: 'inline-flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                color: suitColor,
                fontWeight: 900, lineHeight: 1,
                fontFamily: "'Inter',-apple-system,sans-serif",
            }} aria-label={raw} data-arena-card={raw} data-winning-card={winning} data-deck-style={activeDeckStyle}>
                <span style={{ fontSize: Math.max(12, Math.round(h * 0.34)) }}>{rankDisplay}</span>
                <span style={{ fontSize: Math.max(12, Math.round(h * 0.28)) }}>{SUIT_SYMBOL[suitChar] || '?'}</span>
            </span>
        );
    }

    const imagePath = fallbackTier === 0
        ? primaryUrl
        : `/cards/${suitName}_${rankName}.png`;
    return (
        <span style={{ ...wrapperStyle, display: 'inline-block' }} data-arena-card={raw} data-winning-card={winning} data-deck-style={activeDeckStyle}>
            <img
                src={imagePath}
                alt={raw}
                style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    background: '#ffffff',
                    display: 'block',
                    imageRendering: 'auto',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'translateZ(0)',
                }}
                onError={() => setFallbackTier((prev) => prev + 1)}
                decoding="async"
            />
        </span>
    );
}
