import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CinematicIntro, OPENING_Z_INDEX, lastOpeningFinishedAt } from './CinematicIntro';
import { browserFirstSignInOpeningDue, browserRecordFirstSignInOpening } from '../../lib/firstSignInOpening.mjs';

// THE SPADE BOOM IS FIRST (Dan, 2026-12-25, BINDING; CLAUDE.md 10.73).
// A first screen after sign-in (the welcome gift) mounts this gate and draws
// nothing of its own until `settled` is true. The decision runs in a layout
// effect, before the browser paints, so the gift can never be on screen for a
// frame ahead of the opening.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type Phase = 'pending' | 'playing' | 'done';

// Above every header, dock and banner: nothing of the page may show first.
const COVER = { position: 'fixed', inset: 0, zIndex: OPENING_Z_INDEX, background: '#020306' } as const;

/**
 * @param ready    the address has been read. Before that a static page does not
 *                 know whether this is a first-screen visit, so nothing may draw:
 *                 on 2026-12-25 the offer card painted for 27 ms in that gap.
 * @param enabled  this visit is a first-screen visit (welcome=1)
 * @param userId   the signed-in account, once known
 */
export function useFirstSignInOpening({
    ready,
    enabled,
    userId,
}: {
    ready: boolean;
    enabled: boolean;
    userId: string | null | undefined;
}) {
    const [phase, setPhase] = useState<Phase>('pending');
    const decidedFor = useRef<string | null>(null);

    useBeforePaint(() => {
        if (!ready || !enabled || !userId || decidedFor.current === userId) return;
        decidedFor.current = userId;
        if (browserFirstSignInOpeningDue(userId, { lastOpeningAt: lastOpeningFinishedAt() })) {
            setPhase('playing');
        } else {
            browserRecordFirstSignInOpening(userId);
            setPhase('done');
        }
    }, [ready, enabled, userId]);

    const finish = useCallback(() => {
        if (userId) browserRecordFirstSignInOpening(userId);
        setPhase('done');
    }, [userId]);

    const settled = ready && (!enabled || phase === 'done');
    return {
        openingSettled: settled,
        OpeningComponent: settled ? null : phase === 'playing' ? (
            <CinematicIntro onComplete={finish} />
        ) : (
            <div style={COVER} aria-busy="true" data-testid="first-sign-in-cover" />
        ),
    };
}
