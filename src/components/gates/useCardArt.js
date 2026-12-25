import { useEffect, useState } from 'react';

/** Past this the card goes ahead in plain text. The art is requested during the tutorial. */
export const CARD_ART_LIMIT_MS = 3000;

/**
 * True when a card's artwork failed or is too slow. The words and buttons of the
 * welcome cards are painted INTO the art and the real buttons are invisible on
 * top of it, so without the picture a player saw a dark screen with nothing to
 * tap. Once plain, a card stays plain: nothing swaps under a finger.
 */
export function useCardArtMissing(src) {
    const [missing, setMissing] = useState(false);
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
