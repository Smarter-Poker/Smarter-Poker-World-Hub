/**
 * PREVIEW BRANCH ONLY (never merged). Preview builds have no service role, so
 * the design preview of the quiz board, Send Us A Hand and the p. 33 Reader
 * Hand reads the published issue from production's public magazine API and
 * shows sample board rows and a sample picked hand. Every function returns
 * null outside VERCEL_ENV === 'preview'.
 */
const IS_PREVIEW = () => process.env.VERCEL_ENV === 'preview';

const SAMPLE_HAND = {
    kind: 'reader_hand',
    label: 'Reader Hand Of The Month',
    headline: 'Sent In By Sample Reader',
    body: [
        "No Limit Hold'em, 1/2.",
        'Preview sample: I opened ace king from the cutoff, the button three bet, and the flop came king high with two hearts. I check raised the turn and he folded queens.',
        'Watch the whole hand at smarter.poker/h/TSbeXaMy.',
    ],
    screenName: 'Sample Reader',
    replayPath: '/h/TSbeXaMy',
    handId: '00000000-0000-4000-8000-000000000001',
    status: 'picked',
    permissionToPrint: true,
};

export async function previewIssueProps(param) {
    if (!IS_PREVIEW()) return null;
    try {
        const res = await fetch(`https://smarter.poker/api/news/magazine?issue=${encodeURIComponent(param || 'latest')}`);
        const body = await res.json();
        if (!res.ok || !body?.issue || body.issue.status !== 'published' || !body.manifest) return null;
        const manifest = { ...body.manifest, readerHand: SAMPLE_HAND };
        return {
            id: String(body.issue.id),
            status: 'published',
            isPreview: false,
            publishedAt: body.issue.published_at ? String(body.issue.published_at) : null,
            manifest: JSON.parse(JSON.stringify(manifest)),
        };
    } catch {
        return null;
    }
}

const SAMPLE_BOARD = [
    ['Sample Reader One', 4],
    ['Sample Reader Two', 4],
    ['Sample Reader Three', 4],
    ['Sample Reader Four', 3],
    ['Sample Reader Five', 3],
    ['Sample Reader Six', 3],
    ['Sample Reader Seven', 3],
    ['Sample Reader Eight', 2],
    ['Sample Reader Nine', 2],
    ['Sample Reader Ten', 2],
];

export function previewQuizBoard() {
    if (!IS_PREVIEW()) return null;
    return {
        success: true,
        signedIn: false,
        period: '2026-11',
        monthLabel: 'November 2026',
        policy: 'first_attempt',
        players: 37,
        you: null,
        entries: SAMPLE_BOARD.map(([displayName, correct], i) => ({ rank: i + 1, displayName, avatarUrl: null, correct, total: 4, isYou: false })),
    };
}

export function previewHandsForm() {
    if (!IS_PREVIEW()) return null;
    return {
        success: true,
        games: [
            { key: 'nlh', label: "No Limit Hold'em" },
            { key: 'plo4', label: 'Pot Limit Omaha' },
            { key: 'plo5', label: '5 Card Omaha' },
            { key: 'plo6', label: '6 Card Omaha' },
            { key: 'mixed', label: 'Mixed Games' },
            { key: 'other', label: 'Other' },
        ],
        permissionText: 'I give Smarter.Poker permission to print this hand, under my screen name, in Smarter.Poker Magazine.',
        monthlyLimit: 3,
        remainingThisMonth: 2,
        submissions: [
            { id: 'preview-1', game: 'Pot Limit Omaha', stakes: '2/5', handText: '', replayPath: '', status: 'submitted', statusLabel: 'Waiting For Review', submittedAt: null },
        ],
    };
}
