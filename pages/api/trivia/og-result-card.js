import { opponentDisplayName } from '../../../src/lib/trivia/opponentLabel.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { buildResultCardSvg, isValidTriviaUuid } from '../../../src/lib/trivia/socialGrowthHelpers.mjs';

let cachedServiceClient = null;
function serviceClient() {
    if (!cachedServiceClient) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error('og result card server configuration unavailable');
        cachedServiceClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    return cachedServiceClient;
}

export function resolveOgPlayerLabel(profile) {
    return opponentDisplayName({ display_name: profile?.display_name?.trim() || profile?.username });
}

function sendSvg(res, svg, cacheHeader = 'public, no-store') {
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Cache-Control', cacheHeader);
    return res.status(200).send(svg);
}

/**
 * The settled record behind a result card: `{ card }`, or `{ status, error }`.
 * The picture, its PNG version (/api/og/tool-card?tool=trivia-result) and the
 * share page (/share/trivia) all read it here, so they cannot disagree.
 */
export async function loadVerifiedCard({
    sessionId: rawSessionId = '', matchId: rawMatchId = '', tournamentId: rawTournamentId = '', entryId: rawEntryId = '',
}) {
    let client;
    try {
        client = serviceClient();
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/og-result-card', operation: 'service_client' }); } catch (_) {}
        return { status: 503, error: 'server_configuration_unavailable' };
    }

    try {
        if (rawSessionId) {
            const { data: session, error: sessionErr } = await client
                .from('trivia_sessions')
                .select('id, user_id, mode, status, score, correct_count, diamonds_awarded, question_ids, submitted_at, settlement_result')
                .eq('id', rawSessionId)
                .in('status', ['submitted', 'completed', 'expired'])
                .maybeSingle();

            if (sessionErr) {
                try { reportApiError(sessionErr, { route: 'trivia/og-result-card', sessionId: rawSessionId }); } catch (_) {}
                return { status: 500, error: 'verified_result_lookup_failed' };
            }

            if (!session) {
                return { status: 404, error: 'verified_result_not_found' };
            }

            const [profileRes, streakRes] = await Promise.all([
                session.user_id
                    ? client
                        .from('hub_listed_profiles')
                        .select('display_name, username')
                        .eq('id', session.user_id)
                        .maybeSingle()
                    : Promise.resolve({ data: null }),
                session.user_id
                    ? client
                        .from('trivia_streaks')
                        .select('current_streak')
                        .eq('user_id', session.user_id)
                        .maybeSingle()
                    : Promise.resolve({ data: null }),
            ]);

            if (profileRes.error) throw profileRes.error;
            if (session.user_id && !profileRes.data) return { status: 404, error: 'verified_result_not_found' };
            const sr = session.settlement_result && typeof session.settlement_result === 'object'
                ? session.settlement_result
                : null;
            const gradedFromSettlement = Number(
                sr?.gradedTotal ?? sr?.graded_total ?? sr?.totalQuestions ?? sr?.total_questions ?? sr?.answeredCount,
            );
            const rawTotal = Array.isArray(session.question_ids) ? session.question_ids.length : 0;
            const totalQuestions = Number.isFinite(gradedFromSettlement) && gradedFromSettlement > 0
                ? Math.trunc(gradedFromSettlement)
                : rawTotal;
            const correctCount = Math.max(0, Number(session.correct_count) || 0);
            const diamondsAwarded = Math.max(0, Number(session.diamonds_awarded) || 0);
            const currentStreak = Math.max(0, Number(streakRes?.data?.current_streak) || 0);
            const playerLabel = resolveOgPlayerLabel(profileRes?.data);

            // Ignore all client-supplied score/mode/diamonds/player params for DB-verified sessions.
            return { card: {
                mode: session.mode || 'daily',
                score: correctCount,
                total: totalQuestions,
                diamonds: diamondsAwarded,
                streak: currentStreak,
                player: playerLabel,
                verified: true,
                verificationId: session.id.slice(0, 8),
            } };
        }

        if (rawTournamentId && rawEntryId) {
            const [entryRes, tournamentRes] = await Promise.all([
                client
                    .from('trivia_tournament_entrants')
                    .select('id, tournament_id, participant_id, display_name, entry_state, eliminated_round, final_rank, final_payout')
                    .eq('id', rawEntryId)
                    .eq('tournament_id', rawTournamentId)
                    .maybeSingle(),
                client
                    .from('trivia_tournaments')
                    .select('id, name, total_rounds, bracket_capacity, lifecycle_state')
                    .eq('id', rawTournamentId)
                    .maybeSingle(),
            ]);

            if (entryRes.error || tournamentRes.error) {
                try { reportApiError(entryRes.error || tournamentRes.error, { route: 'trivia/og-result-card', tournamentId: rawTournamentId, entryId: rawEntryId }); } catch (_) {}
                return { status: 500, error: 'verified_result_lookup_failed' };
            }

            const entry = entryRes.data;
            const tourney = tournamentRes.data;
            const isSettledEntry = Boolean(
                entry
                && tourney
                && entry.entry_state === 'entered'
                && (
                    tourney.lifecycle_state === 'settled'
                    || entry.eliminated_round != null
                    || entry.final_rank != null
                ),
            );
            if (!isSettledEntry) {
                return { status: 404, error: 'verified_result_not_found' };
            }

            let playerLabel = opponentDisplayName(entry, 'Smarter.Poker Finalist');
            if (entry.participant_id) {
                const { data: profile, error } = await client
                    .from('hub_listed_profiles')
                    .select('display_name, username')
                    .eq('id', entry.participant_id)
                    .maybeSingle();
                if (error) throw error;
                if (!profile) return { status: 404, error: 'verified_result_not_found' };
                playerLabel = resolveOgPlayerLabel(profile);
            }

            const rank = Number(entry.final_rank);
            const fieldSize = Math.max(2, Number(tourney.bracket_capacity) || 2);
            const inferredRounds = Math.max(1, Math.round(Math.log2(fieldSize)));
            const totalRounds = Math.max(1, Number(tourney.total_rounds) || inferredRounds);
            const eliminatedRound = Number(entry.eliminated_round);
            const roundsSurvived = Number.isFinite(rank) && rank === 1
                ? totalRounds
                : (Number.isFinite(eliminatedRound) && eliminatedRound >= 1
                    ? Math.max(0, Math.min(totalRounds, Math.trunc(eliminatedRound) - 1))
                    : 0);
            const payout = Math.max(0, Number(entry.final_payout) || 0);
            const rankLabel = Number.isFinite(rank) && rank > 0
                ? `${playerLabel} | #${Math.trunc(rank)} Of ${fieldSize}`
                : `${playerLabel} | ${fieldSize}-Player Field`;

            return { card: {
                mode: 'tournament',
                score: roundsSurvived,
                total: totalRounds,
                diamonds: payout,
                streak: 0,
                player: rankLabel,
                verified: true,
                verificationId: entry.id.slice(0, 8),
            } };
        }

        // DB-verified settled PvP match card
        const { data: match, error: matchErr } = await client
            .from('trivia_pvp_matches')
            .select('id, status, player1_id, player2_id, player1_score, player2_score, winner_id, stake_amount, questions, completed_at')
            .eq('id', rawMatchId)
            .in('status', ['complete', 'completed'])
            .maybeSingle();

        if (matchErr) {
            try { reportApiError(matchErr, { route: 'trivia/og-result-card', matchId: rawMatchId }); } catch (_) {}
            return { status: 500, error: 'verified_result_lookup_failed' };
        }

        if (!match) {
            return { status: 404, error: 'verified_result_not_found' };
        }

        const featuredPlayerId = match.winner_id || match.player1_id || null;
        const isPlayer2 = Boolean(featuredPlayerId && match.player2_id && featuredPlayerId === match.player2_id);
        const verifiedScore = Math.max(0, Number(isPlayer2 ? match.player2_score : match.player1_score) || 0);
        const totalQuestions = Array.isArray(match.questions) && match.questions.length > 0 ? match.questions.length : 20;
        const verifiedDiamonds = match.winner_id && Number.isFinite(Number(match.stake_amount))
            ? Math.max(0, Math.round(Number(match.stake_amount) * 2 * 0.9))
            : 0;

        let playerLabel = 'Smarter.Poker Player';
        if (featuredPlayerId) {
            const { data: profile, error } = await client
                .from('hub_listed_profiles')
                .select('display_name, username')
                .eq('id', featuredPlayerId)
                .maybeSingle();
            if (error) throw error;
            if (!profile) return { status: 404, error: 'verified_result_not_found' };
            playerLabel = resolveOgPlayerLabel(profile);
        }

        return { card: {
            mode: 'pvp',
            score: verifiedScore,
            total: totalQuestions,
            diamonds: verifiedDiamonds,
            streak: 0,
            player: playerLabel,
            verified: true,
            verificationId: match.id.slice(0, 8),
        } };
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/og-result-card', sessionId: rawSessionId, matchId: rawMatchId }); } catch (_) {}
        return { status: 500, error: 'internal_error' };
    }
}

export default async function handler(req, res) {
    res.setHeader('Allow', 'GET');
    if (req.method !== 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

    if (
        Array.isArray(req.query?.sessionId)
        || Array.isArray(req.query?.matchId)
        || Array.isArray(req.query?.tournamentId)
        || Array.isArray(req.query?.entryId)
    ) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_record_id' });
    }

    const rawSessionId = typeof req.query?.sessionId === 'string' ? req.query.sessionId.trim() : '';
    const rawMatchId = typeof req.query?.matchId === 'string' ? req.query.matchId.trim() : '';
    const rawTournamentId = typeof req.query?.tournamentId === 'string' ? req.query.tournamentId.trim() : '';
    const rawEntryId = typeof req.query?.entryId === 'string' ? req.query.entryId.trim() : '';

    if (
        (rawSessionId && !isValidTriviaUuid(rawSessionId))
        || (rawMatchId && !isValidTriviaUuid(rawMatchId))
        || (rawTournamentId && !isValidTriviaUuid(rawTournamentId))
        || (rawEntryId && !isValidTriviaUuid(rawEntryId))
        || (Boolean(rawTournamentId) !== Boolean(rawEntryId))
    ) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ success: false, error: 'invalid_record_id' });
    }

    if (rawSessionId || rawMatchId || (rawTournamentId && rawEntryId)) {
        const { card, status, error } = await loadVerifiedCard({
            sessionId: rawSessionId, matchId: rawMatchId, tournamentId: rawTournamentId, entryId: rawEntryId,
        });
        if (error) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(status).json({ success: false, error });
        }
        if (req.query?.format === 'json') {
            res.setHeader('Cache-Control', 'public, no-store');
            return res.status(200).json(card);
        }
        return sendSvg(res, buildResultCardSvg(card));
    }

    // Raw query-param preview without a verified settled DB record: explicitly stamped SAMPLE PREVIEW | UNVERIFIED.
    const svg = buildResultCardSvg({
        mode: req.query?.mode,
        score: req.query?.score,
        total: req.query?.total,
        diamonds: req.query?.diamonds,
        streak: req.query?.streak,
        player: req.query?.player,
        grid: req.query?.grid,
        verified: false,
    });
    return sendSvg(res, svg);
}
