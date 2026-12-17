/**
 * Pure ESM PvP Rivalry & Opponent Identity helpers.
 *
 * Shared by server API routes (`pages/api/trivia/pvp/rivalries.js`) and client
 * PvP views (`src/components/trivia/pvp/pvpModel.mjs`) without pulling UI
 * components into backend handlers.
 */

import { opponentDisplayName } from './opponentLabel.mjs';
import { isPvpOpponentKey, pvpAvatarUrl } from './pvpMatchmakingPolicy.mjs';

export function isPvpHorseOpponent(opponentOrRow) {
    if (!opponentOrRow || typeof opponentOrRow !== 'object') return false;
    const opponent = opponentOrRow.opponent && typeof opponentOrRow.opponent === 'object'
        ? opponentOrRow.opponent
        : opponentOrRow;
    const matchType = String(
        opponentOrRow.match_type ?? opponentOrRow.matchType ?? opponentOrRow.kind ?? '',
    ).trim().toLowerCase();
    const displayName = String(
        opponent?.displayName ?? opponent?.display_name ?? opponent?.label ?? '',
    ).trim().toLowerCase();
    return Boolean(
        opponent?.isHorse === true
        || opponent?.is_horse === true
        || opponent?.kind === 'horse'
        || matchType === 'human_horse'
        || matchType === 'horse'
        || displayName === 'smarter horse',
    );
}

export function resolvePvpOpponentKey(opponentOrRow) {
    if (!opponentOrRow || typeof opponentOrRow !== 'object') return null;
    const opponent = opponentOrRow.opponent && typeof opponentOrRow.opponent === 'object'
        ? opponentOrRow.opponent
        : opponentOrRow;
    const key = opponent.opponentKey ?? opponent.opponent_key ?? opponentOrRow.opponentKey;
    if (isPvpOpponentKey(key)) return key;
    const idCandidates = [
        opponent?.id,
        opponent?.userId,
        opponent?.user_id,
        opponentOrRow.opponentId,
        opponentOrRow.opponent_id,
    ];
    for (const candidate of idCandidates) {
        if (typeof candidate === 'string' && candidate.trim().length > 0) {
            return candidate.trim();
        }
    }
    const name = String(
        opponent?.displayName ?? opponent?.display_name ?? opponentOrRow.opponentName ?? opponentOrRow.opponent_name ?? '',
    ).trim();
    if (!name) return null;
    const lower = name.toLowerCase();
    if (lower === 'player' || lower === 'smarter horse') return null;
    return name;
}

// Compatibility with historical rows. Every current response has a viewer-scoped key.
export function buildPvpRivalryCards(historyRows, { maxCards = 4 } = {}) {
    if (!Array.isArray(historyRows) || historyRows.length === 0) return [];
    const safeLimit = Number.isInteger(maxCards) && maxCards > 0 ? maxCards : 4;

    const byKey = new Map();
    for (const row of historyRows) {
        if (!row || typeof row !== 'object') continue;

        const key = resolvePvpOpponentKey(row);
        if (!key) continue;
        const normKey = key.toLowerCase();

        const opponent = row.opponent && typeof row.opponent === 'object' ? row.opponent : null;
        const rawName = opponentDisplayName({
            displayName: opponent?.displayName ?? opponent?.display_name ?? row.opponentName ?? row.opponent_name,
        });
        if (!isPvpOpponentKey(key) && rawName === 'Player') continue;
        const outcome = String(row.outcome || '').trim().toLowerCase();
        const rawNet = row.net ?? row.netDiamonds ?? row.net_diamonds;
        const netValue = rawNet !== null && rawNet !== undefined && rawNet !== '' && Number.isFinite(Number(rawNet))
            ? Math.trunc(Number(rawNet))
            : 0;
        const rawStake = Number(row.stake ?? row.lastStakeAmount ?? row.lastStake);
        const stakeValue = Number.isInteger(rawStake) && rawStake > 0 ? rawStake : null;
        const settledAt = typeof row.settledAt === 'string' && row.settledAt.trim() ? row.settledAt.trim() : null;
        const settledMs = settledAt ? Date.parse(settledAt) : NaN;
        const rawMatchId = [row.matchId, row.match_id, row.lastMatchId, row.last_match_id]
            .find((val) => typeof val === 'string' && val.trim().length > 0);
        const matchIdValue = rawMatchId ? rawMatchId.trim() : null;

        const existing = byKey.get(normKey);
        if (!existing) {
            byKey.set(normKey, {
                opponentKey: key,
                isHorse: isPvpHorseOpponent(row),
                avatarUrl: pvpAvatarUrl(opponent?.avatarUrl ?? opponent?.avatar_url),
                opponentName: rawName,
                played: 1,
                wins: outcome === 'win' ? 1 : 0,
                losses: outcome === 'loss' ? 1 : 0,
                ties: outcome === 'tie' ? 1 : 0,
                netDiamonds: netValue,
                lastStake: stakeValue,
                lastStakeAmount: stakeValue,
                lastMatchId: matchIdValue,
                lastOutcome: outcome || 'resolved',
                lastPlayedAt: settledAt,
                _lastPlayedMs: Number.isFinite(settledMs) ? settledMs : 0,
            });
            continue;
        }

        existing.played += 1;
        if (outcome === 'win') existing.wins += 1;
        else if (outcome === 'loss') existing.losses += 1;
        else if (outcome === 'tie') existing.ties += 1;
        existing.netDiamonds += netValue;

        const candidateMs = Number.isFinite(settledMs) ? settledMs : 0;
        if (candidateMs > existing._lastPlayedMs) {
            existing._lastPlayedMs = candidateMs;
            existing.opponentName = rawName;
            existing.avatarUrl = pvpAvatarUrl(opponent?.avatarUrl ?? opponent?.avatar_url);
            existing.lastPlayedAt = settledAt;
            if (stakeValue) {
                existing.lastStake = stakeValue;
                existing.lastStakeAmount = stakeValue;
            }
            if (matchIdValue) existing.lastMatchId = matchIdValue;
            if (outcome) existing.lastOutcome = outcome;
        } else {
            if (!existing.lastStake && stakeValue) {
                existing.lastStake = stakeValue;
                existing.lastStakeAmount = stakeValue;
            }
            if (!existing.lastMatchId && matchIdValue) {
                existing.lastMatchId = matchIdValue;
            }
        }
    }

    return Array.from(byKey.values())
        .sort((left, right) => (
            (right.played - left.played)
            || (right._lastPlayedMs - left._lastPlayedMs)
            || (Math.abs(right.netDiamonds) - Math.abs(left.netDiamonds))
            || left.opponentName.localeCompare(right.opponentName)
        ))
        .slice(0, safeLimit)
        .map(({ _lastPlayedMs, ...card }) => card);
}
