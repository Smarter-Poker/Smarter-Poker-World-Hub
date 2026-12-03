/**
 * SandboxPokerTable · 1:1 Club Arena / Poker Arena Table Clone (v5.0)
 * ═══════════════════════════════════════════════════════════════════════════
 * Mirrors Club Arena's live TablePage / SeatSlot / PotDisplay / DealerButton /
 * ActionPanel architecture verbatim:
 *  - Authentic Club Arena room backdrop (`clubArenaTheme.backgroundLayers`)
 *  - Authentic Club Arena 605:1000 oval table skin (`skin_classic_green.png`
 *    or player's locked Club Arena table theme)
 *  - Club Arena measured seat-ring coordinates (2-max through 6-max, board
 *    band completely clear of side seats)
 *  - Club Arena stacked seat pods (circular metallic-ringed avatar on top,
 *    overlapping into a dark translucent frosted nameplate pill below)
 *  - Multi-Seat Turn Engine with glowing active turn ring, floating action
 *    badges, folded dimming, tap-seat editor hook, and actor selector bar
 *  - Multi-Card Hero (2, 4, 5, 6 cards for NLH/PLO4/PLO5/PLO6) and face-up
 *    Showdown Villain Hole Cards
 *  - Club Arena 4-color WebP deck (`/hub/club-arena/cards/4color/*.webp`) and
 *    classic 2-color PNG deck (`/cards/*.png`) with crisp typography fallback
 *  - Club Arena frosted Pot capsule ABOVE the board, Pot Odds & MDF felt HUD
 *    below the board, Dealer Button (`D`) ON THE FELT, and animated per-seat
 *    street bet chips
 *  - Authentic Club Arena 3-button 3D beveled Action Panel + sizing presets +
 *    Bet Slider with `- / +` stepper + PLO Pot-Limit Max Pot enforcement
 *  - Clean `readOnly` mode for 1:1 Club Arena Hand Replayer embedding
 */
import React, { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, Pencil, X as XIcon, Check, Minus, Plus, Sparkles } from 'lucide-react';
import { T, F, R, Z, usePrefersReducedMotion } from './paTokens';
import {
    formatStakeAmount,
    describeBetSizingPlain,
} from '../../lib/sandbox/handEvaluatorSimple.mjs';
import {
    getClubArenaTheme,
    onClubArenaThemeChange,
    resolveArenaSkinUrl,
    resolveArenaBackgroundLayers,
    resolveArenaCardBackUrl,
    resolveArenaCardUrl,
    resolveArenaDealerButton,
    ARENA_BACKGROUND_SIZE,
    ARENA_BACKGROUND_REPEAT,
    ARENA_BACKDROP_COLOR,
} from '../../lib/clubArenaTheme';

/* ═══════════════════════════════════════════════════════════════════════
   LONG PRESS · with movement cancellation + pending feedback
   ═══════════════════════════════════════════════════════════════════════ */
const MOVE_TOLERANCE = 10;

function useLongPress(callback, { onClick, ms = 500, enabled = true } = {}) {
    const timerRef = useRef(null);
    const firedRef = useRef(false);
    const originRef = useRef(null);
    const [pressing, setPressing] = useState(false);

    const clear = useCallback(() => {
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
        originRef.current = null;
        setPressing(false);
    }, []);

    useEffect(() => clear, [clear]);

    const start = useCallback((x, y) => {
        if (!enabled) return;
        firedRef.current = false;
        originRef.current = { x, y };
        setPressing(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            firedRef.current = true;
            setPressing(false);
            try { navigator.vibrate?.(20); } catch (_e) { /* haptic optional */ }
            callback?.();
        }, ms);
    }, [callback, ms, enabled, clear]);

    const move = useCallback((x, y) => {
        const o = originRef.current;
        if (!o) return;
        if (Math.abs(x - o.x) > MOVE_TOLERANCE || Math.abs(y - o.y) > MOVE_TOLERANCE) clear();
    }, [clear]);

    const handleClick = useCallback((e) => {
        if (firedRef.current) {
            firedRef.current = false;
            e?.preventDefault?.();
            e?.stopPropagation?.();
            return;
        }
        onClick?.(e);
    }, [onClick]);

    const props = {
        onTouchStart: (e) => { const t = e.touches?.[0]; if (t) start(t.clientX, t.clientY); },
        onTouchMove: (e) => { const t = e.touches?.[0]; if (t) move(t.clientX, t.clientY); },
        onTouchEnd: clear,
        onTouchCancel: clear,
        onMouseDown: (e) => start(e.clientX, e.clientY),
        onMouseMove: (e) => move(e.clientX, e.clientY),
        onMouseUp: clear,
        onMouseLeave: clear,
        onClick: handleClick,
        onContextMenu: (e) => e?.preventDefault?.(),
    };

    return { props, pressing };
}

const NO_SELECT = {
    userSelect: 'none', WebkitUserSelect: 'none',
    WebkitTouchCallout: 'none', touchAction: 'pan-y',
};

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

export function TableCard({ card, style = {}, deckStyle = '4color' }) {
    // Tier 0: Club Arena 4-color WebP deck (/hub/club-arena/cards/4color/...) or 2-color (/cards/...)
    // Tier 1: World Hub bundled PNG deck (/cards/...)
    // Tier 2: Crisp typography fallback
    const [fallbackTier, setFallbackTier] = useState(0);
    const raw = typeof card === 'string' ? card.trim() : '';

    useEffect(() => { setFallbackTier(0); }, [raw, deckStyle]);

    if (!raw) return null;

    const rankChar = raw[0]?.toUpperCase();
    const suitChar = raw[raw.length - 1]?.toLowerCase();
    const suitName = SUIT_MAP[suitChar];
    const rankName = RANK_MAP[rankChar];
    const suitPalette = deckStyle === '2color' ? TWO_COLOR_SUIT : FOUR_COLOR_SUIT;
    const suitColor = suitPalette[suitChar] || '#111827';
    const maxImageTier = deckStyle === '2color' ? 1 : 2;
    const showTextFallback = fallbackTier >= maxImageTier || !suitName || !rankName;

    const wrapperStyle = {
        width: 45, height: 63,
        background: '#ffffff', borderRadius: 6,
        boxShadow: '0 6px 14px rgba(0,0,0,0.62), 0 1px 3px rgba(0,0,0,0.48)',
        overflow: 'hidden', border: '1px solid rgba(15, 23, 42, 0.24)',
        boxSizing: 'border-box',
        ...style,
    };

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
            }} aria-label={raw} data-arena-card={raw}>
                <span style={{ fontSize: Math.max(12, Math.round(h * 0.34)) }}>{rankChar || '?'}</span>
                <span style={{ fontSize: Math.max(12, Math.round(h * 0.28)) }}>{SUIT_SYMBOL[suitChar] || '?'}</span>
            </span>
        );
    }

    const imagePath = fallbackTier === 0
        ? (resolveArenaCardUrl(suitName, rankName, deckStyle) || `/hub/club-arena/cards/4color/${suitName}_${rankName}.webp`)
        : `/cards/${suitName}_${rankName}.png`;
    return (
        <span style={{ ...wrapperStyle, display: 'inline-block' }} data-arena-card={raw}>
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

function ArenaCardBackFan({ cardBackUrl, w = 22, h = 31, side = 'right', count = 2 }) {
    const [useFallback, setUseFallback] = useState(false);
    useEffect(() => { setUseFallback(false); }, [cardBackUrl]);
    const src = useFallback ? '/cards/back.webp' : (cardBackUrl || resolveArenaCardBackUrl());
    const cardCount = Math.max(2, Math.min(4, count));
    const cardStyle = (rot, ml) => ({
        width: w, height: h, borderRadius: 3, overflow: 'hidden',
        border: '1px solid rgba(201, 223, 240, 0.45)',
        boxShadow: '0 3px 7px rgba(0, 0, 0, 0.72)',
        transform: `rotate(${rot}deg)`,
        marginLeft: ml,
        background: '#0b1e3b',
        flexShrink: 0,
    });
    return (
        <span
            aria-hidden="true"
            style={{
                position: 'absolute',
                top: 4,
                ...(side === 'left' ? { right: 'calc(100% - 6px)' } : { left: 'calc(100% - 6px)' }),
                display: 'inline-flex',
                alignItems: 'center',
                pointerEvents: 'none',
                zIndex: 1,
            }}
        >
            {Array.from({ length: cardCount }).map((_, idx) => {
                const spread = cardCount === 2 ? [-9, 9] : [-12, -4, 4, 12];
                const rot = spread[idx] ?? 0;
                const ml = idx === 0 ? 0 : -Math.round(w * (cardCount > 2 ? 0.58 : 0.42));
                return (
                    <span key={idx} style={cardStyle(rot, ml)}>
                        <img
                            src={src}
                            alt=""
                            style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                                imageRendering: 'auto',
                                WebkitBackfaceVisibility: 'hidden',
                            }}
                            onError={() => { if (!useFallback) setUseFallback(true); }}
                            decoding="async"
                        />
                    </span>
                );
            })}
        </span>
    );
}

function VillainShowdownFan({ cards, w = 26, h = 36, side = 'right', deckStyle = '4color' }) {
    const overlap = cards.length > 2 ? -Math.round(w * 0.45) : -Math.round(w * 0.28);
    return (
        <span
            data-arena-villain-cards="true"
            style={{
                position: 'absolute',
                top: 0,
                ...(side === 'left' ? { right: 'calc(100% + 2px)' } : { left: 'calc(100% + 2px)' }),
                display: 'inline-flex',
                alignItems: 'center',
                pointerEvents: 'none',
                zIndex: 4,
            }}
        >
            {cards.map((c, idx) => (
                <span key={`${c}-${idx}`} style={{ marginLeft: idx === 0 ? 0 : overlap, zIndex: idx + 1 }}>
                    <TableCard card={c} deckStyle={deckStyle} style={{ width: w, height: h, borderRadius: 4 }} />
                </span>
            ))}
        </span>
    );
}

function ArenaChipStackIcon({ size = 16 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
            <ellipse cx="12" cy="18" rx="9" ry="3.6" fill="#0c55c0" stroke="#86daff" strokeWidth="1.2" />
            <ellipse cx="12" cy="14" rx="9" ry="3.6" fill="#1981ec" stroke="#b3eaff" strokeWidth="1.2" />
            <ellipse cx="12" cy="10" rx="9" ry="3.6" fill="#1587f8" stroke="#ffffff" strokeWidth="1.3" />
            <ellipse cx="12" cy="10" rx="4.5" ry="1.8" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1" strokeDasharray="2 2" />
        </svg>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// CLUB ARENA SEAT RING GEOMETRY (mirrors club-arena tableSeatGeometry.ts)
// Hero at slot 0 (bottom-center on the rail), villains distributed on the
// rail completely clear of the community board band (y: 38..54%).
// ═══════════════════════════════════════════════════════════════════════════
const ARENA_SEAT_RINGS = {
    2: [
        { x: 50, y: 86, dealer: { x: 35, y: 74 }, chip: { x: 50, y: 72 }, cardSide: 'right' },
        { x: 50, y: 12, dealer: { x: 64, y: 23 }, chip: { x: 50, y: 24 }, cardSide: 'right' },
    ],
    3: [
        { x: 50, y: 86, dealer: { x: 35, y: 74 }, chip: { x: 50, y: 72 }, cardSide: 'right' },
        { x: 17, y: 23, dealer: { x: 30, y: 31 }, chip: { x: 31, y: 28 }, cardSide: 'right' },
        { x: 83, y: 23, dealer: { x: 70, y: 31 }, chip: { x: 69, y: 28 }, cardSide: 'left' },
    ],
    4: [
        { x: 50, y: 86, dealer: { x: 35, y: 74 }, chip: { x: 50, y: 72 }, cardSide: 'right' },
        { x: 14, y: 67, dealer: { x: 29, y: 64 }, chip: { x: 32, y: 64 }, cardSide: 'right' },
        { x: 50, y: 12, dealer: { x: 64, y: 23 }, chip: { x: 50, y: 24 }, cardSide: 'right' },
        { x: 86, y: 67, dealer: { x: 71, y: 64 }, chip: { x: 68, y: 64 }, cardSide: 'left' },
    ],
    5: [
        { x: 50, y: 86, dealer: { x: 35, y: 74 }, chip: { x: 50, y: 72 }, cardSide: 'right' },
        { x: 14, y: 68, dealer: { x: 29, y: 65 }, chip: { x: 32, y: 65 }, cardSide: 'right' },
        { x: 22, y: 18, dealer: { x: 34, y: 27 }, chip: { x: 35, y: 25 }, cardSide: 'right' },
        { x: 78, y: 18, dealer: { x: 66, y: 27 }, chip: { x: 65, y: 25 }, cardSide: 'left' },
        { x: 86, y: 68, dealer: { x: 71, y: 65 }, chip: { x: 68, y: 65 }, cardSide: 'left' },
    ],
    6: [
        { x: 50, y: 86, dealer: { x: 35, y: 74 }, chip: { x: 50, y: 72 }, cardSide: 'right' },
        { x: 14, y: 68, dealer: { x: 29, y: 65 }, chip: { x: 32, y: 65 }, cardSide: 'right' },
        { x: 14, y: 24, dealer: { x: 29, y: 31 }, chip: { x: 31, y: 29 }, cardSide: 'right' },
        { x: 50, y: 12, dealer: { x: 64, y: 23 }, chip: { x: 50, y: 24 }, cardSide: 'right' },
        { x: 86, y: 24, dealer: { x: 71, y: 31 }, chip: { x: 69, y: 29 }, cardSide: 'left' },
        { x: 86, y: 68, dealer: { x: 71, y: 65 }, chip: { x: 68, y: 65 }, cardSide: 'left' },
    ],
};

// Club Arena tableSeatGeometry.ts uses a tight skin frame. Project those
// measured rail coordinates into this room's inset skin and seat-safe area.
const FULL_RING_COORDINATES = {
    7: [[50, 100], [8, 67], [8, 25], [27, 6], [73, 6], [92, 25], [92, 67]],
    8: [[50, 100], [10.5, 82.5], [8, 58], [8, 25], [50, 5], [92, 25], [92, 58], [89.5, 82.5]],
    9: [[50, 100], [10.5, 82.5], [8, 58], [8, 25], [27, 6], [73, 6], [92, 25], [92, 58], [89.5, 82.5]],
};

function getArenaSeatRing(maxSeats) {
    const count = Math.max(2, Math.min(9, maxSeats));
    if (ARENA_SEAT_RINGS[count]) return ARENA_SEAT_RINGS[count];
    return FULL_RING_COORDINATES[count].map(([railX, railY]) => {
        const x = 50 + (railX - 50) * 0.85;
        const y = 12 + (railY - 5) * 74 / 95;
        return {
            x, y,
            chip: { x: x + (50 - x) * 0.35, y: y + (49 - y) * 0.31 },
            dealer: { x: x === 50 ? x - 14 : x + (50 - x) * 0.28, y: y + (49 - y) * 0.22 },
            cardSide: x > 50 ? 'left' : 'right',
        };
    });
}

function actionBadgeTone(label) {
    const clean = String(label || '').toLowerCase();
    if (clean.includes('fold')) {
        return { bg: 'linear-gradient(180deg, #b91c1c, #7f1d1d)', border: '#fca5a5', color: '#ffffff' };
    }
    if (clean.includes('all-in') || clean.includes('allin') || clean.includes('max')) {
        return { bg: 'linear-gradient(180deg, #0e7490, #164e63)', border: '#67e8f9', color: '#ffffff' };
    }
    if (clean.includes('raise') || clean.includes('bet')) {
        return { bg: 'linear-gradient(180deg, #15803d, #14532d)', border: '#86efac', color: '#ffffff' };
    }
    return { bg: 'linear-gradient(180deg, #0c55c0, #07377e)', border: '#83deff', color: '#ffffff' };
}

function isSeatKeyMatch(seatKey, targetKey, totalVillains) {
    if (!seatKey || !targetKey) return false;
    if (seatKey === targetKey) return true;
    if (totalVillains <= 1 && ((seatKey === 'villain_0' && targetKey === 'villain') || (seatKey === 'villain' && targetKey === 'villain_0'))) {
        return true;
    }
    return false;
}

function lookupSeatMap(mapObj, seatKey, totalVillains) {
    if (!mapObj) return undefined;
    if (mapObj instanceof Set) {
        if (mapObj.has(seatKey)) return true;
        if (totalVillains <= 1 && seatKey === 'villain_0' && mapObj.has('villain')) return true;
        return false;
    }
    if (Object.prototype.hasOwnProperty.call(mapObj, seatKey)) return mapObj[seatKey];
    if (totalVillains <= 1 && seatKey === 'villain_0' && Object.prototype.hasOwnProperty.call(mapObj, 'villain')) {
        return mapObj.villain;
    }
    return undefined;
}

// ═══════════════════════════════════════════════════════════════════════════
// CARD SUBCOMPONENTS
// ═══════════════════════════════════════════════════════════════════════════

function DeleteBadge({ size, onRemove, label }) {
    return (
        <button
            type="button"
            data-no-swipe="true"
            aria-label={label}
            onClick={(e) => { e.stopPropagation(); onRemove?.(); }}
            style={{
                position: 'absolute', top: -18, right: -18, zIndex: 4,
                width: Math.max(44, size), height: Math.max(44, size), borderRadius: '50%',
                background: T.danger, border: '2px solid #020609', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', padding: 0, touchAction: 'manipulation',
                boxShadow: '0 2px 6px rgba(0,0,0,0.5)',
            }}
        >
            <XIcon size={12} strokeWidth={3} aria-hidden="true" />
        </button>
    );
}

function PressRing({ visible, reduce }) {
    if (!visible || reduce) return null;
    return (
        <span
            aria-hidden="true"
            style={{
                position: 'absolute', inset: -3, borderRadius: R.sm, pointerEvents: 'none',
                border: `2px solid ${T.accent}`, boxShadow: `0 0 12px ${T.accent}`,
                animation: 'paCardHold 0.5s linear forwards',
            }}
        />
    );
}

function BoardCardItem({ card, i, onRemove, onTap, w, h, editMode, reduce, deckStyle, readOnly }) {
    const handleRemove = useCallback(() => { if (!readOnly) onRemove?.(i); }, [onRemove, i, readOnly]);
    const handleTap = useCallback(() => { if (!readOnly) onTap?.(); }, [onTap, readOnly]);
    const { props: lp, pressing } = useLongPress(handleRemove, { onClick: handleTap, enabled: !readOnly && !editMode });
    return (
        <motion.div
            {...(readOnly ? {} : lp)}
            data-no-swipe="true"
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            aria-label={readOnly ? `Board Card ${card}` : `Board Card ${card}. Tap To Change, Long Press Or Use Delete To Remove.`}
            onKeyDown={readOnly ? undefined : (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTap(); }
                if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); handleRemove(); }
            }}
            initial={reduce ? false : { y: -14, opacity: 0, scale: 0.65 }}
            animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1, scale: 1 }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 200, damping: 16, delay: i * 0.05 }}
            style={{ position: 'relative', cursor: readOnly ? 'default' : 'pointer', ...NO_SELECT }}
        >
            <TableCard card={card} deckStyle={deckStyle} style={{ width: w, height: h }} />
            {!readOnly && <PressRing visible={pressing} reduce={reduce} />}
            {!readOnly && editMode && <DeleteBadge size={22} onRemove={handleRemove} label={`Remove Board Card ${card}`} />}
        </motion.div>
    );
}

function HeroCardItem({ card, i, totalCards, onRemove, onTap, w, h, editMode, reduce, deckStyle, readOnly }) {
    const handleRemove = useCallback(() => { if (!readOnly) onRemove?.(i); }, [onRemove, i, readOnly]);
    const handleTap = useCallback(() => { if (!readOnly) onTap?.(); }, [onTap, readOnly]);
    const { props: lp, pressing } = useLongPress(handleRemove, { onClick: handleTap, enabled: !readOnly && !editMode });
    // Club Arena SeatSlot.css: clean lined-up overlapping row, tighter for 4-6 card Omaha hands
    const overlapRatio = totalCards >= 5 ? 0.48 : totalCards >= 4 ? 0.42 : 0.28;
    const overlapMargin = i > 0 ? -Math.round(w * overlapRatio) : 0;
    return (
        <motion.div
            {...(readOnly ? {} : lp)}
            data-no-swipe="true"
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            aria-label={readOnly ? `Hero Card ${card}` : `Your Card ${card}. Tap To Change, Long Press Or Use Delete To Remove.`}
            onKeyDown={readOnly ? undefined : (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTap(); }
                if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); handleRemove(); }
            }}
            initial={reduce ? false : { y: 14, opacity: 0, scale: 0.85 }}
            animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1, scale: 1 }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 18, delay: 0.08 + i * 0.06 }}
            style={{
                position: 'relative',
                marginLeft: overlapMargin,
                cursor: readOnly ? 'default' : 'pointer',
                zIndex: i + 1,
                ...NO_SELECT,
            }}
        >
            <TableCard card={card} deckStyle={deckStyle} style={{ width: w, height: h }} />
            {!readOnly && <PressRing visible={pressing} reduce={reduce} />}
            {!readOnly && editMode && <DeleteBadge size={22} onRemove={handleRemove} label={`Remove Your Card ${card}`} />}
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// STATIC TABLE ASSETS
// ═══════════════════════════════════════════════════════════════════════════

const SANDBOX_AVATARS = [
    '/avatars/table/free_fox.webp',       // Hero
    '/avatars/table/free_shark.webp',
    '/avatars/table/free_ninja.webp',
    '/avatars/table/free_viking.webp',
    '/avatars/table/free_lion.webp',
    '/avatars/table/free_owl.webp',
];

const BASE_WIDTH = 360;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const roundHalf = (v) => Math.round(v * 2) / 2;

const SIMPLE_ARCHETYPE_LABELS = {
    'gto neutral': 'Typical Player',
    nit: 'Very Tight',
    tag: 'Tight Solid',
    lag: 'Loose Aggressive',
    fish: 'Loose Player',
    'calling station': 'Calls A Lot',
    maniac: 'Very Aggressive',
};

function formatArchetypeDisplay(name, simpleMode) {
    const raw = String(name || 'GTO Neutral');
    if (!simpleMode) return raw;
    return SIMPLE_ARCHETYPE_LABELS[raw.trim().toLowerCase()] || raw;
}

const EMPTY_SEAT_RAIL_SPOT = {
    0: { x: 50, y: 12 },
    1: { x: 85, y: 24 },
    2: { x: 50, y: 12 },
    3: { x: 16, y: 24 },
    4: { x: 50, y: 12 },
};

// ═══════════════════════════════════════════════════════════════════════════
// MAIN CLUB ARENA POKER TABLE COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

export default function SandboxPokerTable({
    heroCards = [],
    communityCards = [],
    pot = 0,
    heroPosition = 'BTN',
    dealerPosition = 'BTN',
    heroStack = 100,
    villains = [],
    street = 'flop',
    tableSkinId = null,
    roomBgId = null,
    cardBackId = null,
    dealerButtonId = null,
    deckStyle = '4color',
    themePreviewOverride = false,
    variant = 'nlh',
    activeActorKey = null,
    seatActions = null,
    foldedSeats = null,
    potOdds = null,
    mdf = null,
    villainHoleCards = null,
    boardTexture,
    equity,
    equityLabel = null,
    spr = null,
    streetBets = null,
    facingBet = 0,
    onQuickAction = null,
    actionsDisabled = false,
    showTextureBadge = false,
    showDealHint = false,
    onTapHeroCards,
    onTapBoard,
    onTapSeat = null,
    onSelectActor = null,
    onReset,
    onRemoveHeroCard,
    onRemoveBoardCard,
    onSwipeLeft,
    onSwipeRight,
    readOnly = false,
    diagramOnly = false,
    renderSeatLabel = null,
    selectedBetPreset = null,
    onSelectBetPreset = null,
    stakesDisplay = 'bb',
    simpleMode = false,
    onTapPot = null,
    onTapHeroStack = null,
    onAddVillainSeat = null,
    onSimulateVillain = null,
    showCoachMarks = false,
    onDismissCoachMarks = null,
}) {
    const reduce = usePrefersReducedMotion();
    const rootRef = useRef(null);
    const [tw, setTw] = useState(BASE_WIDTH);
    const [editMode, setEditMode] = useState(false);
    const [internalBetPct, setInternalBetPct] = useState(0.5);
    const [sliderBetSize, setSliderBetSize] = useState(null);

    const activeBetPct = selectedBetPreset != null ? selectedBetPreset : internalBetPct;
    const setActiveBetPct = useCallback((next) => {
        setSliderBetSize(null);
        setInternalBetPct(next);
        onSelectBetPreset?.(next);
    }, [onSelectBetPreset]);

    // Sync slider reset when external preset changes (e.g. desktop hotkeys 1-5)
    useEffect(() => {
        if (selectedBetPreset != null) setSliderBetSize(null);
    }, [selectedBetPreset]);

    // Club Arena theme lock-in: mirrors player's live Club Arena table look.
    const [arenaTheme, setArenaTheme] = useState(null);
    useEffect(() => {
        setArenaTheme(getClubArenaTheme());
        return onClubArenaThemeChange(setArenaTheme);
    }, []);

    // Width-driven proportional scaling (mirrors Club Arena --table-w ratios)
    useEffect(() => {
        const node = rootRef.current;
        if (!node || typeof window === 'undefined') return undefined;
        const apply = (w) => { if (w > 0) setTw(Math.round(w)); };
        apply(node.getBoundingClientRect().width);
        if (typeof ResizeObserver === 'undefined') {
            const onResize = () => apply(node.getBoundingClientRect().width);
            window.addEventListener('resize', onResize);
            return () => window.removeEventListener('resize', onResize);
        }
        const ro = new ResizeObserver((entries) => {
            const w = entries?.[0]?.contentRect?.width;
            if (w) apply(w);
        });
        ro.observe(node);
        return () => ro.disconnect();
    }, []);

    const u = tw / BASE_WIDTH;
    const isPlo = variant === 'plo4' || variant === 'plo5' || variant === 'plo6';
    const expectedHeroCardCount = variant === 'plo6' ? 6 : variant === 'plo5' ? 5 : variant === 'plo4' ? 4 : 2;
    const heroCardScale = heroCards.length >= 5 ? 0.72 : heroCards.length >= 4 ? 0.80 : 1;

    // Club Arena ratios: villain avatar ~15.8% of table width, hero ~17.5%, board cards fit 5 across felt
    const fullRing = (villains?.length || 0) > 5;
    const villainAvatarSize = Math.round(fullRing ? clamp(38 * u, 30, 44) : clamp(54 * u, 42, 66));
    const seatPlateWidth = (isHero) => Math.round(fullRing && !isHero
        ? clamp(65 * u, 56, 78)
        : clamp(isHero ? 96 * u : 90 * u, 82, 114));
    const heroAvatarSize = Math.round(clamp(62 * u, 48, 76));
    const boardW = Math.round(clamp(38 * u, 30, 44));
    const boardH = Math.round(boardW * 1.4);
    const heroW = Math.round(clamp(50 * u * heroCardScale, 32, 62));
    const heroH = Math.round(heroW * 1.4);

    const villainList = villains || [];
    const totalSeats = 1 + villainList.length;
    const maxSeats = Math.max(totalSeats, 2);
    const seatRing = useMemo(() => getArenaSeatRing(maxSeats), [maxSeats]);

    const seatArr = useMemo(() => [
        {
            key: 'hero',
            name: heroPosition,
            displayName: `You · ${heroPosition}`,
            stack: Number(heroStack) || 0,
            isHero: true,
            folded: Boolean(lookupSeatMap(foldedSeats, 'hero', villainList.length)),
        },
        ...villainList.map((v, i) => ({
            key: `villain_${i}`,
            villainIndex: i,
            name: v.position || `V${i + 1}`,
            displayName: v.displayName || v.position || `V${i + 1}`,
            isOpen: Boolean(v.isOpen),
            stack: v.stack != null && Number.isFinite(Number(v.stack)) ? Number(v.stack) : 100,
            archetype: v.archetype?.name || 'GTO Neutral',
            isHero: false,
            folded: Boolean(v.folded || lookupSeatMap(foldedSeats, `villain_${i}`, villainList.length)),
        })),
    ], [heroPosition, heroStack, villainList, foldedSeats]);

    const streetLabel = String(street || 'flop');
    const potValue = Number(pot) || 0;
    const equityValue = Number(equity);
    const hasEquity = equity != null && Number.isFinite(equityValue);

    // Swipe gesture handling
    const pointerStartRef = useRef(null);
    const handlePointerDown = useCallback((e) => {
        if (readOnly) return;
        if (e.pointerType === 'mouse' && e.button !== 0) { pointerStartRef.current = null; return; }
        if (e.target?.closest?.('[data-no-swipe]')) { pointerStartRef.current = null; return; }
        pointerStartRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_err) { /* capture unsupported */ }
    }, [readOnly]);
    const releaseCapture = useCallback((e) => {
        try {
            if (e?.pointerId != null && e.currentTarget?.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
            }
        } catch (_err) { /* noop */ }
    }, []);
    const handlePointerUp = useCallback((e) => {
        const start = pointerStartRef.current;
        pointerStartRef.current = null;
        releaseCapture(e);
        if (readOnly || !start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) {
            try { navigator.vibrate?.(10); } catch (_err) { /* haptic optional */ }
            if (dx < 0) onSwipeLeft?.();
            else onSwipeRight?.();
        }
    }, [readOnly, onSwipeLeft, onSwipeRight, releaseCapture]);
    const handlePointerCancel = useCallback((e) => { pointerStartRef.current = null; releaseCapture(e); }, [releaseCapture]);
    const handleLostCapture = useCallback(() => { pointerStartRef.current = null; }, []);

    const cornerBtn = (extra) => ({
        position: 'absolute', zIndex: Z.feltCards,
        width: 44, height: 44, borderRadius: '50%', padding: 0,
        background: 'radial-gradient(circle at 32% 28%, #263F58 0%, #0B1C2C 62%, #050E18 100%)',
        border: '2px solid rgba(174, 192, 208, 0.58)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 12px rgba(0,0,0,0.62)',
        color: '#E4EEF7', display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', WebkitBackdropFilter: 'blur(4px)', backdropFilter: 'blur(4px)',
        touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
        ...extra,
    });

    const hasAnyCard = heroCards.length > 0 || communityCards.length > 0;
    const honorArenaLock = Boolean(arenaTheme?.fromCache && !themePreviewOverride);
    const resolvedTableSkinUrl = honorArenaLock
        ? arenaTheme.feltUrl
        : resolveArenaSkinUrl(tableSkinId || arenaTheme?.tableId || 'classic_green', arenaTheme?.themeId);
    const resolvedRoomBg = honorArenaLock
        ? arenaTheme.backgroundLayers
        : resolveArenaBackgroundLayers(roomBgId || arenaTheme?.backgroundId || 'midnight');
    const resolvedCardBackUrl = honorArenaLock
        ? arenaTheme.cardBackUrl
        : resolveArenaCardBackUrl(cardBackId || arenaTheme?.cardsId || 'classic_blue');
    const resolvedDealerButton = honorArenaLock
        ? arenaTheme.dealerButton
        : resolveArenaDealerButton(dealerButtonId || arenaTheme?.buttonId, arenaTheme?.themeId);
    const dealerSeatIndex = seatArr.findIndex((s) => String(s.name || '').toUpperCase() === dealerPosition);
    const dealerSlot = dealerSeatIndex >= 0 ? seatRing[dealerSeatIndex] : diagramOnly ? null : seatRing[0];

    // Active acting seat & stack for Action Panel
    const activeSeat = seatArr.find((s) => isSeatKeyMatch(s.key, activeActorKey, villainList.length)) || seatArr[0];
    const effectiveActorStack = Math.max(1, Number(activeSeat?.stack) || Number(heroStack) || 100);

    // Quick Action sizing math + Pot-Limit Omaha cap
    const callAmount = Math.max(0, Math.round((Number(facingBet) || 0) * 10) / 10);
    const minBet = Math.min(effectiveActorStack, callAmount > 0 ? Math.max(roundHalf(callAmount * 2), 2) : 1);
    const ploPotMax = Math.max(minBet, roundHalf(3 * callAmount + potValue));
    const maxBet = isPlo ? Math.min(effectiveActorStack, ploPotMax) : effectiveActorStack;

    const presetRawBetSize = activeBetPct === 'allin'
        ? maxBet
        : Math.max(minBet, roundHalf(Math.max(potValue, 2) * Number(activeBetPct || 0.5)));
    const presetBetSize = clamp(presetRawBetSize, minBet, maxBet);
    const betSize = sliderBetSize != null ? clamp(roundHalf(sliderBetSize), minBet, maxBet) : presetBetSize;
    const isAllIn = !isPlo && (activeBetPct === 'allin' || betSize >= effectiveActorStack);
    const isMaxPot = isPlo && (activeBetPct === 'allin' || betSize >= maxBet);
    const betVerb = callAmount > 0 ? 'raise' : 'bet';

    const showPotOddsPill = callAmount > 0 && potOdds != null && Number.isFinite(Number(potOdds));
    const potDisplayText = formatStakeAmount(potValue, stakesDisplay);
    const callDisplayText = formatStakeAmount(callAmount, stakesDisplay);
    const betDisplayText = formatStakeAmount(betSize, stakesDisplay);
    const maxBetDisplayText = formatStakeAmount(maxBet, stakesDisplay);
    const canTapPot = !readOnly && typeof onTapPot === 'function';
    const canAddSeat = !readOnly && typeof onAddVillainSeat === 'function' && villainList.length < 5;
    const emptySeatSpot = canAddSeat ? (EMPTY_SEAT_RAIL_SPOT[villainList.length] || null) : null;
    const isVillainTurn = Boolean(activeSeat && !activeSeat.isHero);
    const showAutoPlayVillain = !readOnly && isVillainTurn && typeof onSimulateVillain === 'function';
    const betSizingHelperText = describeBetSizingPlain({
        betBb: betSize,
        potBb: potValue,
        facingBetBb: callAmount,
        stakesDisplay,
    });
    const liveStatusAnnouncement = `${streetLabel.charAt(0).toUpperCase() + streetLabel.slice(1)}, Pot ${potDisplayText}${activeActorKey && activeSeat ? `, Turn ${activeSeat.displayName}` : ''}${callAmount > 0 ? `, Facing ${callDisplayText}` : ''}${hasEquity ? `, Win Chance ${equityValue.toFixed(1)} Percent` : ''}`;

    const heroPodShiftLeft = heroCards.length >= 5 ? 36 : heroCards.length >= 4 ? 40 : null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
            {/* Accessible screen-reader live region for pot, street, and equity updates */}
            <div
                className="pa-vh"
                role="status"
                aria-live="polite"
                style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    padding: 0,
                    margin: -1,
                    overflow: 'hidden',
                    clip: 'rect(0, 0, 0, 0)',
                    whiteSpace: 'nowrap',
                    border: 0,
                }}
            >
                {diagramOnly ? '' : liveStatusAnnouncement}
            </div>

            {/* Prominent Top-Of-Table Quick Start Guide Banner (Non-Blocking Above Felt) */}
            {!readOnly && showCoachMarks && (
                <div
                    role="region"
                    aria-label="Start Here Quick Table Guide"
                    data-arena-coach-marks="true"
                    data-coach-position="top"
                    data-no-swipe="true"
                    style={{
                        padding: '11px 13px',
                        borderRadius: 12,
                        background: 'linear-gradient(135deg, #0c5c8c 0%, #0a4275 52%, #07335c 100%)',
                        border: '1.5px solid #56D8FF',
                        borderLeft: '4px solid #7CE8FF',
                        boxShadow: '0 0 22px rgba(86, 216, 255, 0.28), inset 0 1px 0 rgba(210, 244, 255, 0.36), 0 8px 20px rgba(0, 0, 0, 0.44)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                    }}
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 210px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span
                                data-start-here-badge="true"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    background: '#0EA5E9',
                                    border: '1px solid #BAE6FD',
                                    color: '#FFFFFF',
                                    fontSize: 12,
                                    fontWeight: 900,
                                    letterSpacing: '0.05em',
                                    textTransform: 'uppercase',
                                    lineHeight: 1.25,
                                    boxShadow: '0 0 10px rgba(56, 214, 255, 0.45)',
                                }}
                            >
                                Start Here
                            </span>
                            <span style={{ fontSize: 12, fontWeight: 800, color: '#D6F3FF', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                                Quick Start Guide
                            </span>
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.38 }}>
                            1. Tap Any Card To Change The Scenario · 2. Tap Bet Or Check · 3. Watch Your Win Chance Update
                        </span>
                    </div>
                    <button
                        type="button"
                        data-no-swipe="true"
                        onClick={() => onDismissCoachMarks?.()}
                        style={{
                            minHeight: 40,
                            padding: '0 15px',
                            borderRadius: 9,
                            border: '1.5px solid #BAE6FD',
                            background: 'linear-gradient(180deg, #22B8F6 0%, #0284C7 52%, #0369A1 100%)',
                            color: '#FFFFFF',
                            fontSize: 13,
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            touchAction: 'manipulation',
                            boxShadow: '0 2px 10px rgba(14, 165, 233, 0.42)',
                        }}
                    >
                        <span>Got It</span>
                    </button>
                </div>
            )}

            <div
                ref={rootRef}
                data-arena-table="true"
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onLostPointerCapture={handleLostCapture}
                style={{
                    position: 'relative',
                    width: '100%',
                    maxWidth: 'min(100%, 420px)',
                    margin: '0 auto',
                    aspectRatio: '605 / 960',
                    overflow: 'hidden',
                    zIndex: 0,
                    isolation: 'isolate',
                    touchAction: 'pan-y',
                    backgroundColor: ARENA_BACKDROP_COLOR,
                    backgroundImage: resolvedRoomBg,
                    backgroundSize: ARENA_BACKGROUND_SIZE,
                    backgroundRepeat: ARENA_BACKGROUND_REPEAT,
                    backgroundPosition: 'center',
                    borderRadius: R.lg,
                    border: '1px solid rgba(174, 192, 208, 0.34)',
                    boxShadow: 'inset 0 0 42px rgba(0, 0, 0, 0.72), 0 14px 32px rgba(0, 0, 0, 0.6)',
                }}
            >
                <style>{`
                    @keyframes paCardHold { from { transform: scale(1); opacity: .35 } to { transform: scale(1.06); opacity: 1 } }
                    @keyframes paTurnPulse {
                        0%, 100% { box-shadow: 0 0 0 2px rgba(77, 224, 165, 0.85), 0 0 18px rgba(86, 216, 255, 0.72); }
                        50% { box-shadow: 0 0 0 4px rgba(86, 216, 255, 0.95), 0 0 26px rgba(77, 224, 165, 0.9); }
                    }
                    @media (prefers-reduced-motion: reduce) {
                        @keyframes paCardHold { from { opacity: 1 } to { opacity: 1 } }
                        @keyframes paTurnPulse {
                            0%, 100% { box-shadow: 0 0 0 3px rgba(86, 216, 255, 0.9); }
                        }
                    }
                `}</style>

                {/* Authentic Club Arena 605:1000 wood & felt oval table skin (WebP primary, PNG fallback) */}
                <picture>
                    {resolvedTableSkinUrl.endsWith('.png') && (
                        <source srcSet={resolvedTableSkinUrl.replace(/\.png$/i, '.webp')} type="image/webp" />
                    )}
                    <img
                        src={resolvedTableSkinUrl}
                        alt=""
                        aria-hidden="true"
                        data-arena-table-skin="true"
                        style={{
                            position: 'absolute',
                            top: '5%',
                            left: '5.5%',
                            width: '89%',
                            height: '87%',
                            objectFit: 'contain',
                            pointerEvents: 'none',
                            zIndex: 0,
                            filter: 'drop-shadow(0 18px 28px rgba(0, 0, 0, 0.8))',
                        }}
                        loading="eager"
                        fetchpriority="high"
                        decoding="async"
                    />
                </picture>

                {/* Authentic Club Arena felt brand lettermark */}
                <div
                    aria-hidden="true"
                    style={{
                        position: 'absolute',
                        top: '36.5%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 1,
                        pointerEvents: 'none',
                        color: 'rgba(255, 255, 255, 0.14)',
                        fontSize: Math.max(12, Math.round(13 * u)),
                        fontWeight: 900,
                        letterSpacing: '0.24em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        fontFamily: "'Rajdhani', 'Roboto Condensed', 'Arial Narrow', Arial, sans-serif",
                    }}
                >
                    SMARTER.POKER
                </div>

                {/* Reset & Edit Corner Controls (44x44 metallic bezels, hidden in readOnly mode) */}
                {!readOnly && onReset && (
                    <button
                        type="button"
                        data-no-swipe="true"
                        onClick={() => { try { navigator.vibrate?.(10); } catch (_e) { /* noop */ } onReset(); }}
                        style={cornerBtn({ top: 8, right: 8 })}
                        aria-label="Reset Hand"
                    >
                        <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                )}

                {!readOnly && hasAnyCard && (onRemoveHeroCard || onRemoveBoardCard) && (
                    <button
                        type="button"
                        data-no-swipe="true"
                        onClick={() => { setEditMode((v) => !v); try { navigator.vibrate?.(10); } catch (_e) { /* noop */ } }}
                        aria-pressed={editMode}
                        aria-label={editMode ? 'Done Editing Cards' : 'Edit Cards'}
                        style={cornerBtn({
                            top: 8, left: 8,
                            color: editMode ? '#ffffff' : '#E4EEF7',
                            borderColor: editMode ? '#56D8FF' : 'rgba(174, 192, 208, 0.58)',
                            background: editMode
                                ? 'linear-gradient(180deg, #1981EC, #0C55C0 40%, #07377E 100%)'
                                : 'radial-gradient(circle at 32% 28%, #263F58 0%, #0B1C2C 62%, #050E18 100%)',
                        })}
                    >
                        {editMode
                            ? <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                            : <Pencil size={18} strokeWidth={2} aria-hidden="true" />}
                    </button>
                )}

                {showTextureBadge && boardTexture && (
                    <div style={{
                        position: 'absolute', top: '22%', left: '50%', transform: 'translateX(-50%)',
                        padding: '3px 8px', borderRadius: R.sm, fontSize: 12, fontWeight: 700, zIndex: Z.felt,
                        background: boardTexture.color || 'rgba(99,231,255,0.2)',
                        color: boardTexture.textColor || T.accent,
                        border: `1px solid ${boardTexture.textColor || T.accentPress}44`,
                        whiteSpace: 'nowrap', maxWidth: '86%', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                        {boardTexture.label}
                    </div>
                )}

                {/* Club Arena Pot Capsule positioned ABOVE the community cards (PotDisplay.css 1:1) */}
                {!diagramOnly && (<div
                    style={{
                        position: 'absolute',
                        top: streetBets && Object.values(streetBets).some((amount) => amount > 0) ? '35%' : '29.5%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        zIndex: Z.felt,
                        pointerEvents: canTapPot ? 'auto' : 'none',
                    }}
                >
                    {canTapPot ? (
                        <motion.button
                            key={`pot-${potValue.toFixed(1)}`}
                            type="button"
                            data-no-swipe="true"
                            data-arena-pot="true"
                            aria-label={`Edit Pot Size (${potDisplayText})`}
                            onClick={onTapPot}
                            initial={reduce ? false : { scale: 0.94 }}
                            animate={{ scale: 1 }}
                            transition={reduce ? { duration: 0 } : { duration: 0.18 }}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 7,
                                padding: '4px 14px',
                                minHeight: 34,
                                borderRadius: 999,
                                background: 'rgba(8, 12, 22, 0.86)',
                                border: '1px solid rgba(134, 218, 255, 0.5)',
                                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
                                WebkitBackdropFilter: 'blur(10px)',
                                backdropFilter: 'blur(10px)',
                                whiteSpace: 'nowrap',
                                cursor: 'pointer',
                                touchAction: 'manipulation',
                            }}
                        >
                            <ArenaChipStackIcon size={16} />
                            <span style={{
                                fontSize: 12, fontWeight: 800, color: '#83DEFF',
                                letterSpacing: '0.1em', textTransform: 'uppercase',
                            }}>
                                POT
                            </span>
                            <span style={{
                                fontSize: 15, fontWeight: 800, color: '#FFFFFF',
                                fontVariantNumeric: 'tabular-nums',
                                textShadow: '0 1px 3px rgba(0,0,0,0.75)',
                            }}>
                                {potDisplayText}
                            </span>
                        </motion.button>
                    ) : (
                        <motion.div
                            key={`pot-${potValue.toFixed(1)}`}
                            data-arena-pot="true"
                            initial={reduce ? false : { scale: 0.94 }}
                            animate={{ scale: 1 }}
                            transition={reduce ? { duration: 0 } : { duration: 0.18 }}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 7,
                                padding: '4px 14px',
                                borderRadius: 999,
                                background: 'rgba(8, 12, 22, 0.82)',
                                border: '1px solid rgba(174, 192, 208, 0.34)',
                                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
                                WebkitBackdropFilter: 'blur(10px)',
                                backdropFilter: 'blur(10px)',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            <ArenaChipStackIcon size={16} />
                            <span style={{
                                fontSize: 12, fontWeight: 800, color: '#83DEFF',
                                letterSpacing: '0.1em', textTransform: 'uppercase',
                            }}>
                                POT
                            </span>
                            <span style={{
                                fontSize: 15, fontWeight: 800, color: '#FFFFFF',
                                fontVariantNumeric: 'tabular-nums',
                                textShadow: '0 1px 3px rgba(0,0,0,0.75)',
                            }}>
                                {potDisplayText}
                            </span>
                        </motion.div>
                    )}
                </div>)}

                {/* Club Arena Community Board Lane centered at 45.5% across the felt */}
                {communityCards.length > 0 ? (
                    <div
                        data-arena-board="true"
                        style={{
                            position: 'absolute', top: '45.5%', left: '50%',
                            transform: 'translate(-50%, -50%)', display: 'flex', alignItems: 'center',
                            gap: Math.max(3, Math.round(4 * u)), zIndex: Z.felt,
                            maxWidth: '90%',
                        }}
                    >
                        {communityCards.map((cardVal, i) => (
                            <BoardCardItem
                                key={cardVal || i}
                                card={cardVal}
                                i={i}
                                onRemove={onRemoveBoardCard}
                                onTap={onTapBoard}
                                w={boardW} h={boardH}
                                editMode={editMode}
                                reduce={reduce}
                                deckStyle={deckStyle}
                                readOnly={readOnly}
                            />
                        ))}
                        {!readOnly && onTapBoard && communityCards.length < 5 && Array.from({ length: 5 - communityCards.length }).map((_, emptyIdx) => (
                            <button
                                key={`slot-${emptyIdx}`}
                                type="button"
                                data-no-swipe="true"
                                onClick={onTapBoard}
                                aria-label={`Deal ${communityCards.length + emptyIdx === 3 ? 'Turn' : 'River'} Card`}
                                style={{
                                    width: boardW, height: boardH, borderRadius: 6,
                                    border: '1.5px dashed rgba(255, 255, 255, 0.22)',
                                    background: 'rgba(4, 13, 24, 0.24)',
                                    color: 'rgba(214, 228, 240, 0.5)',
                                    fontSize: 12, fontWeight: 800,
                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                    cursor: 'pointer', padding: 0,
                                }}
                            >
                                +
                            </button>
                        ))}
                    </div>
                ) : (!readOnly && onTapBoard) ? (
                    <button
                        type="button"
                        data-no-swipe="true"
                        onClick={onTapBoard}
                        aria-label="Choose Board Cards"
                        style={{
                            position: 'absolute', top: '45.5%', left: '50%',
                            transform: 'translate(-50%, -50%)', display: 'flex',
                            gap: Math.max(3, Math.round(4 * u)), zIndex: Z.felt,
                            background: 'none', border: 'none', padding: 6, margin: -6,
                            cursor: 'pointer', touchAction: 'manipulation',
                            WebkitTapHighlightColor: 'transparent',
                        }}
                    >
                        {[0, 1, 2].map((i) => (
                            <span key={i} style={{
                                display: 'block', width: boardW, height: boardH, borderRadius: 6,
                                border: '1.5px dashed rgba(255,255,255,0.3)',
                                background: 'rgba(4,13,24,0.28)',
                            }} />
                        ))}
                    </button>
                ) : null}

                {/* Street / SPR / Equity + Pot Odds / MDF HUD capsule cleanly below the community board */}
                {!diagramOnly && (<div style={{
                    position: 'absolute', top: '57%', left: '50%',
                    transform: 'translate(-50%, -50%)', zIndex: 5, textAlign: 'center',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                    pointerEvents: 'none',
                }}>
                    <div style={{
                        display: 'inline-flex', alignItems: 'center', gap: 8,
                        padding: '3px 12px', borderRadius: 999,
                        background: 'rgba(6, 12, 22, 0.78)',
                        border: '1px solid rgba(174, 192, 208, 0.28)',
                        fontSize: 12, fontWeight: 800, color: '#DCE5EF',
                        textTransform: 'uppercase', letterSpacing: '0.08em',
                        whiteSpace: 'nowrap',
                    }}>
                        <span>{streetLabel.charAt(0).toUpperCase() + streetLabel.slice(1)}</span>
                        {!simpleMode && spr != null && Number.isFinite(Number(spr)) && (
                            <span style={{ color: '#86DAFF', fontVariantNumeric: 'tabular-nums' }}>
                                SPR {spr}
                            </span>
                        )}
                        {hasEquity && (
                            <span style={{
                                color: equityValue >= 50 ? T.success : equityValue < 35 ? T.danger : T.accent,
                                fontVariantNumeric: 'tabular-nums',
                            }}>
                                {simpleMode ? `${Math.round(equityValue)}% Win` : `${equityValue.toFixed(1)}% EQ`}
                            </span>
                        )}
                    </div>
                    {showPotOddsPill && (
                        <div
                            data-arena-pot-odds="true"
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '2px 10px', borderRadius: 999,
                                background: 'rgba(6, 20, 36, 0.88)',
                                border: '1px solid rgba(86, 216, 255, 0.45)',
                                fontSize: 12, fontWeight: 800, color: '#86DAFF',
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.55)',
                            }}
                        >
                            {simpleMode ? (
                                <span>{`Need ${Math.round(Number(potOdds))}% To Call`}</span>
                            ) : (
                                <>
                                    <span>Pot Odds {Number(potOdds).toFixed(1)}%</span>
                                    {mdf != null && Number.isFinite(Number(mdf)) && (
                                        <span>· MDF {Number(mdf).toFixed(1)}%</span>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                    {hasEquity && equityLabel && !showPotOddsPill && (
                        <div style={{
                            fontSize: 12, fontWeight: 600, color: 'rgba(214, 228, 240, 0.85)',
                            textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                            whiteSpace: 'nowrap',
                        }}>
                            {equityLabel}
                        </div>
                    )}
                </div>)}

                {/* Club Arena Dealer Button (`D`) ON THE FELT inboard of BTN seat */}
                {dealerSlot?.dealer && (
                    <span
                        aria-label="Dealer Button"
                        data-arena-dealer-button="true"
                        style={{
                            position: 'absolute',
                            top: `${dealerSlot.dealer.y}%`,
                            left: `${dealerSlot.dealer.x}%`,
                            transform: 'translate(-50%, -50%)',
                            zIndex: Z.felt,
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: resolvedDealerButton.bg,
                            color: resolvedDealerButton.color,
                            border: '2px solid rgba(10, 22, 36, 0.92)',
                            boxShadow: '0 4px 10px rgba(0, 0, 0, 0.75), inset 0 1px 1px rgba(255, 255, 255, 0.65)',
                            fontSize: 12,
                            fontWeight: 900,
                            lineHeight: 1,
                            pointerEvents: 'none',
                        }}
                    >
                        D
                    </span>
                )}

                {/* Per-Seat Street Bet Chip Pills ON THE FELT (animated) */}
                {streetBets && seatArr.slice(0, seatRing.length).map((seat, idx) => {
                    const betAmt = Number(lookupSeatMap(streetBets, seat.key, villainList.length) || 0);
                    const chipPos = seatRing[idx]?.chip;
                    if (!(betAmt > 0) || !chipPos) return null;
                    // Wager labels have variable width. On the upper side rails
                    // anchor their outer edge clear of the player's nameplate.
                    const upperSide = chipPos.y < 32 && seatRing[idx].x !== 50;
                    const leftSide = seatRing[idx].x < 50;
                    const chipLeft = upperSide
                        ? `calc(${seatRing[idx].x}% ${leftSide ? '+' : '-'} ${seatPlateWidth(seat.isHero) / 2 + 4}px)`
                        : `${chipPos.x}%`;
                    return (
                        <div
                            key={`bet-wrap-${seat.key}`}
                            style={{
                                position: 'absolute',
                                top: `${chipPos.y}%`,
                                left: chipLeft,
                                transform: upperSide ? `translate(${leftSide ? 0 : -100}%, -50%)` : 'translate(-50%, -50%)',
                                zIndex: Z.felt,
                                pointerEvents: 'none',
                            }}
                        >
                            <motion.div
                                key={`bet-${seat.key}-${betAmt}`}
                                data-arena-seat-bet={seat.key}
                                initial={reduce ? false : { opacity: 0, scale: 0.75, y: 6 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 20 }}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    background: 'rgba(8, 14, 26, 0.88)',
                                    border: '1px solid rgba(134, 218, 255, 0.48)',
                                    color: '#FFFFFF',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    fontVariantNumeric: 'tabular-nums',
                                    boxShadow: '0 2px 8px rgba(0,0,0,0.6)',
                                    whiteSpace: 'nowrap',
                                }}
                            >
                                <ArenaChipStackIcon size={13} />
                                <span>{formatStakeAmount(betAmt, stakesDisplay)}</span>
                            </motion.div>
                        </div>
                    );
                })}

                {/* Club Arena Stacked Seat Pods (Avatar ON TOP + Frosted Plate BELOW, 1:1 SeatSlot.css) */}
                {seatArr.slice(0, seatRing.length).map((seat, idx) => {
                    const slot = seatRing[idx];
                    if (seat.isOpen) return (
                        <span key={seat.key} data-arena-seat="open" style={{
                            position: 'absolute', left: `${slot.x}%`, top: `${slot.y}%`,
                            transform: 'translate(-50%, -50%)', padding: '4px 7px',
                            border: '1px solid #687b8e', borderRadius: 8,
                            background: '#101e2c', color: '#c5d4e3', fontSize: 12,
                        }}>Open Seat</span>
                    );
                    const avSize = seat.isHero ? heroAvatarSize : villainAvatarSize;
                    const plateMinW = seatPlateWidth(seat.isHero);
                    const isTurn = !seat.folded && isSeatKeyMatch(seat.key, activeActorKey, villainList.length);
                    const seatActionLabel = lookupSeatMap(seatActions, seat.key, villainList.length);
                    const badgeText = seat.folded ? 'FOLDED' : (seatActionLabel ? String(seatActionLabel).toUpperCase() : null);
                    const badgeStyle = badgeText ? actionBadgeTone(badgeText) : null;
                    const seatShowdownCards = !seat.isHero
                        ? (lookupSeatMap(villainHoleCards, seat.key, villainList.length) || [])
                        : [];
                    const hasShowdownCards = Array.isArray(seatShowdownCards) && seatShowdownCards.length >= 2;
                    const canTapVillain = !readOnly && !seat.isHero && typeof onTapSeat === 'function';
                    const seatLeftPct = seat.isHero && heroPodShiftLeft != null ? heroPodShiftLeft : slot.x;

                    return (
                        <div
                            key={`${seat.key}-${idx}`}
                            data-arena-seat={seat.isHero ? 'hero' : `villain-${idx}`}
                            data-arena-turn={isTurn ? 'true' : undefined}
                            data-arena-folded={seat.folded ? 'true' : undefined}
                            style={{
                                position: 'absolute',
                                top: `${slot.y}%`,
                                left: `${seatLeftPct}%`,
                                transform: 'translate(-50%, -50%)',
                                zIndex: seat.isHero ? Z.feltCards : (isTurn ? 15 : 12),
                                opacity: seat.folded ? 0.44 : 1,
                                transition: reduce ? 'none' : 'opacity 0.2s ease',
                            }}
                        >
                            <motion.div
                                initial={reduce ? false : { scale: 0.7, opacity: 0 }}
                                animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1 }}
                                transition={reduce ? { duration: 0 } : { delay: idx * 0.05 }}
                                role={canTapVillain ? 'button' : undefined}
                                tabIndex={canTapVillain ? 0 : undefined}
                                data-no-swipe={canTapVillain ? 'true' : undefined}
                                aria-label={canTapVillain ? `Edit ${seat.displayName} Seat, Range And Showdown Cards` : undefined}
                                onClick={canTapVillain ? () => onTapSeat(seat.key, seat.villainIndex) : undefined}
                                onKeyDown={canTapVillain ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        onTapSeat(seat.key, seat.villainIndex);
                                    }
                                } : undefined}
                                style={{
                                    position: 'relative',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    width: plateMinW,
                                    cursor: canTapVillain ? 'pointer' : 'default',
                                }}
                            >
                                {/* Villain cards: Showdown face-up cards OR Club Arena card backs tucked beside avatar */}
                                {!seat.isHero && (
                                    hasShowdownCards ? (
                                        <VillainShowdownFan
                                            cards={seatShowdownCards}
                                            w={Math.round(clamp(25 * u, 21, 30))}
                                            h={Math.round(clamp(35 * u, 29, 42))}
                                            side={slot.cardSide}
                                            deckStyle={deckStyle}
                                        />
                                    ) : (
                                        <ArenaCardBackFan
                                            cardBackUrl={resolvedCardBackUrl}
                                            w={Math.round(clamp(18 * u, 15, 22))}
                                            h={Math.round(clamp(25 * u, 21, 31))}
                                            side={slot.cardSide}
                                            count={isPlo ? 4 : 2}
                                        />
                                    )
                                )}

                                {/* Circular Avatar with Club Arena metallic ring + Active Turn Glow */}
                                <div style={{
                                    position: 'relative',
                                    width: avSize,
                                    height: avSize,
                                    borderRadius: '50%',
                                    overflow: 'hidden',
                                    zIndex: 2,
                                    marginBottom: -Math.max(5, Math.round(avSize * 0.1)),
                                    border: isTurn
                                        ? '3px solid #4DE0A5'
                                        : seat.isHero
                                            ? '3px solid #56D8FF'
                                            : '2.5px solid rgba(205, 222, 238, 0.52)',
                                    background: 'radial-gradient(circle at 35% 28%, #223b56, #081320)',
                                    boxShadow: isTurn
                                        ? '0 0 0 2px rgba(77, 224, 165, 0.85), 0 0 20px rgba(86, 216, 255, 0.78)'
                                        : seat.isHero
                                            ? '0 4px 16px rgba(0,0,0,0.72), 0 0 14px rgba(86,216,255,0.42)'
                                            : '0 4px 12px rgba(0,0,0,0.65), inset 0 1px 2px rgba(255,255,255,0.12)',
                                    animation: isTurn && !reduce ? 'paTurnPulse 1.8s ease-in-out infinite' : 'none',
                                }}>
                                    <img
                                        src={SANDBOX_AVATARS[idx % SANDBOX_AVATARS.length]}
                                        alt=""
                                        aria-hidden="true"
                                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                        onError={(e) => { e.target.style.display = 'none'; }}
                                        loading="lazy"
                                        decoding="async"
                                    />
                                </div>

                                {/* Overlapping Dark Frosted Nameplate Pill BELOW avatar (SeatSlot.css .seat__info) */}
                                {renderSeatLabel ? renderSeatLabel(idx) : (<div style={{
                                    position: 'relative',
                                    zIndex: 3,
                                    width: '100%',
                                    padding: '4px 6px 5px',
                                    borderRadius: 10,
                                    background: seat.isHero
                                        ? 'linear-gradient(180deg, rgba(16, 36, 58, 0.96) 0%, rgba(7, 15, 27, 0.98) 100%)'
                                        : 'linear-gradient(180deg, rgba(18, 26, 42, 0.94) 0%, rgba(9, 14, 24, 0.96) 100%)',
                                    border: isTurn
                                        ? '1.5px solid #4DE0A5'
                                        : seat.isHero
                                            ? '1.5px solid rgba(86, 216, 255, 0.72)'
                                            : '1.5px solid rgba(174, 192, 208, 0.34)',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.14)',
                                    WebkitBackdropFilter: 'blur(8px)',
                                    backdropFilter: 'blur(8px)',
                                    textAlign: 'center',
                                }}>
                                    <div style={{
                                        fontSize: 12, fontWeight: 700, lineHeight: 1.2,
                                        color: isTurn ? '#4DE0A5' : seat.isHero ? '#86DAFF' : '#F3F4F6',
                                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                    }}>
                                        {seat.displayName}
                                    </div>
                                    {!diagramOnly && (seat.isHero && !readOnly && typeof onTapHeroStack === 'function' ? (
                                        <button
                                            type="button"
                                            data-no-swipe="true"
                                            aria-label={`Edit Your Stack (${formatStakeAmount(seat.stack, stakesDisplay)})`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onTapHeroStack();
                                            }}
                                            style={{
                                                background: 'rgba(77, 224, 165, 0.12)',
                                                border: '1px solid rgba(77, 224, 165, 0.38)',
                                                borderRadius: 6,
                                                padding: '1px 6px',
                                                marginTop: 2,
                                                fontSize: 13,
                                                fontWeight: 800,
                                                lineHeight: 1.2,
                                                color: '#4DE0A5',
                                                fontVariantNumeric: 'tabular-nums',
                                                cursor: 'pointer',
                                                touchAction: 'manipulation',
                                            }}
                                        >
                                            <span>{formatStakeAmount(seat.stack, stakesDisplay)}</span>
                                        </button>
                                    ) : (
                                        <div style={{
                                            fontSize: 13, fontWeight: 800, lineHeight: 1.2, marginTop: 1,
                                            color: seat.isHero ? '#4DE0A5' : '#FFFFFF',
                                            fontVariantNumeric: 'tabular-nums',
                                        }}>
                                            {formatStakeAmount(seat.stack, stakesDisplay)}
                                        </div>
                                    ))}
                                    {!diagramOnly && !seat.isHero && seat.archetype && (
                                        <div style={{
                                            fontSize: 12, fontWeight: 600, lineHeight: 1.15, marginTop: 1,
                                            color: '#9EB4C8',
                                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                        }}>
                                            {formatArchetypeDisplay(seat.archetype, simpleMode)}
                                        </div>
                                    )}
                                    {badgeText && badgeStyle && (
                                        <div style={{ marginTop: 3, display: 'flex', justifyContent: 'center' }}>
                                            <span
                                                data-arena-seat-action={seat.key}
                                                style={{
                                                    display: 'inline-block',
                                                    padding: '1px 7px',
                                                    borderRadius: 999,
                                                    background: badgeStyle.bg,
                                                    border: `1px solid ${badgeStyle.border}`,
                                                    color: badgeStyle.color,
                                                    fontSize: 12,
                                                    fontWeight: 800,
                                                    letterSpacing: '0.04em',
                                                    whiteSpace: 'nowrap',
                                                    lineHeight: 1.25,
                                                }}
                                            >
                                                {badgeText}
                                            </span>
                                        </div>
                                    )}
                                </div>)}

                                {/* Club Arena Hero Hole Cards: directly to the RIGHT of Hero pod (supports 2, 4, 5, 6 cards) */}
                                {seat.isHero && (
                                    heroCards.length > 0 ? (
                                        <div
                                            data-arena-hero-cards="true"
                                            style={{
                                                position: 'absolute',
                                                left: 'calc(100% + 6px)',
                                                top: '50%',
                                                transform: 'translateY(-50%)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                zIndex: Z.feltCards,
                                            }}
                                        >
                                            {heroCards.map((cardVal, cIdx) => (
                                                <HeroCardItem
                                                    key={cardVal || cIdx}
                                                    card={cardVal}
                                                    i={cIdx}
                                                    totalCards={heroCards.length}
                                                    onRemove={onRemoveHeroCard}
                                                    onTap={onTapHeroCards}
                                                    w={heroW} h={heroH}
                                                    editMode={editMode}
                                                    reduce={reduce}
                                                    deckStyle={deckStyle}
                                                    readOnly={readOnly}
                                                />
                                            ))}
                                        </div>
                                    ) : (!readOnly && onTapHeroCards) ? (
                                        <button
                                            type="button"
                                            data-no-swipe="true"
                                            onClick={onTapHeroCards}
                                            aria-label="Choose Your Hole Cards"
                                            style={{
                                                position: 'absolute',
                                                left: 'calc(100% + 6px)',
                                                top: '50%',
                                                transform: 'translateY(-50%)',
                                                display: 'flex', gap: 4, zIndex: Z.feltCards,
                                                background: 'none', border: 'none', padding: 4, margin: -4,
                                                cursor: 'pointer', touchAction: 'manipulation',
                                                WebkitTapHighlightColor: 'transparent',
                                            }}
                                        >
                                            {Array.from({ length: Math.min(expectedHeroCardCount, 4) }).map((_, cIdx) => (
                                                <span key={cIdx} style={{
                                                    display: 'flex', width: heroW, height: heroH, borderRadius: 6,
                                                    border: '2px dashed rgba(99,231,255,0.52)',
                                                    background: 'rgba(99,231,255,0.08)',
                                                    alignItems: 'center', justifyContent: 'center',
                                                    fontSize: 13, color: '#86DAFF', fontWeight: 800,
                                                    marginLeft: cIdx > 0 && expectedHeroCardCount > 2 ? -Math.round(heroW * 0.35) : 0,
                                                }}>
                                                    ?
                                                </span>
                                            ))}
                                        </button>
                                    ) : null
                                )}
                            </motion.div>
                        </div>
                    );
                })}

                {/* Subtle + Seat button on an empty rail spot for direct on-table multiway editing */}
                {emptySeatSpot && (
                    <div
                        style={{
                            position: 'absolute',
                            top: `${emptySeatSpot.y}%`,
                            left: `${emptySeatSpot.x}%`,
                            transform: 'translate(-50%, -50%)',
                            zIndex: 11,
                        }}
                    >
                        <button
                            type="button"
                            data-no-swipe="true"
                            data-arena-add-seat="true"
                            aria-label="Add Opponent Seat"
                            onClick={() => onAddVillainSeat?.()}
                            style={{
                                minHeight: 34,
                                padding: '4px 10px',
                                borderRadius: 999,
                                background: 'rgba(8, 18, 32, 0.82)',
                                border: '1.5px dashed rgba(134, 218, 255, 0.55)',
                                color: '#86DAFF',
                                fontSize: 12,
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                boxShadow: '0 4px 10px rgba(0, 0, 0, 0.55)',
                                touchAction: 'manipulation',
                            }}
                        >
                            <span>+ Seat</span>
                        </button>
                    </div>
                )}

                {/* Subtle swipe deal hint tucked along bottom edge clear of Hero pod */}
                {!readOnly && showDealHint && (
                    <div style={{
                        position: 'absolute', bottom: 4, left: 10,
                        zIndex: 6, padding: '2px 8px', borderRadius: 999,
                        background: 'rgba(6, 13, 24, 0.72)',
                        border: '1px solid rgba(174, 192, 208, 0.24)',
                        color: '#9EB4C8', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                        pointerEvents: 'none',
                    }}>
                        Swipe To Deal
                    </div>
                )}
            </div>

            {/* Club Arena 3-Button Action Panel + Bet Slider + Actor Toggle (hidden in readOnly mode) */}
            {!readOnly && onQuickAction && (
                <div
                    data-arena-action-bar="true"
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        padding: '8px',
                        borderRadius: 12,
                        background: 'linear-gradient(180deg, #0d1a2a 0%, #050c16 100%)',
                        border: '3px solid transparent',
                        borderImage: "url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch",
                    }}
                >
                    {/* Actor Selector Header (Act For Hero Or Any Active Villain + 1-Tap Auto Play) */}
                    {(onSelectActor || showAutoPlayVillain) && (
                        <div
                            role="group"
                            aria-label="Acting Seat On Felt"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 5,
                                flexWrap: 'wrap',
                                paddingBottom: 2,
                            }}
                        >
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#9EB4C8', marginRight: 2 }}>
                                Acting:
                            </span>
                            {onSelectActor && seatArr.filter((s) => !s.folded).map((seat) => {
                                const selected = isSeatKeyMatch(seat.key, activeSeat?.key, villainList.length);
                                return (
                                    <button
                                        key={`actor-${seat.key}`}
                                        type="button"
                                        className="pa-btn"
                                        disabled={actionsDisabled}
                                        aria-pressed={selected}
                                        onClick={() => onSelectActor(seat.key)}
                                        style={{
                                            minHeight: 32,
                                            padding: '0 9px',
                                            borderRadius: 999,
                                            border: selected ? '1px solid #4DE0A5' : '1px solid rgba(140, 161, 180, 0.34)',
                                            background: selected
                                                ? 'linear-gradient(180deg, #125bba, #07377e)'
                                                : 'rgba(13, 29, 46, 0.85)',
                                            color: selected ? '#FFFFFF' : '#B8CADB',
                                            fontSize: 12,
                                            fontWeight: 700,
                                            cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                        }}
                                    >
                                        {seat.isHero ? `Hero (${seat.name})` : seat.displayName}
                                    </button>
                                );
                            })}
                            {showAutoPlayVillain && (
                                <button
                                    type="button"
                                    className="pa-btn"
                                    data-arena-auto-play-villain="true"
                                    disabled={actionsDisabled}
                                    onClick={() => onSimulateVillain(activeSeat?.key, activeSeat?.villainIndex)}
                                    style={{
                                        marginLeft: 'auto',
                                        minHeight: 34,
                                        padding: '0 10px',
                                        borderRadius: 999,
                                        border: '1px solid #4DE0A5',
                                        background: 'linear-gradient(180deg, rgba(22, 126, 90, 0.65), rgba(8, 52, 38, 0.92))',
                                        color: '#D5FFF0',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                    }}
                                >
                                    <Sparkles size={13} aria-hidden="true" />
                                    <span>{`Auto Play ${activeSeat.displayName}`}</span>
                                </button>
                            )}
                            {isPlo && (
                                <span style={{
                                    marginLeft: showAutoPlayVillain ? 0 : 'auto',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    color: '#86DAFF',
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    background: 'rgba(8, 124, 250, 0.16)',
                                    border: '1px solid rgba(86, 216, 255, 0.35)',
                                }}>
                                    {`Pot Limit · Max ${maxBetDisplayText}`}
                                </span>
                            )}
                        </div>
                    )}

                    {/* Quick Bet Sizing Presets */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 5 }}>
                        {[
                            { id: 0.33, label: '33%' },
                            { id: 0.5, label: '50%' },
                            { id: 0.75, label: '75%' },
                            { id: 1, label: 'Pot' },
                            { id: 'allin', label: isPlo ? 'Max Pot' : 'All-In' },
                        ].map((preset) => {
                            const active = sliderBetSize == null && activeBetPct === preset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    className="pa-btn"
                                    disabled={actionsDisabled}
                                    aria-pressed={active}
                                    onClick={() => setActiveBetPct(preset.id)}
                                    style={{
                                        minHeight: 36,
                                        padding: '0 4px',
                                        borderRadius: 7,
                                        border: active ? '1px solid #56D8FF' : '1px solid rgba(140, 161, 180, 0.34)',
                                        background: active
                                            ? 'linear-gradient(180deg, #1981EC, #0C55C0 45%, #07377E 100%)'
                                            : 'linear-gradient(180deg, #1f354c 0%, #0d1d2e 100%)',
                                        color: active ? '#FFFFFF' : '#DCE5EF',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                        opacity: actionsDisabled ? 0.5 : 1,
                                    }}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Club Arena Bet Slider + Stepper (- / +) */}
                    <div
                        data-arena-bet-slider="true"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '2px 4px',
                        }}
                    >
                        <button
                            type="button"
                            className="pa-btn"
                            disabled={actionsDisabled || betSize <= minBet}
                            aria-label="Decrease Bet Size"
                            onClick={() => setSliderBetSize(clamp(roundHalf(betSize - 0.5), minBet, maxBet))}
                            style={{
                                width: 36, minWidth: 36, height: 36, borderRadius: 7, padding: 0,
                                border: '1px solid rgba(140, 161, 180, 0.38)',
                                background: 'linear-gradient(180deg, #1f354c 0%, #0d1d2e 100%)',
                                color: '#E4EEF7', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                cursor: actionsDisabled || betSize <= minBet ? 'not-allowed' : 'pointer',
                                opacity: actionsDisabled || betSize <= minBet ? 0.45 : 1,
                            }}
                        >
                            <Minus size={14} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                        <input
                            type="range"
                            min={minBet}
                            max={Math.max(minBet, maxBet)}
                            step={0.5}
                            value={betSize}
                            disabled={actionsDisabled || maxBet <= minBet}
                            aria-label="Bet Sizing Slider"
                            onChange={(e) => setSliderBetSize(clamp(Number(e.target.value), minBet, maxBet))}
                            style={{
                                flex: 1,
                                minWidth: 0,
                                accentColor: '#4DE0A5',
                                height: 32,
                                cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                            }}
                        />
                        <button
                            type="button"
                            className="pa-btn"
                            disabled={actionsDisabled || betSize >= maxBet}
                            aria-label="Increase Bet Size"
                            onClick={() => setSliderBetSize(clamp(roundHalf(betSize + 0.5), minBet, maxBet))}
                            style={{
                                width: 36, minWidth: 36, height: 36, borderRadius: 7, padding: 0,
                                border: '1px solid rgba(140, 161, 180, 0.38)',
                                background: 'linear-gradient(180deg, #1f354c 0%, #0d1d2e 100%)',
                                color: '#E4EEF7', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                cursor: actionsDisabled || betSize >= maxBet ? 'not-allowed' : 'pointer',
                                opacity: actionsDisabled || betSize >= maxBet ? 0.45 : 1,
                            }}
                        >
                            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                        <span style={{
                            minWidth: 64,
                            textAlign: 'right',
                            fontSize: 12,
                            fontWeight: 800,
                            color: '#4DE0A5',
                            fontVariantNumeric: 'tabular-nums',
                        }}>
                            {betDisplayText}
                        </span>
                    </div>

                    {/* Plain-English Bet Sizing Helper */}
                    <div
                        data-arena-bet-helper="true"
                        style={{
                            textAlign: 'center',
                            fontSize: 12,
                            fontWeight: 700,
                            color: '#9EB4C8',
                            lineHeight: 1.3,
                            padding: '0 4px 2px',
                        }}
                    >
                        {betSizingHelperText}
                    </div>

                    {/* Club Arena Tactile 3-Button Row (ControlThemeTokens.css + ActionPanel.css 1:1) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
                        <button
                            type="button"
                            className="pa-btn"
                            disabled={actionsDisabled}
                            onClick={() => onQuickAction({ action: 'fold', amount: 0, label: 'Fold', actorKey: activeSeat?.key || 'hero' })}
                            style={{
                                minHeight: 54,
                                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                borderRadius: 12,
                                border: '1px solid rgba(255, 255, 255, 0.22)',
                                background: 'linear-gradient(180deg, #f0524d 0%, #dc2626 42%, #7f1212 100%)',
                                boxShadow: '0 4px 0 #4c0a0a, 0 6px 16px rgba(220, 38, 38, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
                                color: '#FFFFFF',
                                fontWeight: 800,
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                fontSize: 13,
                                cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                opacity: actionsDisabled ? 0.45 : 1,
                            }}
                        >
                            <span>Fold</span>
                        </button>

                        <button
                            type="button"
                            className="pa-btn"
                            disabled={actionsDisabled}
                            onClick={() => onQuickAction(
                                callAmount > 0
                                    ? { action: 'call', amount: callAmount, label: `Call ${callDisplayText}`, actorKey: activeSeat?.key || 'hero' }
                                    : { action: 'check', amount: 0, label: 'Check', actorKey: activeSeat?.key || 'hero' },
                            )}
                            style={{
                                minHeight: 54,
                                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                borderRadius: 12,
                                border: '1px solid rgba(255, 255, 255, 0.22)',
                                background: 'linear-gradient(180deg, #1587f8 0%, #0078ff 42%, #003a9e 100%)',
                                boxShadow: '0 4px 0 #002070, 0 6px 16px rgba(21, 135, 248, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
                                color: '#FFFFFF',
                                fontWeight: 800,
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                fontSize: 13,
                                cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                opacity: actionsDisabled ? 0.45 : 1,
                            }}
                        >
                            <span>{callAmount > 0 ? 'Call' : 'Check'}</span>
                            {callAmount > 0 && (
                                <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.94, fontVariantNumeric: 'tabular-nums' }}>
                                    {callDisplayText}
                                </span>
                            )}
                        </button>

                        <button
                            type="button"
                            className="pa-btn"
                            disabled={actionsDisabled}
                            onClick={() => onQuickAction({
                                action: isAllIn ? 'allin' : betVerb,
                                amount: betSize,
                                ...(betVerb === 'raise' ? { raiseTo: betSize } : {}),
                                label: isAllIn
                                    ? `All-In ${betDisplayText}`
                                    : isMaxPot
                                        ? `Max Pot ${betDisplayText}`
                                        : `${betVerb === 'raise' ? 'Raise' : 'Bet'} ${betDisplayText}`,
                                actorKey: activeSeat?.key || 'hero',
                            })}
                            style={{
                                minHeight: 54,
                                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                borderRadius: 12,
                                border: '1px solid rgba(255, 255, 255, 0.22)',
                                background: 'linear-gradient(180deg, #4dc660 0%, #3fb950 42%, #2ea043 100%)',
                                boxShadow: '0 4px 0 #063317, 0 6px 16px rgba(63, 185, 80, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
                                color: '#FFFFFF',
                                fontWeight: 800,
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                fontSize: 13,
                                cursor: actionsDisabled ? 'not-allowed' : 'pointer',
                                opacity: actionsDisabled ? 0.45 : 1,
                            }}
                        >
                            <span>{isAllIn ? 'All-In' : isMaxPot ? 'Max Pot' : (callAmount > 0 ? 'Raise' : 'Bet')}</span>
                            <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.95, fontVariantNumeric: 'tabular-nums' }}>
                                {betDisplayText}
                            </span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
