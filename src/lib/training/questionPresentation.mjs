/** Presentation only: never assigns suits, stacks, actions, or strategy. */
const CARD = /^(10|[2-9TJQKA])([shdc])$/i;
const CARD_RUN = /(?<![A-Za-z0-9])(?:10|[2-9TJQKA])[shdc](?:[\s,]*(?:10|[2-9TJQKA])[shdc])*(?![A-Za-z0-9])/g;
const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

export function exactQuestionCards(value) {
    const normalize = card => {
        if (typeof card !== 'string') return null;
        const match = card.trim().match(CARD);
        return match ? `${match[1].toUpperCase().replace('10', 'T')}${match[2].toLowerCase()}` : null;
    };
    const uniqueOrEmpty = cards => (
        new Set(cards.map(c => c.toLowerCase())).size === cards.length ? cards : []
    );
    if (Array.isArray(value)) {
        const parsed = value.map(normalize);
        return parsed.every(Boolean) ? uniqueOrEmpty(parsed) : [];
    }
    if (typeof value !== 'string') return [];
    const compact = value.replace(/[\s,]+/g, '');
    const matches = compact.match(/(?:10|[2-9TJQKA])[shdc]/gi) || [];
    return matches.join('') === compact ? uniqueOrEmpty(matches.map(normalize)) : [];
}

export function trainingCardImage(card) {
    const [code] = exactQuestionCards([card]);
    return code ? `/hub/club-arena/cards/4color/${SUITS[code[1]]}_${code[0] === 'T' ? '10' : code[0].toLowerCase()}.webp` : null;
}

// The Arena build generates WebP beside these exact original PNG cards.
// A missing optimized asset can fall back once without changing the card art.
export function trainingCardFallbackSource(source) {
    return typeof source === 'string' && /\/cards\/4color\/[a-z]+_(?:[2-9]|10|[ajqk])\.webp(?:\?.*)?$/.test(source)
        ? source.replace(/\.webp(?:\?.*)?$/, '.png') : null;
}

export function questionCardTokens(value) {
    const text = String(value || '').replace(/\s*\([2-9TJQKA]{2}[so]\)/gi, '');
    const tokens = [];
    let cursor = 0;
    for (const match of text.matchAll(CARD_RUN)) {
        const cards = exactQuestionCards(match[0]);
        // “As” is also a word; never turn ordinary prose into an ace of spades.
        if (match[0] === 'As' && !/\b(?:turn|river|flop|board|card|holds?|have|with|is)\s*:?\s*$/i.test(text.slice(Math.max(0, match.index - 24), match.index))) continue;
        if (match.index > cursor) tokens.push({ text: text.slice(cursor, match.index) });
        tokens.push({ cards });
        cursor = match.index + match[0].length;
    }
    if (cursor < text.length) tokens.push({ text: text.slice(cursor) });
    return tokens;
}

export function trainingQuestionParagraphs(question = {}) {
    if (Array.isArray(question.promptParagraphs) && question.promptParagraphs.every(line => typeof line === 'string')) {
        return question.promptParagraphs.map(line => line.trim()).filter(Boolean);
    }
    const scenario = question.scenario || {};
    let text = String(question.question || question.text || '').trim();
    const payJumpQuestion = scenario.questionTopic === 'pay_jump' || scenario.showPayouts === true
        || /(?:what|which|how|should)[^?]*(?:pay\s*jump|payout)/i.test(text);
    if (!payJumpQuestion) text = text.replace(/(\b\d+\s+Paid)\s*:\s*[\d.,%$]+(?:\s*\/\s*[\d.,%$]+)+/gi, '$1');
    text = text.replace(/\s*\([2-9TJQKA]{2}[so]\)/gi, '');
    const hero = exactQuestionCards(question.heroCards || scenario.heroCards || scenario.heroHand);
    if (hero.length) {
        const cardPattern = '(?:10|[2-9TJQKA])[shdc](?:[\\s,]*(?:10|[2-9TJQKA])[shdc])+';
        const handStatement = new RegExp(`\\s*You (?:Have|Hold) ${cardPattern}\\s*[.]?`, 'gi');
        const preflopIndex = text.search(/\bPreflop\s*:/i);
        const streetIndex = text.search(/\b(?:The\s+)?(?:Flop|Turn|River)\s+(?:Is\s+)?(?:10|[2-9TJQKA])[shdc]/i);
        if (preflopIndex >= 0) {
            const prefix = text.slice(0, preflopIndex);
            let preflop = text.slice(preflopIndex, streetIndex > preflopIndex ? streetIndex : text.length);
            const rest = streetIndex > preflopIndex ? text.slice(streetIndex).replace(handStatement, ' ') : '';
            if (!hero.every(card => preflop.toLowerCase().includes(card.toLowerCase()))) {
                const heroAction = /\b(You\s+(?:Raise|Raised|Call|Called|Limp|Limped|Check|Checked|Bet|Betting)(?:[^,.]|\.(?=\d))*)(?=,|\.(?!\d))/i;
                preflop = heroAction.test(preflop)
                    ? preflop.replace(heroAction, `$1 With ${hero.join(' ')}`)
                    : preflop.replace(/Preflop\s*:/i, `Preflop: You Hold ${hero.join(' ')}.`);
            }
            text = prefix + preflop + rest;
        }
    }
    const paragraphs = text.split(/\s+(?=(?:Preflop\s*:|(?:The\s+)?(?:Flop|Turn|River)\s+(?:Is\s+)?(?:10|[2-9TJQKA])[shdc]|(?:What Is|Which|Should You|Do You|How)[^?]*\?))/i)
        .map(line => line.trim()).filter(Boolean);
    return paragraphs.length > 1 ? paragraphs : text.split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);
}

export function roundCompletion(questionNumber, totalQuestions, answered = false, question = null) {
    const total = Math.max(1, Number(totalQuestions) || 1);
    const ordinal = Number(questionNumber) || 1;
    const context = question?._gradingContext;
    // Retry reopens an acknowledged answer. Later signed streets belong to the
    // same completed opening hand; answering them cannot add another round slot.
    const continuingCompletedHand = typeof context?.receipt === 'string'
        && context.receipt.trim().length > 0
        && context.countsTowardCompletion === false
        && Number(context.decisionOrdinal) > 1
        && Number(context.handOrdinal) === ordinal;
    const openingAnswered = answered || Number(question?._retryCount) > 0 || continuingCompletedHand;
    const completed = Math.min(total, Math.max(0, ordinal - (openingAnswered ? 0 : 1)));
    return { completed, total, percent: Math.round(completed / total * 100) };
}

export function recordedSeatStackBb(source = {}, seatName) {
    const normalizeSeat = seat => String(seat || '').toUpperCase().replace('BTN/SB', 'SB');
    const vector = source?.stackVector || source?.seatStacks;
    const row = Array.isArray(vector)
        ? vector.find(entry => normalizeSeat(entry.position ?? entry.seat) === normalizeSeat(seatName))
        : vector?.[seatName];
    if (!row || typeof row !== 'object') return null;
    const explicitBb = row.remainingStackBb ?? row.remainingBb;
    if (explicitBb !== undefined && Number.isFinite(Number(explicitBb)) && Number(explicitBb) >= 0) return Number(explicitBb);
    const bb = Number(source.bigBlindChips ?? source.blinds?.bigBlind ?? source.bbChips);
    const remaining = row.remainingStackChips ?? row.remainingChips
        ?? (row.stackChips != null && row.committedChips != null && Number.isFinite(Number(row.stackChips)) && Number.isFinite(Number(row.committedChips))
            ? Number(row.stackChips) - Number(row.committedChips) : null);
    return remaining !== null && Number.isFinite(Number(remaining)) && Number(remaining) >= 0 && bb > 0 ? Number(remaining) / bb : null;
}
