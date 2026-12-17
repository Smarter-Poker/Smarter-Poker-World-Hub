// Each match still has its own quote and settlement. Read in chronological order.
export function summarizeSeries(items, length) {
    if (![3,5].includes(length)) throw new RangeError('Invalid series length');
    const goal = (length+1)/2;
    const seen = new Set();
    let wins=0, losses=0, ties=0, closed=false;
    for(const item of items) {
        const id = item.settlementReference || item.matchId;
        if (!id || seen.has(id) || !['win','loss','tie'].includes(item.outcome)) continue;
        seen.add(id);
        if(closed) {wins=losses=ties=0;closed=false;}
        if(item.outcome==='win') wins++;
        if(item.outcome==='loss') losses++;
        if(item.outcome==='tie') ties++;
        closed=wins===goal || losses===goal;
    }
    return {wins,losses,ties,closed,decider:!closed && wins===goal-1 && losses===goal-1};
}

export function division(points) {
    return points>=30 ? 'Diamond' : points>=15 ? 'Platinum' : points>=6 ? 'Silver' : 'Open';
}
export function elapsed(ms) {
    return Number.isFinite(ms) && ms>=0 ? (ms/1000).toFixed(1)+'s' : 'No Recorded Time';
}

export function avatarSource(src) {
    if(typeof src !== 'string') return null;
    try {
        const url=new URL(src,'https://smarter.poker');
        if(url.protocol==='https:' && !url.username && !url.password &&
            ['smarter.poker','www.smarter.poker','kuklfnapbkmacvwxktbh.supabase.co'].includes(url.hostname)) return url.href;
    } catch { return null; }
    return null;
}

export function scorePercent(score,total) {
    return Number.isInteger(score) && Number.isInteger(total) && total>0 && score>=0 && score<=total
        ? Math.round(score*100/total) : null;
}
