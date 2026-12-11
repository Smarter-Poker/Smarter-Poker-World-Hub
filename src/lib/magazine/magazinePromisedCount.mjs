/**
 * How many listed items a magazine page promises in its own
 * headline: "Three Ways To Train", "Four Calculators For Tournament Season",
 * "Three Quick Lessons".
 *
 * Those items are the page. The renderer never lets its copyfit drop one of
 * them (a crowded page shrinks its art or its type instead), and the quality
 * gate refuses an issue whose page carries fewer items than it promises. The
 * 2026-11 print proof printed one of the three tools on pages 18 and 19 and
 * two of the three lessons on page 36, because every card after the first was
 * marked as filler the page could give up.
 *
 * Returns 0 when the page promises no count. Pure, no DOM, shared by the
 * renderer, the quality gate and the law tests.
 */
const PROMISE_WORDS = {
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
};

// A count only ever describes a plural thing on the page. "Three-Way Pot",
// "Third", "One Right Answer" and "Questions 3 And 4" are not promises.
const COUNTED_NOUNS =
    'Ways|Tools|Calculators|Trainers|Lessons|Questions|Series|Stops|Leaks|Tips|Hands|Players|Rooms|Events|Paydays|Picks|Majors|Videos|Takes|Drills|Spots|Stories|Winners|Champions';

const WORD_RE = new RegExp(
    `\\b(${Object.keys(PROMISE_WORDS).join('|')})\\s+(?:[A-Z][A-Za-z'-]*\\s+){0,2}?(?:${COUNTED_NOUNS})\\b`,
    'i'
);
const DIGIT_RE = new RegExp(`\\b(\\d{1,2})\\s+(?:[A-Z][A-Za-z'-]*\\s+){0,2}?(?:${COUNTED_NOUNS})\\b`);

function countIn(text) {
    const word = String(text || '').match(WORD_RE);
    if (word) return PROMISE_WORDS[word[1].toLowerCase()];
    const digits = String(text || '').match(DIGIT_RE);
    return digits ? Number(digits[1]) : 0;
}

// Only pages built from a list make a count promise; a story headline such as
// "Eleven Players, Ten Equal Seats" describes the hand, not the page.
export const MAGAZINE_LIST_PAGE_KINDS = ['platform_feature', 'video_tool_spotlight', 'live_series_radar'];

export function magazinePromisedItemCount(page) {
    if (!MAGAZINE_LIST_PAGE_KINDS.includes(page?.kind)) return 0;
    // The headline is the promise. A deck lists what is inside ("Hand Lab •
    // 52 Free Poker Tools") and is never read as a count of this page.
    return countIn(page?.headline);
}
