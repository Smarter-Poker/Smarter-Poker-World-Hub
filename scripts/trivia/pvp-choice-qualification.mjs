// Offline feasibility study only. Never select, replace or alter a live roster.
// Five independent ballots is an optimistic screening floor, not evidence that
// the distribution is calibrated. Use only first, pre-match selections, grouped
// by immutable revision and original option. Remove current participants first.
const MIN_VOTERS = 5;

export function assessChoiceCoverage({ candidates, supported, roster_size: rosterSize }) {
    if (![candidates, supported, rosterSize].every(Number.isSafeInteger)
        || candidates < 0 || supported < 0 || supported > candidates || rosterSize <= 0) {
        throw new Error('invalid_coverage');
    }
    if (supported < rosterSize) return 'insufficient_for_one_roster';
    if (supported < candidates) return 'incomplete_pool';
    return 'requires_independent_calibration';
}

// The only inputs are aggregate counts in original option order and a uniform
// variate for each question. Deliberately reject extra metadata, including keys,
// stakes, scores, live answers and participant identities. Fail the entire plan
// if any item lacks support. Never guess or selectively redraw a question.
export function sampleBlindChoices(ballots, quantiles) {
    if (!Array.isArray(ballots) || !ballots.length || !Array.isArray(quantiles)
        || ballots.length !== quantiles.length) throw new Error('invalid_roster');
    const plan = [];
    for (let i = 0; i < ballots.length; i += 1) {
        const counts = ballots[i];
        const q = quantiles[i];
        if (!Array.isArray(counts) || counts.length < 2 || counts.length > 4
            || Object.keys(counts).length !== counts.length
            || !Array.from(counts).every((n) => Number.isSafeInteger(n) && n >= 0)
            || !Number.isFinite(q) || q < 0 || q >= 1) throw new Error('invalid_ballots');
        const total = counts.reduce((sum, n) => sum + n, 0);
        if (!Number.isSafeInteger(total) || total < MIN_VOTERS) throw new Error('insufficient_ballots');
        const rank = Math.floor(q * total);
        let cumulative = 0;
        plan.push(counts.findIndex((n) => {
            cumulative += n;
            return cumulative > rank;
        }));
    }
    return plan;
}
