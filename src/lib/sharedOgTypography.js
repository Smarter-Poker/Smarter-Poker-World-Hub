/**
 * Calibrated Satori typography helpers for 1200x630 Club Arena OG invite cards
 * (/api/og/club-tournament and /api/og/club-game).
 *
 * The thin-rimmed backdrop (public/images/og/club-arena-share-bg.jpg) gives:
 *   - Header area: y: 90..226 (height: 136px, width: 908px)
 *   - Gap under the header: y: 228..248
 *   - Fact tiles: y: 266..534 (3 bays, ~250px inner width each)
 *
 * Every title, subtitle, and fact value is sanitized and sized by visual width
 * (accounting for wide uppercase letters like M/W) so long real-world names
 * such as "Satellite Into Sunday Funday Mini Main Event" (44 chars) render on
 * a single crisp line inside the quilted bay without ever wrapping onto the
 * chrome divider bar or clipping against the side rails.
 */

export function cardText(value, fallback = '') {
    const cleaned = String(value || '')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/[^\u0020-\u007E\u00A0-\u017F]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned || fallback;
}

/**
 * Estimates horizontal visual width in average-character units so ALL-CAPS or
 * wide-glyph titles step down cleanly before wrapping in Satori's Noto Sans.
 */
export function visualLength(str) {
    let units = 0;
    for (const ch of String(str || '')) {
        if (ch === 'W' || ch === 'M') units += 1.35;
        else if (ch >= 'A' && ch <= 'Z') units += 1.15;
        else if (ch === 'i' || ch === 'l' || ch === 'I' || ch === ' ' || ch === '.' || ch === '|') units += 0.65;
        else units += 1;
    }
    return units;
}

/**
 * Fits a header title cleanly onto one line inside the 908px x 136px header bay.
 * Guarantees fontSize <= 36px for any 36+ character title and allows up to 48
 * characters without premature truncation.
 */
export function fitOgTitle(raw, fallback = '') {
    const cleaned = cardText(raw, fallback);
    const text = cleaned.length > 48 ? `${cleaned.slice(0, 45).trimEnd()}...` : cleaned;
    const effectiveLen = Math.max(text.length, Math.ceil(visualLength(text)));
    const fontSize =
        effectiveLen >= 48
            ? 28
            : effectiveLen >= 42
              ? 32
              : effectiveLen >= 36
                ? 36
                : effectiveLen >= 29
                  ? 42
                  : effectiveLen >= 23
                    ? 46
                    : 52;
    return { text, fontSize };
}

/**
 * Fits the header subtitle ("NLH Satellite | Club Name") onto one line inside
 * the 908px upper header bay below the title.
 */
export function fitOgSubtitle(raw, fallback = '') {
    const cleaned = cardText(raw, fallback);
    const text = cleaned.length > 64 ? `${cleaned.slice(0, 61).trimEnd()}...` : cleaned;
    const effectiveLen = Math.max(text.length, Math.ceil(visualLength(text)));
    const fontSize = effectiveLen >= 58 ? 18 : effectiveLen >= 48 ? 20 : effectiveLen >= 40 ? 22 : 24;
    return { text, fontSize };
}

/**
 * Fits a recessed Fact bay value (~250px inner width in a 3-column row).
 * Keeps standard values like "When Full (9 Players)" (21 chars) and
 * "Sun Nov 22, 10:30 PM CT" (23 chars) on a single crisp line.
 */
export function fitOgFactValue(raw, fallback = '') {
    const cleaned = cardText(raw, fallback);
    const text = cleaned.length > 36 ? `${cleaned.slice(0, 33).trimEnd()}...` : cleaned;
    const effectiveLen = Math.max(text.length, Math.ceil(visualLength(text)));
    const fontSize =
        effectiveLen >= 25
            ? 16
            : effectiveLen >= 21
              ? 19
              : effectiveLen >= 17
                ? 22
                : effectiveLen >= 13
                  ? 26
                  : 32;
    return { text, fontSize, singleLine: effectiveLen <= 24 };
}

/**
 * The words on the share card of each public Poker Arena page
 * (/api/og/club-game?page=<key>), 2026-12-31.
 *
 * Tables, tournaments and Lightning links drew the dynamic card while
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
    // The tool pages a signed-out visitor can read (Club Arena src/seo/publicPages.ts).
    // 'promotions' above is the legal rules page, so the offers page has its own key.
    features: {
        badge: 'POKER ARENA',
        title: 'Tools And Features',
        subtitle: 'Everything A Private Poker Club Can Use',
        facts: [fact('PLAY', 'Games'), fact('TRACK', 'Your Results'), fact('RUN', 'Your Own Club')],
        cta: 'Tap To Open Poker Arena',
    },
    play: {
        badge: 'CASH GAMES',
        title: 'Poker Arena Cash Games',
        subtitle: 'Live Tables Inside Private Poker Clubs',
        facts: [fact('PLAY', "Hold'em"), fact('PLAY', 'Omaha'), fact('PLAY', 'Short Deck')],
        cta: 'Tap To Open Poker Arena',
    },
    tournaments: {
        badge: 'TOURNAMENTS',
        title: 'Poker Arena Tournaments',
        subtitle: 'Multi Table Events Inside Private Poker Clubs',
        facts: [fact('BLINDS', 'Club Choice'), fact('EARN', 'Bounties'), fact('PAYOUTS', 'Automatic')],
        cta: 'Tap To Open Poker Arena',
    },
    leaderboard: {
        badge: 'LEADERBOARDS',
        title: 'Poker Arena Leaderboards',
        subtitle: 'Club Rankings From Recorded Hands',
        facts: [fact('RANKED BY', 'Real Play'), fact('SEE', 'Your Place'), fact('WHERE', 'Your Club')],
        cta: 'Tap To Open Poker Arena',
    },
    'hand-history': {
        badge: 'HAND HISTORY',
        title: 'Poker Arena Hand History',
        subtitle: 'Review Every Hand You Finished',
        facts: [fact('READ', 'The Action'), fact('WATCH', 'The Replay'), fact('SHARE', 'A Hand')],
        cta: 'Tap To Open Poker Arena',
    },
    stats: {
        badge: 'PLAYER STATS',
        title: 'Poker Arena Player Stats',
        subtitle: 'Your Results From Recorded Hands',
        facts: [fact('TRACK', 'Your Hands'), fact('TRACK', 'Your Results'), fact('STUDY', 'Your Game')],
        cta: 'Tap To Open Poker Arena',
    },
    vip: {
        badge: 'VIP',
        title: 'Poker Arena VIP Membership',
        subtitle: 'Member Benefits Across Smarter.Poker',
        facts: [fact('USE IT IN', 'Poker Arena'), fact('USE IT IN', 'World Hub'), fact('SHOW', 'Your Badge')],
        cta: 'Tap To Open Poker Arena',
    },
    rewards: {
        badge: 'REWARDS',
        title: 'Poker Arena Rewards Center',
        subtitle: 'Diamonds, Rakeback, Bonuses And Challenges',
        facts: [fact('EARN', 'Diamonds'), fact('EARN', 'Rakeback'), fact('FINISH', 'Challenges')],
        cta: 'Tap To Open Poker Arena',
    },
    cashier: {
        badge: 'CASHIER',
        title: 'Poker Arena Club Cashier',
        subtitle: 'How A Club Keeps Track Of Its Chips',
        facts: [fact('SEND', 'Chips'), fact('CLAIM', 'Chips'), fact('READ', 'Every Move')],
        cta: 'Tap To Open Poker Arena',
    },
    search: {
        badge: 'FIND A CLUB',
        title: 'Find Poker Arena Clubs',
        subtitle: 'Look For Clubs And Players',
        facts: [fact('FIND', 'Clubs'), fact('FIND', 'Players'), fact('ASK', 'To Join')],
        cta: 'Tap To Open Poker Arena',
    },
    'clubs-list': {
        badge: 'CLUB DIRECTORY',
        title: 'Poker Arena Club Directory',
        subtitle: 'Private Poker Clubs On Smarter.Poker',
        facts: [fact('BROWSE', 'Clubs'), fact('ASK', 'To Join'), fact('START', 'Your Own')],
        cta: 'Tap To Open Poker Arena',
    },
    unions: {
        badge: 'UNIONS',
        title: 'Poker Arena Club Unions',
        subtitle: 'Clubs That Share Tables And Tournaments',
        facts: [fact('SHARE', 'Tables'), fact('SHARE', 'Tournaments'), fact('KEEP', 'Your Cashier')],
        cta: 'Tap To Open Poker Arena',
    },
    community: {
        badge: 'COMMUNITY',
        title: 'Poker Arena Community',
        subtitle: 'Friends, Messages And Club Conversation',
        facts: [fact('ADD', 'Friends'), fact('SEND', 'Messages'), fact('JOIN', 'Your Club')],
        cta: 'Tap To Open Poker Arena',
    },
    advertise: {
        badge: 'ADVERTISE',
        title: 'Advertise On Poker Arena',
        subtitle: 'Put Your Picture In Front Of Poker Players',
        facts: [fact('BOOK', 'Your Dates'), fact('UPLOAD', 'Your Picture'), fact('WE REVIEW', 'Every Ad')],
        cta: 'Tap To Open Poker Arena',
    },
    'smarter-hud': {
        badge: 'SMARTER HUD',
        title: 'Poker Arena Smarter HUD',
        subtitle: 'Player Numbers At The Table',
        facts: [fact('SEE', 'Live Numbers'), fact('READ', 'Opponents'), fact('WHERE', 'At The Table')],
        cta: 'Tap To Open Poker Arena',
    },
    achievements: {
        badge: 'ACHIEVEMENTS',
        title: 'Poker Arena Achievements',
        subtitle: 'Milestones From Your Club Play',
        facts: [fact('REACH', 'Milestones'), fact('COLLECT', 'Badges'), fact('TRACK', 'Progress')],
        cta: 'Tap To Open Poker Arena',
    },
    challenges: {
        badge: 'CHALLENGES',
        title: 'Poker Arena Daily Challenges',
        subtitle: 'New Goals For Your Club Play',
        facts: [fact('NEW', 'Every Day'), fact('TRACK', 'Progress'), fact('EARN', 'Rewards')],
        cta: 'Tap To Open Poker Arena',
    },
    'club-promotions': {
        badge: 'PROMOTIONS',
        title: 'Poker Arena Club Promotions',
        subtitle: 'Offers, Bonuses And Jackpots From Clubs',
        facts: [fact('CLUB', 'Offers'), fact('PLAYER', 'Bonuses'), fact('CLUB', 'Jackpots')],
        cta: 'Tap To Open Poker Arena',
    },
    rakeback: {
        badge: 'RAKEBACK',
        title: 'Poker Arena Rakeback',
        subtitle: 'A Share Of Your Rake Comes Back To You',
        facts: [fact('PLAY', 'Club Games'), fact('EARN', 'Rakeback'), fact('PAID', 'By Your Club')],
        cta: 'Tap To Open Poker Arena',
    },
    bonuses: {
        badge: 'BONUSES',
        title: 'Poker Arena Bonuses',
        subtitle: 'Club And Platform Offers For Players',
        facts: [fact('SIGN UP', '500+ Diamonds'), fact('CLUB', 'Offers'), fact('READ', 'The Rules')],
        cta: 'Tap To Open Poker Arena',
    },
    'bankroll-challenge': {
        badge: 'CHALLENGE',
        title: 'Bankroll Challenge',
        subtitle: 'Read The Rules, Then Build Your Bankroll',
        facts: [fact('START', 'Small'), fact('BUILD', 'Your Bankroll'), fact('RULES', 'For Everyone')],
        cta: 'Tap To Open Poker Arena',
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
