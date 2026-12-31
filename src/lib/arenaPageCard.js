/**
 * The words on the share card of each public Poker Arena page
 * (/api/og/club-page?page=<key>), 2026-12-31.
 *
 * Tables, tournaments and Lightning links drew the forged-chrome card while
 * the arena's own pages (landing, Help Center, legal pages, Promo Chip Rules)
 * still shared one static September picture, /images/og-poker-arena.jpg.
 *
 * The words live here, on the server, and are chosen by key: nobody can put
 * their own words on a smarter.poker image. The one thing an address may carry
 * is the promo fee multiple, a whole number from 1 to 99, because Club Arena
 * owns that rule and its own test holds the address to the published Terms.
 */
const fact = (label, value) => Object.freeze({ label, value });

export const ARENA_PAGE_CARDS = Object.freeze({
    home: {
        badge: 'PRIVATE CLUBS',
        title: 'Poker Arena',
        subtitle: 'Private Online Poker Clubs On Smarter.Poker',
        facts: [fact('PLAY', 'Cash Games'), fact('COMPETE', 'Tournaments'), fact('RUN', 'Your Own Club')],
        cta: 'Tap To Open Club Arena',
    },
    help: {
        badge: 'HELP CENTER',
        title: 'Poker Arena Help Center',
        subtitle: 'Answers To The Most Common Questions',
        facts: [fact('START', 'Join A Club'), fact('PLAY', 'Games And Events'), fact('EARN', 'Rewards')],
        cta: 'Tap To Get Help',
    },
    legal: {
        badge: 'LEGAL CENTER',
        title: 'Poker Arena Legal Center',
        subtitle: 'Terms, Privacy, Fair Gaming And Promotion Rules',
        facts: [fact('TERMS', 'Of Service'), fact('PRIVACY', 'Policy'), fact('FAIR GAMING', 'Standards')],
        cta: 'Tap To Read',
    },
    tos: {
        badge: 'LEGAL',
        title: 'Terms Of Service',
        subtitle: 'Playing In And Running Private Poker Clubs',
        facts: [fact('FOR', 'Players'), fact('FOR', 'Club Owners'), fact('WHERE', 'Poker Arena')],
        cta: 'Tap To Read',
    },
    privacy: {
        badge: 'LEGAL',
        title: 'Privacy Policy',
        subtitle: 'How Poker Arena Handles Player Information',
        facts: [fact('WHAT WE', 'Collect'), fact('HOW WE', 'Use It'), fact('HOW WE', 'Protect It')],
        cta: 'Tap To Read',
    },
    'fair-gaming': {
        badge: 'FAIR GAMING',
        title: 'Fair Gaming Policy',
        subtitle: 'The Standards Behind Every Poker Arena Table',
        facts: [fact('SHUFFLING', 'Server Side'), fact('COLLUSION', 'Detection'), fact('DISPUTES', 'Resolution')],
        cta: 'Tap To Read',
    },
    promotions: {
        badge: 'PROMOTIONS',
        title: 'Club Promotion Rules',
        subtitle: 'The Rules For Club Promotions On Poker Arena',
        facts: [fact('CLUB', 'Promotions'), fact('PLAYER', 'Bonuses'), fact('CLUB', 'Jackpots')],
        cta: 'Tap To Read',
    },
    'promo-chips': {
        badge: 'PROMO CHIPS',
        title: 'Promo Chip Rules',
        subtitle: 'Play Right Away, Then Pay Fees To Cash Out',
        facts: [fact('YOUR FREE CHIPS', 'Play Right Away')],
        cta: 'See How It Works',
    },
});

/** A whole number from 1 to 99, or null. */
export function promoMultiple(raw) {
    return /^[1-9]\d?$/.test(String(raw ?? '')) ? Number(raw) : null;
}

/** The card for a page key. An unknown key is the Poker Arena card. */
export function arenaPageCard(page, { fees, wins } = {}) {
    const key = String(page || '').trim().toLowerCase();
    const known = Object.hasOwn(ARENA_PAGE_CARDS, key);
    const card = ARENA_PAGE_CARDS[known ? key : 'home'];
    if (!known || key !== 'promo-chips') return card;
    const chips = promoMultiple(fees);
    const winnings = promoMultiple(wins);
    return {
        ...card,
        facts: [
            ...card.facts,
            fact('CASH OUT CHIPS', chips ? `${chips}x In Fees` : 'Pay Fees'),
            fact('CASH OUT WINNINGS', winnings ? `${winnings}x In Fees` : 'Pay Fees'),
        ],
    };
}
