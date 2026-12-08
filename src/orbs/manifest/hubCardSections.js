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
        imageUrl: '/cards/hub-training-portal.webp',
    },
};

const MEDIA_CARDS = ['social-media', 'news', 'video-library'];
const TRAINING_CARDS = [
    'training', 'poker-academy', 'trivia', 'personal-assistant', 'poker-tools',
    'preflop-charts', 'bankroll-manager', 'toke-tracker', 'poker-near-me',
    'marketplace', 'club-commander',
];

export function getHubSection(value) {
    return value === 'media' || value === 'training' ? value : null;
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
    const ordered = section === 'media' ? MEDIA_CARDS : TRAINING_CARDS;
    const cards = ordered.map(id => byId.get(id)).filter(Boolean);
    if (section === 'training') {
        // An additional registered tool remains discoverable under “More”.
        const assigned = new Set(['club-arena', ...MEDIA_CARDS, ...TRAINING_CARDS]);
        for (const card of byId.values()) {
            if (!assigned.has(card.id)) cards.push(card);
        }
    }
    return cards;
}
