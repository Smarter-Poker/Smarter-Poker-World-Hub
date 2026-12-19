import { isUuid, PVP_V2_STAKES } from './pvpMatchmakingPolicy.mjs';
import { opponentDisplayName } from './opponentLabel.mjs';

export const formats = Object.freeze({
    rematch: 'Rematch',
    best_of_three: 'Best Of 3',
    best_of_five: 'Best Of 5',
    sudden_death: 'Sudden Death',
});
const format = value => typeof value === 'string' && Object.hasOwn(formats, value);
const validRules = value => typeof value === 'string' && /^pvp\.standard@[1-9][0-9]*$/.test(value);
const uuid = value => isUuid(value) ? value : null;
const statuses = new Set(['available','pending','paired','complete','cancelled','expired']);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

export function runbackArgs(method, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const action = method === 'GET' ? 'status' : input.action;
    if (method !== 'GET' && (method !== 'POST' || !['confirm','cancel'].includes(action))) return null;
    if (action !== 'status' && !uuid(input.sourceMatchId)) return null;
    if (input.sourceMatchId !== undefined && !uuid(input.sourceMatchId)) return null;
    if (action === 'confirm' && (!format(input.format) || !PVP_V2_STAKES.includes(input.stake)
        || !validRules(input.rulesVersion))) return null;
    return {
        p_action: action, p_source_match_id: uuid(input.sourceMatchId),
        p_format: action==='confirm' ? input.format : null,
        p_stake: action==='confirm' ? input.stake : null,
        p_rules_version: action==='confirm' ? input.rulesVersion : null,
    };
}

export function runbackView(raw) {
    if (raw === null) return null;
    if (!raw || !statuses.has(raw.status) || !uuid(raw.sourceMatchId)
        || (raw.format != null && !format(raw.format))
        || (raw.nextFormat != null && !format(raw.nextFormat))) throw new Error('invalid_runback');
    if (raw.status === 'pending' && (!format(raw.format) || !validRules(raw.rulesVersion)
        || !PVP_V2_STAKES.includes(raw.stake))) throw new Error('invalid_runback_terms');
    if (raw.status === 'paired' && !uuid(raw.matchId)) throw new Error('invalid_runback_match');
    return {
        status:raw.status, sourceMatchId:raw.sourceMatchId, matchId:uuid(raw.matchId),
        opponentName:opponentDisplayName({displayName:raw.opponentName}, 'Opponent'),
        format:raw.format ?? null, nextFormat:raw.nextFormat ?? null,
        stake:count(raw.stake), rulesVersion:validRules(raw.rulesVersion)?raw.rulesVersion:null,
        gameNumber:count(raw.gameNumber), bestOf:count(raw.bestOf), myWins:count(raw.myWins),
        opponentWins:count(raw.opponentWins), openPosition:count(raw.openPosition),
        expiresAt:typeof raw.expiresAt==='string' && Number.isFinite(Date.parse(raw.expiresAt)) ? raw.expiresAt : null,
        canConfirm:raw.canConfirm===true, canCancel:raw.canCancel===true, myConfirmed:raw.myConfirmed===true,
    };
}

export function seriesTerms(info, source, quote, selection) {
    if (!info || !quote?.joinsEnabled || !info.canConfirm || info.myConfirmed && info.status==='pending') return null;
    const pending=info.status==='pending';
    const id=pending ? info.sourceMatchId : info.status === "complete" ? info.matchId : source;
    const mode=pending ? info.format : (info.nextFormat || selection);
    const tier=quote.stakes.find(row=>row.stake===info.stake);
    if (!uuid(id) || !format(mode) || !tier || tier.stake>quote.balance
        || (pending && info.rulesVersion!==quote.rulesVersion)) return null;
    return {action:'confirm',sourceMatchId:id,format:mode,stake:tier.stake,rulesVersion:quote.rulesVersion};
}

// While a rematch invitation is pending the screen reads it every few seconds,
// whoever the opponent is: the read is what lets an answer land promptly, and
// the same rhythm for every opponent keeps the screen from telling who is who
// (ledger 193). Never later than just past the invitation's expiry.
export const RUNBACK_PENDING_POLL_MS = 5000;
export function runbackPendingPollMs(msUntilExpiry) {
    const ms = Number(msUntilExpiry);
    if (!Number.isFinite(ms)) return RUNBACK_PENDING_POLL_MS;
    return Math.min(RUNBACK_PENDING_POLL_MS, Math.max(1000, ms + 250));
}
