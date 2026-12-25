import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CinematicIntro, lastOpeningFinishedAt } from './CinematicIntro';
import { browserFirstSignInOpeningDue, browserRecordFirstSignInOpening } from '../../lib/firstSignInOpening.mjs';

// THE SPADE BOOM IS FIRST (Dan, 2026-12-25, BINDING; CLAUDE.md 10.73).
// A first screen after sign-in (the welcome gift) mounts this gate and draws
// nothing of its own until `settled` is true. The decision runs in a layout
// effect, before the browser paints, so the gift can never be on screen for a
// frame ahead of the opening.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type Phase = 'pending' | 'playing' | 'done';

/**
 * @param enabled  this visit is a first-screen visit (welcome=1). A static page
 *                 learns that a moment after its first render; the page's own
 *                 account and profile reads keep it on its loading state until
 *                 long after, so the gate has always decided before a gift can draw.
 * @param userId   the signed-in account, once known
 */
export function useFirstSignInOpening({ enabled, userId }: { enabled: boolean; userId: string | null | undefined }) {
    const [phase, setPhase] = useState<Phase>('pending');
    const decidedFor = useRef<string | null>(null);

    useBeforePaint(() => {
        // The account is not known yet: the page stays on its loading state.
        if (!enabled || !userId || decidedFor.current === userId) return;
        decidedFor.current = userId;
        if (browserFirstSignInOpeningDue(userId, { lastOpeningAt: lastOpeningFinishedAt() })) {
            setPhase('playing');
        } else {
            browserRecordFirstSignInOpening(userId);
            setPhase('done');
        }
    }, [enabled, userId]);

    const finish = useCallback(() => {
        if (userId) browserRecordFirstSignInOpening(userId);
        setPhase('done');
    }, [userId]);

    return {
        // An ordinary visit is never held. A welcome visit is held until decided.
        openingSettled: !enabled || phase === 'done',
        openingPlaying: phase === 'playing',
        OpeningComponent: phase === 'playing' ? <CinematicIntro onComplete={finish} /> : null,
    };
}
