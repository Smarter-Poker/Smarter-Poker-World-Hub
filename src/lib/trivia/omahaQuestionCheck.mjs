// Omaha high uses exactly two private cards and three community cards.
// Work in ranks for straight outs. Each unseen copy counts separately.
// "Nut straight" compares possible straights, not flushes or full houses.
const ranks = '23456789TJQKA';
const runs = ['A2345', ...Array.from({ length: 9 }, (_, i) => ranks.slice(i, i + 5))];

function triples(board) {
    const result = [];
    for (let i = 0; i < board.length; i++)
        for (let j = i + 1; j < board.length; j++)
            for (let k = j + 1; k < board.length; k++) {
                const cards = new Set([board[i], board[j], board[k]]);
                if (cards.size === 3) result.push(cards);
            }
    return result;
}

function highestStraight(board, canUse) {
    const threes = triples(board);
    for (let high = runs.length - 1; high >= 0; high--) {
        for (const cards of threes) {
            const need = [...runs[high]].filter(rank => !cards.has(rank));
            if (need.length === 2 && need.every(canUse)) return high;
        }
    }
    return -1;
}

export function omahaWrap(hole, flop) {
    if (!/^[2-9TJQKA]{4}$/.test(hole) || !/^[2-9TJQKA]{3}$/.test(flop)) return null;
    const unseen = rank => 4 - [...hole + flop].filter(r => r === rank).length;
    if ([...ranks].some(r => unseen(r) < 0)) return null;
    const inHand = r => hole.includes(r);
    if (highestStraight(flop, inHand) >= 0) return null;
    let total = 0;
    let nuts = 0;
    for (const rank of ranks) {
        const copies = unseen(rank);
        if (!copies) continue;
        const board = flop + rank;
        const high = highestStraight(board, inHand);
        if (high < 0) continue;
        total += copies;
        const opponent = highestStraight(board, r => unseen(r) > Number(r === rank));
        if (high >= opponent) nuts += copies;
    }
    return { total, nuts };
}

export function omahaDefects(question, marked, explanation) {
    if (!/\b(?:omaha|plo8?)\b/i.test(question)) return [];
    const groups = [...question.matchAll(/(?:(?:10|[2-9TJQKA])[♠♥♦♣]\s*){3,5}/gu)]
        .map(m => m[0].trim().replaceAll('10', 'T').match(/.[♠♥♦♣]/gu));
    if (groups.length !== 2) return [];
    const hole = groups.find(g => g.length === 4);
    const board = groups.find(g => g.length !== 4);
    if (!hole || !board || new Set([...hole, ...board]).size !== hole.length + board.length) return [];
    const hand = hole.map(c => c[0]).join('');
    const table = board.map(c => c[0]).join('');
    const issues = [];
    if (board.length === 5) {
        if (/\bbluffing\b/i.test(question) && highestStraight(table, r => hand.includes(r)) >= 0
            && /missed straight/i.test(marked)) issues.push('made_straight_as_bluff');
        if (hole.some(([r]) => [...table].filter(x => x === r).length === 3)
            && /^(three of a kind|trips)\b/i.test(marked)) issues.push('missed_quads');
        return issues;
    }
    if (/\bflush draw\b/i.test(marked) && !/\b(no|without|backdoor|missed|not)\b/i.test(marked)
        && ![...'♠♥♦♣'].some(s => hole.filter(c => c[1] === s).length >= 2 && board.filter(c => c[1] === s).length === 2)) {
        issues.push('impossible_flush_draw');
    }
    if (/top[- ]pair plus/i.test(question) && !hand.includes([...table].sort((a, b) => ranks.indexOf(b) - ranks.indexOf(a))[0])) {
        issues.push('missing_top_pair');
    }
    const wrap = omahaWrap(hand, table);
    if (!wrap) return issues;
    if (/\bwrap\b/i.test(question + ' ' + marked) && wrap.total <= 8
        && !/\b(no|without|not|bare)\b/i.test(marked)) issues.push('not_a_wrap');
    if (/how many|out count/i.test(question) && /straight|wrap/i.test(question)) {
        const count = marked.match(/^(?:exactly )?(\d+) (?:total )?(?:straight |wrap )?outs/i);
        const nuts = (marked + ' ' + explanation).match(/\b(\d+) (?:outs )?(?:making|to) the nut/i);
        if ((count && Number(count[1]) !== wrap.total) || (nuts && Number(nuts[1]) !== wrap.nuts)) issues.push('wrong_wrap_count');
    }
    return issues;
}
