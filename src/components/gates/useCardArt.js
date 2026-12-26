import { useEffect, useRef, useState } from 'react';

/** Past this the card goes ahead in plain text. The art is requested during the tutorial. */
export const CARD_ART_LIMIT_MS = 3000;

/** Below this the 9:16 art is under 280px wide. */
export const CARD_ART_MIN_HEIGHT = 500;
const tooShort = () => typeof window !== 'undefined' && window.innerHeight < CARD_ART_MIN_HEIGHT;

/** Focus starts on the card and Escape closes it, as any dialog does. */
export function useCardDialog(onClose) {
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        document.querySelector('[role="dialog"][data-first-stop-card]')?.focus({ preventScroll: true });
        const key = (event) => { if (event.key === 'Escape') close.current?.(); };
        document.addEventListener('keydown', key);
        return () => document.removeEventListener('keydown', key);
    }, []);
}

/**
 * True when a card's artwork failed or is too slow. The words and buttons of the
 * welcome cards are painted INTO the art and the real buttons are invisible on
 * top of it, so without the picture a player saw a dark screen with nothing to
 * tap. Once plain, a card stays plain: nothing swaps under a finger.
 */
export function useCardArtMissing(src) {
    const [missing, setMissing] = useState(tooShort);
    // A phone on its side draws the art 200px wide: the words cannot be read or tapped.
    useEffect(() => {
        const turned = () => { if (tooShort()) setMissing(true); };
        turned();
        window.addEventListener('resize', turned);
        return () => window.removeEventListener('resize', turned);
    }, []);
    useEffect(() => {
        let settled = false;
        const settle = (failed) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (failed) setMissing(true);
        };
        const timer = setTimeout(() => settle(true), CARD_ART_LIMIT_MS);
        const image = new window.Image();
        image.onload = () => settle(false);
        image.onerror = () => settle(true);
        image.src = src;
        return () => { settled = true; clearTimeout(timer); };
    }, [src]);
    return missing;
}
