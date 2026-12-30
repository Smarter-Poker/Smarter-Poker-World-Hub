import { listedPlayerMap } from '../../../src/lib/server/listedPlayers.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { hasAuthCredentialHeader } from '../../../src/lib/trivia/authCookieHelper.mjs';
import { toPublicEventStatus, toPublicStandings } from '../../../src/lib/trivia/playerFacingProjections.mjs';

const MONTH_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const VALID_SLOTS = new Set(['all', 'matinee', 'nightly']);
const CHUNK_SIZE = 50;

let cachedServiceClient = null;
function serviceClient() {
    if (!cachedServiceClient) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const key = serviceRoleKeyOrNull('api/trivia/championship');
        if (!url || !key) throw new Error('championship standings server configuration unavailable');
        cachedServiceClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    return cachedServiceClient;
}

function resolveTournamentSlotKey(tournament) {
    const scheduleKey = String(tournament?.schedule_key || '').trim().toLowerCase();
    const localTime = String(tournament?.scheduled_local_time || '').trim();
    if (scheduleKey.startsWith('matinee:') || localTime.startsWith('13:')) {
        return 'matinee';
    }
    return 'nightly';
}

function pointsForRankAndPayout(finalRank, payout) {
    if (finalRank === 1) return 100;
    if (finalRank === 2) return 75;
    if (finalRank === 3 || finalRank === 4) return 50;
    if (finalRank >= 5 && finalRank <= 8) return 30;
    if (finalRank >= 9 && finalRank <= 16) return 15;
    if (payout > 0) return 10;
    return 5;
}

function nextMonthBounds(monthStr) {
    const [year, month] = monthStr.split('-').map(Number);
    const startDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const endDate = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`;
    return { startDate, endDate };
}

async function computeSlotFilteredChampionship(client, { month, slot, limit }) {
    if (!client || typeof client.from !== 'function' || !MONTH_RE.test(month || '')) {
        return null;
    }
    const { startDate, endDate } = nextMonthBounds(month);
    const { data: tournaments, error: tErr } = await client
        .from('trivia_tournaments')
        .select('id, schedule_key, scheduled_local_date, scheduled_local_time, lifecycle_state')
        .eq('schedule_kind', 'public_nightly')
        .eq('lifecycle_state', 'settled')
        .gte('scheduled_local_date', startDate)
        .lt('scheduled_local_date', endDate);
    if (tErr) return { error: tErr };

    const matchingTournaments = (Array.isArray(tournaments) ? tournaments : [])
        .filter((row) => resolveTournamentSlotKey(row) === slot);
    if (matchingTournaments.length === 0) {
        return { settledTournaments: 0, items: [] };
    }

    const tournamentDateById = new Map(
        matchingTournaments.map((row) => [row.id, String(row.scheduled_local_date || '')]),
    );
    const tournamentIds = matchingTournaments.map((row) => row.id);

    const resultsRows = [];
    for (let start = 0; start < tournamentIds.length; start += CHUNK_SIZE) {
        const chunk = tournamentIds.slice(start, start + CHUNK_SIZE);
        const { data: chunkRows, error: resErr } = await client
            .from('trivia_tournament_results')
            .select('tournament_id, entrant_id, display_name, final_rank, payout, correct_total')
            .in('tournament_id', chunk);
        if (resErr) return { error: resErr };
        if (Array.isArray(chunkRows)) resultsRows.push(...chunkRows);
    }

    const entrantIds = Array.from(new Set(resultsRows.map((row) => row.entrant_id).filter(Boolean)));
    const participantByEntrant = new Map();
    for (let start = 0; start < entrantIds.length; start += CHUNK_SIZE) {
        const chunk = entrantIds.slice(start, start + CHUNK_SIZE);
        const { data: entrantRows, error: entErr } = await client
            .from('trivia_tournament_entrants')
            .select('id, participant_id')
            .in('id', chunk);
        if (entErr) return { error: entErr };
        for (const row of Array.isArray(entrantRows) ? entrantRows : []) {
            if (row?.id && row?.participant_id) {
                participantByEntrant.set(row.id, row.participant_id);
            }
        }
    }

    const byParticipant = new Map();
    for (const row of resultsRows) {
        const participantId = participantByEntrant.get(row.entrant_id);
        if (!participantId) continue;
        const key = participantId;
        const finalRank = Math.max(1, Math.trunc(Number(row.final_rank) || 999));
        const payout = Math.max(0, Math.trunc(Number(row.payout) || 0));
        const correctTotal = Math.max(0, Math.trunc(Number(row.correct_total) || 0));
        const pts = pointsForRankAndPayout(finalRank, payout);
        const localDate = tournamentDateById.get(row.tournament_id) || '';

        const existing = byParticipant.get(key);
        if (!existing) {
            byParticipant.set(key, {
                participantId,
                displayName: row.display_name || 'Player',
                latestDate: localDate,
                points: pts,
                wins: finalRank === 1 ? 1 : 0,
                cashes: payout > 0 ? 1 : 0,
                entries: 1,
                totalPayout: payout,
                bestRank: finalRank,
                correctTotal,
            });
            continue;
        }
        existing.points += pts;
        if (finalRank === 1) existing.wins += 1;
        if (payout > 0) existing.cashes += 1;
        existing.entries += 1;
        existing.totalPayout += payout;
        if (finalRank < existing.bestRank) existing.bestRank = finalRank;
        existing.correctTotal += correctTotal;
        if (localDate >= existing.latestDate && row.display_name) {
            existing.latestDate = localDate;
            existing.displayName = row.display_name;
        }
    }

    const listed = await listedPlayerMap(client, [...byParticipant.keys()]);
    const items = Array.from(byParticipant.values())
        .filter(item => listed.has(item.participantId))
        .sort((left, right) => (
            (right.points - left.points)
            || (right.wins - left.wins)
            || (right.totalPayout - left.totalPayout)
            || (left.bestRank - right.bestRank)
            || (right.correctTotal - left.correctTotal)
            || String(left.participantId).localeCompare(String(right.participantId))
        ))
        .slice(0, limit)
        .map((entry, idx) => ({
            rank: idx + 1,
            participantId: entry.participantId,
            displayName: entry.displayName,
            points: entry.points,
            wins: entry.wins,
            cashes: entry.cashes,
            entries: entry.entries,
            totalPayout: entry.totalPayout,
            bestRank: entry.bestRank,
            correctTotal: entry.correctTotal,
            slotKey: slot,
            ...(slot === 'matinee' ? { matineeEvents: entry.entries } : { nightlyEvents: entry.entries }),
        }));

    return {
        settledTournaments: matchingTournaments.length,
        items,
    };
}

export default async function handler(req, res) {
    const reqStartedAt = Date.now();
    res.setHeader('Allow', 'GET');
    res.setHeader('Vary', 'Authorization, Cookie');

    if (req.method !== 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    const rawMonth = typeof req.query?.month === 'string' ? req.query.month.trim() : '';
    if (rawMonth && !MONTH_RE.test(rawMonth)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_month_format' });
    }

    const rawSlot = typeof req.query?.slot === 'string' ? req.query.slot.trim().toLowerCase() : 'all';
    const slot = rawSlot || 'all';
    if (!VALID_SLOTS.has(slot)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_slot' });
    }

    // Horses are players (CLAUDE.md 10.5): standings always rank everyone, and
    // there is no "people only" view to diff against it (ledger 190). Any
    // includeHorses query value is ignored.
    const limitRaw = Number(req.query?.limit);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100) : 50;

    let client;
    try {
        client = serviceClient();
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/championship', operation: 'service_client' }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    let viewerId = null;
    const hasAuthCandidate = hasAuthCredentialHeader(req);
    if (hasAuthCandidate) {
        try {
            const { user } = await getServerUserWithFallback(req, client);
            if (user?.id) viewerId = user.id;
        } catch (_) {
            viewerId = null;
        }
    }

    try {
        const rpcStartedAt = Date.now();
        const [standingsRes, eventRes] = await Promise.all([
            client.rpc('trivia_monthly_championship_standings_v1', {
                p_month: rawMonth || null,
                p_include_horses: true,
                p_limit: limit,
            }),
            client.rpc('trivia_championship_event_status_v1', {
                p_month: rawMonth || null,
                p_viewer_id: viewerId,
            }),
        ]);
        const rpcDur = Math.max(0, Date.now() - rpcStartedAt);

        if (standingsRes.error || eventRes.error) {
            const err = standingsRes.error || eventRes.error;
            try { reportApiError(err, { route: 'trivia/championship', month: rawMonth || 'current' }); } catch (_) {}
            res.setHeader('Cache-Control', 'no-store');
            return res.status(500).json({ success: false, error: 'championship_standings_failed' });
        }

        const data = standingsRes.data;
        const rawEventStatus = eventRes.data;
        if (!data || data.success !== true || !rawEventStatus || rawEventStatus.success !== true) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({
                success: false,
                error: data?.error || rawEventStatus?.error || 'championship_standings_failed',
            });
        }
        // Qualifiers are standings rows; they leave through the same allowlist (ledger 191).
        const eventStatus = toPublicEventStatus(rawEventStatus);
        // Historical award rows can outlive the account. Keep the award
        // records untouched, but never surface an unlisted recipient.
        const listed = await listedPlayerMap(client, [
            ...eventStatus.awards.map(row => row.userId),
            ...eventStatus.qualifiers.map(row => row.participantId),
            ...eventStatus.viewerBadges.map(row => row.userId),
        ]);
        eventStatus.awards = eventStatus.awards.filter(row => listed.has(row.userId));
        eventStatus.qualifiers = eventStatus.qualifiers.filter(row => listed.has(row.participantId));
        eventStatus.viewerBadges = eventStatus.viewerBadges.filter(row => listed.has(row.userId));
        eventStatus.viewer_badges = eventStatus.viewerBadges;

        let standingsPayload = data;
        if (slot !== 'all') {
            try {
                const resolvedMonth = rawMonth || data.month || null;
                const filtered = await computeSlotFilteredChampionship(client, {
                    month: resolvedMonth,
                    slot,
                    limit,
                });
                if (filtered && filtered.error) {
                    try { reportApiError(filtered.error, { route: 'trivia/championship', month: resolvedMonth, slot }); } catch (_) {}
                    res.setHeader('Cache-Control', 'no-store');
                    return res.status(503).json({ success: false, error: 'championship_standings_failed' });
                }
                if (filtered) {
                    standingsPayload = {
                        ...data,
                        slot,
                        settledTournaments: filtered.settledTournaments,
                        items: filtered.items,
                    };
                }
            } catch (slotErr) {
                try { reportApiError(slotErr, { route: 'trivia/championship', slot }); } catch (_) {}
                res.setHeader('Cache-Control', 'no-store');
                return res.status(503).json({ success: false, error: 'championship_standings_failed' });
            }
        }

        if (hasAuthCandidate || viewerId) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, no-store');
        }
        const totalDur = Math.max(0, Date.now() - reqStartedAt);
        res.setHeader('Server-Timing', `rpc;dur=${rpcDur}, total;dur=${totalDur}`);

        return res.status(200).json({
            ...toPublicStandings(standingsPayload),
            slot,
            awards: eventStatus.awards,
            eventStatus,
        });
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/championship' }); } catch (_) {}
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).json({ success: false, error: 'internal_error' });
    }
}
