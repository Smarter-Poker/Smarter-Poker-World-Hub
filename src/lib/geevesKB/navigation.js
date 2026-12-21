// Directions use the same section membership as both carousel renderers. Keep
// the card registry here, out of clients that only import static KB entries.
import { getHubViewCards, HUB_SECTION_PORTALS } from '../../orbs/manifest/hubCardSections';
import { COMMANDER_ORB, POKER_IQ_ORBS, TOKE_TRACKER_ORB } from '../../orbs/manifest/registry';
import { matchHubDestination } from '../hub/navigation.mjs';
import {
    cashierDirections, hubOverview, joinDirections, messagesDirections,
    profileDirections, settingsDirections, walletDirections,
} from './hubDirections';

const direct = new Map([
    ['hub', hubOverview],
    ['settings', settingsDirections],
    ['privacy', settingsDirections + ' Choose Privacy.'],
    ['notification-settings', settingsDirections + ' Choose Notifications.'],
    ['profile', profileDirections],
    ['profile-edit', profileDirections],
    ['messenger', messagesDirections],
    ['notifications', 'Tap The Bell On The Right Of The World Hub Header To See Your Notifications.'],
    ['wallet', walletDirections],
    ['player-wallet', 'In Poker Arena, Sign In And Tap The Wallet In The Header. Look For Player Wallet To Check Your Chips.'],
    ['cashier', cashierDirections],
    ['join-club', joinDirections],
    ['club-arena', 'Tap Hub In The Header, Then Choose Poker Arena. Sign In If Prompted To See Your Clubs.'],
]);

const cards = [...POKER_IQ_ORBS, COMMANDER_ORB, TOKE_TRACKER_ORB];
for (const [section, { label }] of Object.entries(HUB_SECTION_PORTALS)) {
    for (const card of getHubViewCards(cards, section)) {
        direct.set(card.id, `Tap Hub, Then Open ${label}. Swipe Or Drag The Cards To Find ${card.label} And Tap It. If You Hid The Card, Open The Hub Menu And Choose Customize My Hub.`);
    }
}

// A question about a feature's rules must still reach the usual knowledge base.
// Only a complete destination or a request for directions takes this path.
export function lookupHubDirections(question, currentPage) {
    const q = question.trim().toLowerCase().replace(/[?!.]+$/, '').trim();
    if (typeof currentPage === 'string' && /(^|\/)commander(\/|$)/i.test(currentPage)) return null;
    const destination = matchHubDestination(q);
    if (!destination) return null;
    // Short search aliases like "PLO" and "odds" are also poker topics.
    const asksDirections = /^(?:(?:please|hey geeves|geeves) )?(?:where|where['’]?s|open|find|show me|take me to|go to|i['’]?m looking for|how (?:do i |can i |to )?(?:get|go|open|find|see|access|join|edit))\b/.test(q);
    const namesDestination = q === destination.label.toLowerCase() || q === destination.id.replaceAll('-', ' ');
    if (!asksDirections && !namesDestination) return null;

    let answer = direct.get(destination.id);
    if (!answer && ['home-games', 'freerolls', 'customize', 'help'].includes(destination.id)) {
        answer = `Open The Three-Line Menu In The Upper Left Of The World Hub And Select ${destination.label}.`;
    }
    // The search field accepts the exact directory label. Never suggest a
    // partial match, echo the question or infer a destination from keywords.
    if (!answer) {
        if (!asksDirections || !destination.href) return null;
        answer = `Open The Three-Line Menu In The Upper Left Of The World Hub. Search For "${destination.label}" And Select The Matching Result.`;
    }
    return {
        answer,
        category: 'World Hub',
        followUps: ['How Do I Get Back To The Hub?', 'Where Are My Settings?'],
        confidence: 100,
        fromLocalKB: true,
        entryId: 'hub-directions-' + destination.id,
    };
}
