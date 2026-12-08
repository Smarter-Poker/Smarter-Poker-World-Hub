/**
 * Card.tsx
 * =========
 * Playing card component using Smarter.Poker's CUSTOM-BUILT card deck.
 * 
 * Uses the 52 hand-designed PNG images at /public/cards/
 * Uploaded Jan 22, 2026 — commit 67ad8744
 * 
 * Card backs from /public/images/card-backs/ (black, blue, red, white)
 * 
 * Image format: /cards/{suit}_{rank}.png
 *   Suits: clubs, diamonds, hearts, spades
 *   Ranks: 2, 3, 4, 5, 6, 7, 8, 9, 10, j, q, k, a
 *   Optimized: /cards/optimized/{suit}_{rank}.png
 * 
 * Native card dimensions: 150 x 210 px
 *
 * @author Smarter.Poker Engineering
 */

import React from 'react';
import { motion } from 'framer-motion';

// ============================================================================
// TYPES
// ============================================================================

type Suit = 'h' | 'd' | 's' | 'c';
type Rank = 'A' | 'K' | 'Q' | 'J' | 'T' | '9' | '8' | '7' | '6' | '5' | '4' | '3' | '2';

interface CardProps {
    rank?: Rank | string;
    suit?: Suit | string;
    faceDown?: boolean;
    size?: 'tiny' | 'small' | 'medium' | 'large' | 'xlarge' | 'responsive';
    animate?: 'none' | 'flip' | 'slide' | 'deal';
    delay?: number;
    highlighted?: boolean;
    dimmed?: boolean;
    onClick?: () => void;
    cardBack?: 'black' | 'blue' | 'red' | 'white';
    cardBackUrl?: string;
    fourColorDeck?: boolean;
    colorBlind?: boolean;
    deckStyle?: '2color' | '4color' | 'colorblind';
    optimized?: boolean;
    className?: string;
    style?: React.CSSProperties;
}

// ============================================================================
// CONSTANTS — CUSTOM DECK ASSET MAPPING
// ============================================================================

/** Map single-char suit codes to the filename suit word */
const SUIT_TO_FILENAME: Record<string, string> = {
    h: 'hearts',
    d: 'diamonds',
    s: 'spades',
    c: 'clubs',
    hearts: 'hearts',
    diamonds: 'diamonds',
    spades: 'spades',
    clubs: 'clubs',
};

/** Map rank characters to the filename rank */
const RANK_TO_FILENAME: Record<string, string> = {
    'A': 'a',
    'K': 'k',
    'Q': 'q',
    'J': 'j',
    'T': '10',
    '10': '10',
    '9': '9',
    '8': '8',
    '7': '7',
    '6': '6',
    '5': '5',
    '4': '4',
    '3': '3',
    '2': '2',
};

/** Card sizes — maintain 150:210 aspect ratio (5:7) */
const SIZES = {
    tiny: { width: 36, height: 50 },
    small: { width: 50, height: 70 },
    medium: { width: 75, height: 105 },
    large: { width: 100, height: 140 },
    xlarge: { width: 150, height: 210 },
    responsive: { width: 75, height: 105 }, // base size, CSS max-width:100% handles scaling
};

// ============================================================================
// ASSET PATH HELPERS
// ============================================================================

/**
 * Get the image path for a card face.
 * @example getCardImagePath('A', 'h') → '/cards/hearts_a.png'
 * @example getCardImagePath('T', 's') → '/cards/spades_10.png'
 */
function getCardImagePath(rank: string, suit: string, optimized: boolean = false): string {
    const suitName = SUIT_TO_FILENAME[suit] || SUIT_TO_FILENAME[suit.toLowerCase()] || 'hearts';
    const rankName = RANK_TO_FILENAME[rank] || RANK_TO_FILENAME[rank.toUpperCase()] || rank.toLowerCase();
    const dir = optimized ? '/cards/optimized' : '/cards';
    return `${dir}/${suitName}_${rankName}.png`;
}

/**
 * Get the image path for a card back.
 * @example getCardBackPath('blue') → '/images/card-backs/blue.jpg'
 */
function getCardBackPath(color: string = 'blue'): string {
    const validColors = ['black', 'blue', 'red', 'white'];
    const safeColor = validColors.includes(color) ? color : 'blue';
    return `/images/card-backs/${safeColor}.jpg`;
}

/**
 * Convert engine card integer (0-51) to rank + suit for image lookup.
 * Engine format: card = rank * 4 + suit
 *   rank: 0=2, 1=3, ..., 8=T, 9=J, 10=Q, 11=K, 12=A
 *   suit: 0=c, 1=d, 2=h, 3=s
 */
const ENGINE_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const ENGINE_SUITS = ['c', 'd', 'h', 's'];

export function cardIntToProps(cardInt: number): { rank: string; suit: string } {
    const rankIdx = Math.floor(cardInt / 4);
    const suitIdx = cardInt % 4;
    return {
        rank: ENGINE_RANKS[rankIdx] || 'A',
        suit: ENGINE_SUITS[suitIdx] || 'h',
    };
}


// ============================================================================
// ANIMATIONS
// ============================================================================

const animations = {
    none: {
        initial: {},
        animate: {},
        transition: { duration: 0 },
    },
    flip: {
        initial: { rotateY: 180, opacity: 0 },
        animate: { rotateY: 0, opacity: 1 },
        transition: { duration: 0.4, ease: 'easeOut' as const },
    },
    slide: {
        initial: { x: -100, opacity: 0 },
        animate: { x: 0, opacity: 1 },
        transition: { duration: 0.3, ease: 'easeOut' as const },
    },
    deal: {
        initial: { y: -50, opacity: 0, scale: 0.8 },
        animate: { y: 0, opacity: 1, scale: 1 },
        transition: { duration: 0.3, ease: 'easeOut' as const },
    },
};

/** #SMARTERDESIGN Color-Vision-Deficiency (CVD) safe palette + geometric suit badges */
export const COLORBLIND_SUIT_META: Record<
    string,
    { fg: string; bg: string; symbol: string; badge: 'S' | 'H' | 'D' | 'C'; label: string; badgeRadius: number }
> = {
    spades: { fg: '#0F172A', bg: '#E2E8F0', symbol: '♠', badge: 'S', label: 'Spades', badgeRadius: 4 },
    hearts: { fg: '#B91C1C', bg: '#FEE2E2', symbol: '♥', badge: 'H', label: 'Hearts', badgeRadius: 8 },
    diamonds: { fg: '#1D4ED8', bg: '#BFDBFE', symbol: '♦', badge: 'D', label: 'Diamonds', badgeRadius: 2 },
    clubs: { fg: '#0F766E', bg: '#CCFBF1', symbol: '♣', badge: 'C', label: 'Clubs', badgeRadius: 4 },
};

// ============================================================================
// CARD COMPONENT — CUSTOM PNG DECK + CVD-SAFE MODE
// ============================================================================

const Card: React.FC<CardProps> = ({
    rank = 'A',
    suit = 'h',
    faceDown = false,
    size = 'medium',
    animate = 'none',
    delay = 0,
    highlighted = false,
    dimmed = false,
    onClick,
    cardBack = 'blue',
    cardBackUrl,
    fourColorDeck = false,
    colorBlind = false,
    deckStyle,
    optimized = false,
    className = '',
    style: customStyle,
}) => {
    const dims = SIZES[size] || SIZES.medium;
    const anim = animations[animate] || animations.none;
    const [failedBackUrl, setFailedBackUrl] = React.useState<string | null>(null);

    const useCustomBack = Boolean(faceDown && cardBackUrl && failedBackUrl !== cardBackUrl);
    const fallbackBackSrc = getCardBackPath(cardBack);

    const normalizedSuit = (SUIT_TO_FILENAME[suit] || SUIT_TO_FILENAME[String(suit).toLowerCase()] || 'spades').toLowerCase();
    const isColorBlind = !faceDown && (Boolean(colorBlind) || deckStyle === 'colorblind');
    const isFourColor = !faceDown && !isColorBlind && (Boolean(fourColorDeck) || deckStyle === '4color');
    const resolvedDeckStyle: '2color' | '4color' | 'colorblind' = isColorBlind
        ? 'colorblind'
        : isFourColor
            ? '4color'
            : '2color';

    const cbSuit = COLORBLIND_SUIT_META[normalizedSuit] || COLORBLIND_SUIT_META.spades;
    const rankUpper = String(rank || 'A').toUpperCase();
    const rankDisplay = rankUpper === 'T' ? '10' : rankUpper;
    const clampedRadius = Math.min(8, Math.max(4, Math.round(dims.width * 0.08)));

    // Build the image source (only used when not in zero-network colorblind face mode)
    const imageSrc = faceDown
        ? (useCustomBack ? (cardBackUrl as string) : fallbackBackSrc)
        : getCardImagePath(rank, suit, optimized);

    const fourColorSuit =
        isFourColor && (normalizedSuit === 'diamonds' || normalizedSuit === 'clubs')
            ? normalizedSuit
            : null;
    const fourColorAccent = fourColorSuit === 'diamonds' ? '#38BDF8' : fourColorSuit === 'clubs' ? '#4ADE80' : null;
    const badgeSize = dims.width <= 40 ? 14 : dims.width <= 56 ? 16 : 20;

    const accessibleLabel = faceDown
        ? 'Card (face down)'
        : isColorBlind
            ? `${rankDisplay} of ${cbSuit.label} [${cbSuit.badge}]`
            : `${rankDisplay} of ${SUIT_TO_FILENAME[suit] || suit}`;

    const containerStyle: React.CSSProperties = {
        width: dims.width,
        height: dims.height,
        borderRadius: clampedRadius,
        overflow: 'hidden',
        position: 'relative',
        cursor: onClick ? 'pointer' : 'default',
        background: isColorBlind ? '#FFFFFF' : undefined,
        border: isColorBlind ? `2px solid ${cbSuit.fg}` : undefined,
        boxSizing: 'border-box',
        boxShadow: highlighted
            ? '0 4px 20px rgba(86, 216, 255, 0.5), 0 0 0 3px #56d8ff'
            : fourColorAccent
                ? `0 2px 8px rgba(0, 0, 0, 0.3), inset 0 0 0 2px ${fourColorAccent}`
                : '0 2px 8px rgba(0, 0, 0, 0.3)',
        opacity: dimmed ? 0.4 : 1,
        ...customStyle,
    };

    const rankFontPx = Math.max(12, Math.round(dims.height * 0.27));
    const pipFontPx = Math.max(12, Math.round(dims.height * 0.22));
    const badgeFontPx = dims.width <= 40 ? 10 : 12;

    return (
        <motion.div
            style={containerStyle}
            className={className}
            onClick={onClick}
            onKeyDown={(event) => {
                if (onClick && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onClick();
                }
            }}
            role={onClick ? 'button' : 'img'}
            tabIndex={onClick ? 0 : undefined}
            aria-label={accessibleLabel}
            data-deck-style={faceDown ? undefined : resolvedDeckStyle}
            data-suit-badge={isColorBlind ? cbSuit.badge : undefined}
            initial={anim.initial}
            animate={anim.animate}
            transition={{ ...anim.transition, delay }}
            whileHover={onClick ? { scale: 1.05, y: -5 } : {}}
        >
            {isColorBlind ? (
                <div
                    style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: dims.height <= 56 ? 2 : 4,
                        padding: 3,
                        background: '#FFFFFF',
                        color: cbSuit.fg,
                        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
                        userSelect: 'none',
                        pointerEvents: 'none',
                    }}
                >
                    <span style={{ fontSize: rankFontPx, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.03em' }}>
                        {rankDisplay}
                    </span>
                    <span
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 3,
                            lineHeight: 1,
                        }}
                    >
                        <span aria-hidden="true" style={{ fontSize: pipFontPx, fontWeight: 900, lineHeight: 1 }}>
                            {cbSuit.symbol}
                        </span>
                        <span
                            data-suit-badge={cbSuit.badge}
                            style={{
                                fontSize: badgeFontPx,
                                fontWeight: 900,
                                lineHeight: 1,
                                padding: dims.width <= 40 ? '1px 3px' : '2px 5px',
                                borderRadius: cbSuit.badgeRadius,
                                backgroundColor: cbSuit.bg,
                                border: `1.5px solid ${cbSuit.fg}`,
                                color: cbSuit.fg,
                            }}
                        >
                            {cbSuit.badge}
                        </span>
                    </span>
                </div>
            ) : (
                <>
                    <img
                        src={imageSrc}
                        alt={accessibleLabel}
                        width={dims.width}
                        height={dims.height}
                        onError={
                            useCustomBack && cardBackUrl
                                ? () => setFailedBackUrl(cardBackUrl)
                                : undefined
                        }
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            pointerEvents: 'none',
                            userSelect: 'none',
                        } as React.CSSProperties}
                        draggable={false}
                        loading="lazy"
                    />
                    {fourColorAccent && (
                        <>
                            <div
                                aria-hidden="true"
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    border: `2px solid ${fourColorAccent}`,
                                    borderRadius: clampedRadius,
                                    pointerEvents: 'none',
                                }}
                            />
                            <span
                                aria-hidden="true"
                                data-four-color-suit={fourColorSuit}
                                style={{
                                    position: 'absolute',
                                    right: 2,
                                    bottom: 2,
                                    width: badgeSize,
                                    height: badgeSize,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: 'rgba(11, 18, 32, 0.92)',
                                    border: `1px solid ${fourColorAccent}`,
                                    borderRadius: 3,
                                    pointerEvents: 'none',
                                }}
                            >
                                {fourColorSuit === 'diamonds' ? (
                                    <svg
                                        width={Math.max(8, badgeSize - 6)}
                                        height={Math.max(8, badgeSize - 6)}
                                        viewBox="0 0 16 16"
                                        fill="#38BDF8"
                                    >
                                        <polygon points="8,1 14,8 8,15 2,8" />
                                    </svg>
                                ) : (
                                    <svg
                                        width={Math.max(8, badgeSize - 6)}
                                        height={Math.max(8, badgeSize - 6)}
                                        viewBox="0 0 16 16"
                                        fill="#4ADE80"
                                    >
                                        <circle cx="8" cy="4.6" r="3" />
                                        <circle cx="4.6" cy="9.2" r="3" />
                                        <circle cx="11.4" cy="9.2" r="3" />
                                        <polygon points="8,8 6,15 10,15" />
                                    </svg>
                                )}
                            </span>
                        </>
                    )}
                </>
            )}
        </motion.div>
    );
};

// ============================================================================
// CARD GROUP COMPONENT
// ============================================================================

interface CardGroupProps {
    cards: Array<{ rank: string; suit: string }>;
    size?: 'tiny' | 'small' | 'medium' | 'large' | 'xlarge';
    spacing?: number;
    animate?: 'none' | 'deal';
    stagger?: number;
    cardBack?: 'black' | 'blue' | 'red' | 'white';
    fourColorDeck?: boolean;
    colorBlind?: boolean;
    deckStyle?: '2color' | '4color' | 'colorblind';
}

export const CardGroup: React.FC<CardGroupProps> = ({
    cards,
    size = 'medium',
    spacing = -20,
    animate = 'deal',
    stagger = 0.1,
    cardBack = 'blue',
    fourColorDeck = false,
    colorBlind = false,
    deckStyle,
}) => {
    return (
        <div style={{ display: 'flex', marginLeft: -spacing }}>
            {cards.map((card, idx) => (
                <div key={idx} style={{ marginLeft: spacing, zIndex: idx }}>
                    <Card
                        rank={card.rank as Rank}
                        suit={card.suit as Suit}
                        size={size}
                        animate={animate}
                        delay={idx * stagger}
                        cardBack={cardBack}
                        fourColorDeck={fourColorDeck}
                        colorBlind={colorBlind}
                        deckStyle={deckStyle}
                    />
                </div>
            ))}
        </div>
    );
};

// ============================================================================
// CARD FROM ENGINE INTEGER
// ============================================================================

interface EngineCardProps extends Omit<CardProps, 'rank' | 'suit'> {
    /** Card integer from the poker engine (0-51), or null for face-down */
    cardInt: number | null;
}

export const EngineCard: React.FC<EngineCardProps> = ({ cardInt, ...props }) => {
    if (cardInt === null || cardInt === undefined) {
        return <Card {...props} faceDown={true} />;
    }
    const { rank, suit } = cardIntToProps(cardInt);
    return <Card rank={rank} suit={suit} {...props} />;
};

// ============================================================================
// PRELOAD HELPER — Call when player sits at table
// ============================================================================


// ============================================================================
// HELPER: Parse cards from string
// ============================================================================

export const parseCards = (cardString: string): Array<{ rank: string; suit: string }> => {
    const cards: Array<{ rank: string; suit: string }> = [];
    const cleanStr = cardString
        .replace(/\s+/g, '')
        .replace(/♥/g, 'h')
        .replace(/♦/g, 'd')
        .replace(/♠/g, 's')
        .replace(/♣/g, 'c');

    for (let i = 0; i < cleanStr.length - 1; i += 2) {
        cards.push({
            rank: cleanStr[i].toUpperCase(),
            suit: cleanStr[i + 1].toLowerCase(),
        });
    }

    return cards;
};

// ============================================================================
// EXPORTS
// ============================================================================

export { getCardImagePath, getCardBackPath, SIZES, SUIT_TO_FILENAME, RANK_TO_FILENAME };
export default Card;
