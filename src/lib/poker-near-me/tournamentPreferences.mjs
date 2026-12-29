import { matchesTournamentFormat, parseChipCount } from './tournamentValue.mjs';

export const EVENT_EXCLUSIONS = Object.freeze({
    satellite: 'Satellites',
    turbo: 'Turbos',
    reentry: 'Re-Entries',
    rebuy: 'Rebuys & Add-Ons',
});

function numeric(raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const value = String(raw).trim();
    return /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : null;
}

export function eventStack(row) {
    const value = String(row.starting_stack ?? '').trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?k)$/i.test(value)) return null;
    const chips = parseChipCount(value);
    return Number.isSafeInteger(chips) && chips > 0 ? chips : null;
}

// A bounty, add-on or a three-part split does not prove an entry fee.
// Only present the operator's fee or a matching two-part entry breakdown.
export function eventFee(row) {
    const fee = numeric(row.fee_pct);
    const total = numeric(row.buy_in);
    if (!total || fee == null || fee >= 100) return null;
    if (row.is_commander_tournament === true) return fee;
    const name = String(row.tournament_name || '');
    if (matchesTournamentFormat(row, 'bounty') || /\b(?:add[ -]?on|rebuy|bonus)\b/i.test(name)) return null;
    const split = name.match(/\$\s*(\d+)\s*\+\s*\$?\s*(\d+)(?![\d.]|,\d)/);
    if (!split || name.split('+').length !== 2 || Number(split[1]) + Number(split[2]) !== total) return null;
    return Math.round(Number(split[2]) * 1000 / total) / 10 === fee ? fee : null;
}

function hasRebuy(row) {
    return [row.tournament_name, row.event_name, row.format, row.rebuy_addon].some(raw => {
        const description = String(raw || '').toLowerCase().replace(/[_‐‑–—-]/g, ' ')
            .replace(/\b(?:no|without)\s+(?:re\s?buys?|add\s?ons?)(?:\s*(?:and|or|\/|&)\s*(?:re\s?buys?|add\s?ons?))?\b/g, '');
        return /\b(?:re\s?buys?|add\s?ons?)\b/.test(description);
    });
}

function matchesExclusion(row, key) {
    if (key === 'rebuy') return hasRebuy(row);
    if (key === 'turbo' && /\b(?:hyper|super)turbo\b/i.test([row.tournament_name, row.structure_speed, row.format].join(' '))) return true;
    return matchesTournamentFormat(row, key);
}

const sortKeys = {
    buyin: row => numeric(row.buy_in),
    guaranteed: row => numeric(row.guaranteed) || null,
    stack: eventStack,
    levels: row => numeric(row.level_duration_minutes) || null,
    fee: eventFee,
};

// Receives only the caller's already-localized, day/game/price-filtered rows.
// No relaxation on empty results. Unknowns never qualify for a numeric bound.
export function selectDailyEvents(rows, preferences, order) {
    const { minStack, minLevels, maxFee, excluded = [] } = preferences;
    const hasStack = minStack != null && minStack !== '';
    const hasLevels = minLevels != null && minLevels !== '';
    const hasFee = maxFee != null && maxFee !== '';
    if ((hasStack && !(numeric(minStack) > 0)) || (hasLevels && !(numeric(minLevels) > 0))
        || (hasFee && (numeric(maxFee) == null || Number(maxFee) > 100))) return [];
    const result = rows.filter(row => {
        if (excluded.some(key => matchesExclusion(row, key))) return false;
        if (hasStack && (eventStack(row) ?? -1) < Number(minStack)) return false;
        if (hasLevels && (sortKeys.levels(row) ?? -1) < Number(minLevels)) return false;
        if (hasFee && (eventFee(row) ?? Infinity) > Number(maxFee)) return false;
        return true;
    });
    if (!Object.hasOwn(sortKeys, order)) return result;
    const direction = order === 'fee' || order === 'buyin' ? 1 : -1;
    return result.map(row => ({ row, value: sortKeys[order](row) }))
        .sort((a, b) => a.value == null || b.value == null
            ? Number(a.value == null) - Number(b.value == null)
            : direction * (a.value - b.value))
        .map(entry => entry.row);
}
