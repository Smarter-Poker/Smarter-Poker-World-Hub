/**
 * Show-up report for Nightly Trivia events (operators only). Pure arithmetic
 * over rows the server read; it changes nothing and decides nothing.
 *
 * Inputs are plain rows:
 *   tournaments: { tournament_id, scheduled_local_date, start_time, lifecycle_state,
 *                  humans_entered, horses_entered, no_shows }
 *   seats:       { tournament_id, round_number, participant_id, status,
 *                  session_opened_at, answered_count }   (human seats only)
 */
const int = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : 0);
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);

export function buildNightlyShowUpReport({ tournaments = [], seats = [] } = {}) {
    const seatsByEvent = new Map();
    for (const seat of Array.isArray(seats) ? seats : []) {
        if (!seat || !seat.tournament_id) continue;
        if (!seatsByEvent.has(seat.tournament_id)) seatsByEvent.set(seat.tournament_id, []);
        seatsByEvent.get(seat.tournament_id).push(seat);
    }
    return (Array.isArray(tournaments) ? tournaments : []).filter(Boolean).map((event) => {
        const humans = int(event.humans_entered);
        const housePlayers = int(event.horses_entered);
        const eventSeats = seatsByEvent.get(event.tournament_id) || [];
        const rounds = new Map();
        for (const seat of eventSeats) {
            const round = int(seat.round_number);
            if (round < 1) continue;
            if (!rounds.has(round)) rounds.set(round, { round, seated: 0, opened: 0, answered: 0, finished: 0, noShows: 0 });
            const row = rounds.get(round);
            row.seated += 1;
            if (seat.session_opened_at) row.opened += 1;
            if (int(seat.answered_count) > 0) row.answered += 1;
            if (seat.status === 'finished') row.finished += 1;
            if (seat.status === 'no_show') row.noShows += 1;
        }
        const byRound = [...rounds.values()].sort((a, b) => a.round - b.round);
        const first = byRound.find(row => row.round === 1) || { seated: 0, opened: 0, answered: 0, finished: 0, noShows: 0 };
        return {
            tournamentId: event.tournament_id,
            localDate: event.scheduled_local_date || null,
            startTime: event.start_time || null,
            state: event.lifecycle_state || null,
            entrants: humans + housePlayers,
            humans,
            housePlayers,
            // Humans seated in Round 1. Humans with a first-round bye have no seat there.
            roundOneSeated: first.seated,
            roundOneByes: Math.max(0, humans - first.seated),
            openedRoundOne: first.opened,
            answeredAny: first.answered,
            roundOneNoShows: first.noShows,
            showUpRate: pct(first.opened, first.seated),
            humanNoShowsAllRounds: byRound.reduce((sum, row) => sum + row.noShows, 0),
            byRound,
        };
    });
}
