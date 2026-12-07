import { exactDiamonds, formatCountdown, secondsUntil } from './tournaments/tournamentModel.mjs';
import { eventDayWord, eventShortClockLabel, eventSlotName } from './tournaments/eventSlots.mjs';
import { nightlyEventFacts } from '../../lib/trivia/nightlyScheduleClient.mjs';

/**
 * Fixed geometry for every state of the banner. The slot is rendered on the
 * server and keeps this exact shape while the schedule loads, when it arrives,
 * and when there is no event to count down to, so the lobby below it never
 * moves (Phase 11 cold mobile CLS budget 0.1; the old late insertion measured
 * 0.20). Three rows: one-line label, a main line clamped to two lines, and the
 * 44px action row.
 */
export const NIGHTLY_BANNER_MAIN_LINES = 2;

/**
 * What the banner says for one schedule state at one moment. Pure, so the
 * server render, the loading state and every live state share one shape.
 * `event` null means the schedule is loading or has no upcoming event: the
 * banner then shows the standing 8 PM CT invitation, which is always true.
 */
export function nightlyBannerContent(event, nowMs) {
    if (!event) {
        return {
            state: 'standing',
            label: 'Nightly Trivia | 8 PM CT',
            line: 'Single Elimination Every Night At 8:00 PM CT',
            ctaHref: '/hub/trivia/tournaments',
            ctaLabel: 'See The Nightly',
            dismissible: false,
        };
    }
    const startsIn = secondsUntil(event.startsAt, nowMs);
    const isLive = event.state === 'live';
    const isHeld = event.state === 'held';
    const isEntered = event.viewer?.entered === true;
    const isFreeFirst = event.viewer?.firstNightlyFree === true && !isEntered;
    const hasSeatTicket = event.viewer?.seatTicket === true && !isEntered && !isFreeFirst;
    const poolAmount = event.prizePoolBasis === 'projected' && Number(event.projectedPrizePool) > 0
        ? Number(event.projectedPrizePool)
        : Number(event.estimatedPrizePool || 0);
    const poolLabel = poolAmount > 0
        ? `${exactDiamonds(poolAmount)} Diamond ${event.prizePoolBasis === 'projected' ? 'Projected Pool' : 'Pool'}`
        : `${eventShortClockLabel(event)} ${eventSlotName(event)} Bracket`;
    const slotName = eventSlotName(event);
    const dayWord = eventDayWord(event);
    const whenLabel = `${dayWord} At ${eventShortClockLabel(event)}`;
    const label = isLive
        ? `${slotName} Trivia Live Now`
        : isHeld
            ? `${slotName} Field Locked`
            : isFreeFirst
                ? `${whenLabel} | Your First Nightly Is Free`
                : hasSeatTicket
                    ? `${whenLabel} | Your Daily Seat Is Free`
                : whenLabel;
    // Players entered (humans and horses alike), only when the DTO has any.
    const { enteredLabel } = nightlyEventFacts(event);
    const fieldSuffix = enteredLabel ? ` | ${enteredLabel}` : '';
    const line = isLive
        ? `Single Elimination In Progress | ${poolLabel}${fieldSuffix}`
        : startsIn !== null && startsIn > 0
            ? `Starts In ${formatCountdown(startsIn)} | ${poolLabel}${fieldSuffix}`
            : `Registration Open | ${poolLabel}${fieldSuffix}`;
    return {
        state: isLive ? 'live' : isHeld ? 'held' : 'countdown',
        label,
        line,
        ctaHref: `/hub/trivia/tournaments?tournamentId=${encodeURIComponent(event.tournamentId)}`,
        ctaLabel: isEntered
            ? 'Open My Run'
            : isLive
                ? 'Watch Live Bracket'
                : isFreeFirst || hasSeatTicket
                    ? `Enter Free ${dayWord}`
                    : `Enter ${slotName}`,
        dismissible: true,
    };
}

