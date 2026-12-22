// The home carousel starts at index zero. Its final card wraps around to the left.
export const HUB_SECTION_PORTALS = {
    media: {
        id: 'hub-media-portal',
        label: 'Social Media, News & Videos',
        color: '#71b8e1',
        gradient: ['#416578', '#13212b'],
        imageUrl: '/cards/hub-media-portal.webp',
    },
    training: {
        id: 'hub-training-portal',
        label: 'Training Games, Tools & More',
        color: '#66ccba',
        gradient: ['#305e56', '#132421'],
        imageUrl: '/cards/hub-training-portal.webp?v=4a95a6dd5064',
    },
};

const MEDIA_CARDS = ['social-media', 'news', 'video-library', 'trivia', 'marketplace'];
const TRAINING_CARDS = [
    'training', 'personal-assistant', 'poker-tools', 'bankroll-manager',
    'poker-academy', 'preflop-charts', 'toke-tracker',
];
// The carousel wraps from index zero to the last card when moving left.
const TRAINING_LEFT_CARDS = ['club-commander', 'poker-near-me'];
const ASSIGNED_IDS = new Set(['club-arena', ...MEDIA_CARDS, ...TRAINING_CARDS, ...TRAINING_LEFT_CARDS]);

export function getHubSection(value) {
    return value === 'media' || value === 'training' ? value : null;
}

export function getHubSectionBackFallback(router, browser = typeof window === 'undefined' ? null : window) {
    if (!browser || !getHubSection(router.query?.section)) return undefined;
    // Opening a side card adds a shallow Next.js history entry. Older browsers
    // without the Navigation API can still use the normal Back button for it.
    if (browser.navigation?.canGoBack ?? browser.history.state?.options?.shallow) return undefined;
    return () => router.replace('/hub', undefined, { shallow: true, scroll: false });
}

export function getPortalSection(orbId) {
    return Object.keys(HUB_SECTION_PORTALS).find(section => HUB_SECTION_PORTALS[section].id === orbId);
}

// Use the actual, already preference-filtered destination objects; none of the
// group entrances is itself a recent destination or a customizable leaf.
export function getHubViewCards(visibleCards, section) {
    const byId = new Map(visibleCards.map(card => [card.id, card]));
    if (!getHubSection(section)) {
        return [byId.get('club-arena'), HUB_SECTION_PORTALS.training, HUB_SECTION_PORTALS.media].filter(Boolean);
    }
    let ordered = MEDIA_CARDS;
    if (section === 'training') {
        const extraTools = Array.from(byId.keys()).filter(id => !ASSIGNED_IDS.has(id));
        ordered = [...TRAINING_CARDS, ...extraTools, ...TRAINING_LEFT_CARDS];
    }
    return ordered.map(id => byId.get(id)).filter(Boolean);
}
