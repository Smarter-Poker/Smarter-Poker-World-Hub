import { useMemo } from 'react';
import { exactDiamonds, participantLabel } from './tournamentModel.mjs';

/**
 * Interactive visual "My Road To The Final" bracket path component.
 *
 * Shows the viewer's round-by-round progression:
 *   - Past defeated (or bye / eliminated) opponents from `myRun.history`
 *   - Current live matchup with live `Q/N` answered progress dots (never grades)
 *   - Projected next-round opponent (resolved from sibling bracket slot when available)
 *   - Optional H2H Rivalry pill (e.g. "2-1 Vs Opponent") when rivalry data matches
 */

function normalizeNameKey(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function findMatchingRivalry(rivalries, opponent) {
    if (!Array.isArray(rivalries) || rivalries.length === 0 || !opponent) return null;
    const oppId = String(opponent.userId || opponent.participantId || opponent.entrantId || '').trim().toLowerCase();
    const oppName = normalizeNameKey(participantLabel(opponent, ''));
    for (const card of rivalries) {
        if (!card || typeof card !== 'object') continue;
        const cardId = String(card.opponentId || '').trim().toLowerCase();
        if (oppId && cardId && oppId === cardId) return card;
        const cardName = normalizeNameKey(card.opponentName);
        if (oppName && cardName && oppName === cardName) return card;
    }
    return null;
}

function resolveProjectedOpponent(bracket, currentMatch, myRun) {
    const currentRound = Number(myRun?.current?.roundNumber || currentMatch?.matchup?.roundNumber || 0);
    if (!currentRound) return null;
    const rawSlot = currentMatch?.matchup?.slot ?? myRun?.current?.slot ?? myRun?.current?.matchIndex;
    if (rawSlot === null || rawSlot === undefined || rawSlot === '' || !Number.isFinite(Number(rawSlot))) {
        return null;
    }
    const mySlot = Math.trunc(Number(rawSlot));
    const siblingSlot = mySlot % 2 === 0 ? mySlot + 1 : mySlot - 1;
    const items = Array.isArray(bracket?.items) ? bracket.items : [];
    const siblingMatch = items.find(
        (m) => Number(m?.roundNumber) === currentRound && Number(m?.slot) === siblingSlot,
    );
    if (!siblingMatch) return null;
    const seats = Array.isArray(siblingMatch.seats) ? siblingMatch.seats : [];
    if (siblingMatch.winnerEntrantId) {
        const winner = seats.find((s) => s?.entrantId === siblingMatch.winnerEntrantId);
        if (winner) return participantLabel(winner);
    }
    const names = seats.map((s) => participantLabel(s, '')).filter(Boolean);
    if (names.length === 2) return `${names[0]} Or ${names[1]}`;
    if (names.length === 1) return names[0];
    return null;
}

function roundTitle(roundNumber, totalRounds) {
    if (totalRounds > 0 && roundNumber === totalRounds) return 'Championship Final';
    if (totalRounds >= 2 && roundNumber === totalRounds - 1) return 'Semifinal';
    if (totalRounds >= 3 && roundNumber === totalRounds - 2) return 'Quarterfinal';
    return `Round ${roundNumber}`;
}

export default function TournamentBracketTree({
    tournament = null,
    summary = null,
    myRun = null,
    currentMatch = null,
    bracket = null,
    session = null,
    rivalries = [],
    onSelectRound = null,
    onJumpToMyMatch = null,
}) {
    const totalRounds = Number(
        summary?.field?.rounds
        || tournament?.format?.rounds
        || (tournament?.bracketCapacity ? Math.round(Math.log2(tournament.bracketCapacity)) : 0),
    );
    const questionsPerRound = Math.max(
        1,
        Number(session?.questionCount || tournament?.format?.questionsPerRound || 5),
    );

    const nodes = useMemo(() => {
        if (!myRun?.entered) return [];
        const history = Array.isArray(myRun.history) ? myRun.history : [];
        const list = [];

        for (const row of history) {
            const roundNumber = Number(row?.roundNumber || 0);
            if (!roundNumber) continue;
            const result = String(row.result || 'resolved').toLowerCase();
            const isWin = result === 'won' || result === 'bye';
            const isLoss = result === 'lost';
            const opponentName = result === 'bye'
                ? 'First-Round Bye'
                : participantLabel(row.opponent, 'Opponent');
            const myCorrect = row.mine?.correct;
            const oppCorrect = row.opponent?.correct;
            const scoreSummary = (myCorrect !== null && myCorrect !== undefined && oppCorrect !== null && oppCorrect !== undefined)
                ? `${exactDiamonds(myCorrect)}-${exactDiamonds(oppCorrect)}`
                : (result === 'bye' ? 'Bye' : isWin ? 'Advanced' : isLoss ? 'Eliminated' : 'Settled');
            list.push({
                key: `history-${roundNumber}-${row.matchupId || 'm'}`,
                roundNumber,
                label: roundTitle(roundNumber, totalRounds),
                status: isWin ? 'won' : isLoss ? 'lost' : 'resolved',
                opponentName,
                detail: scoreSummary,
                isCurrent: false,
            });
        }

        const current = myRun.current || null;
        const currentRound = Number(current?.roundNumber || 0);
        const alreadyInHistory = currentRound > 0 && list.some((n) => n.roundNumber === currentRound);

        if (current && currentRound > 0 && !alreadyInHistory && myRun?.entrant?.status !== 'eliminated') {
            const myAnswered = Number(
                session?.questions
                    ? session.questions.filter((q) => ['answered', 'timeout'].includes(q?.state)).length
                    : current.seat?.answered ?? 0,
            );
            const opponentName = current.opponent
                ? participantLabel(current.opponent, 'Opponent')
                : 'Awaiting Opponent';
            const rivalry = findMatchingRivalry(rivalries, current.opponent);
            list.push({
                key: `current-${currentRound}-${current.matchupId || 'live'}`,
                roundNumber: currentRound,
                label: roundTitle(currentRound, totalRounds),
                status: 'live',
                opponentName,
                answered: Math.min(questionsPerRound, Math.max(0, myAnswered)),
                questionCount: questionsPerRound,
                phase: current.phase || 'live',
                rivalry,
                isCurrent: true,
            });
        }

        const highestRound = list.reduce((max, item) => Math.max(max, item.roundNumber), 0);
        const stillAlive = myRun?.entrant?.status !== 'eliminated' && myRun?.entrant?.status !== 'champion';

        if (stillAlive && totalRounds > 0 && highestRound < totalRounds) {
            const nextRound = highestRound + 1;
            const projectedName = resolveProjectedOpponent(bracket, currentMatch, myRun)
                || (nextRound === totalRounds ? 'Finalist Qualifier' : 'Winner Of Next Pair');
            list.push({
                key: `projected-${nextRound}`,
                roundNumber: nextRound,
                label: roundTitle(nextRound, totalRounds),
                status: 'projected',
                opponentName: projectedName,
                detail: 'Projected Next Opponent',
                isCurrent: false,
            });
            if (nextRound < totalRounds) {
                list.push({
                    key: `final-${totalRounds}`,
                    roundNumber: totalRounds,
                    label: 'Championship Final',
                    status: 'future',
                    opponentName: 'Tournament Title',
                    detail: `${totalRounds - nextRound} More Win${totalRounds - nextRound === 1 ? '' : 's'} To Final`,
                    isCurrent: false,
                });
            }
        }

        return list;
    }, [bracket, currentMatch, myRun, questionsPerRound, rivalries, session, totalRounds]);

    if (!myRun?.entered || nodes.length === 0) return null;

    const currentNode = nodes.find((n) => n.isCurrent) || null;
    const activeRivalry = currentNode?.rivalry || null;

    return (
        <section
            data-tournament-bracket-tree="true"
            aria-label="My Road To The Final"
            style={{
                marginBottom: '14px',
                padding: '14px',
                borderRadius: '10px',
                border: '1px solid #445e77',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: '#f2f7ff' }}>
                        My Road To The Final
                    </h3>
                    {myRun?.entrant?.seed ? (
                        <span
                            style={{
                                padding: '2px 8px',
                                borderRadius: '999px',
                                border: '1px solid #445e77',
                                background: '#040d18',
                                color: '#86daff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            Seed #{exactDiamonds(myRun.entrant.seed)}
                        </span>
                    ) : null}
                    {activeRivalry ? (
                        <span
                            data-h2h-rivalry-pill="true"
                            style={{
                                padding: '3px 10px',
                                borderRadius: '999px',
                                border: '1px solid #86daff',
                                background: '#0a1829',
                                color: '#f2f7ff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`${exactDiamonds(activeRivalry.wins)}-${exactDiamonds(activeRivalry.losses)}${activeRivalry.ties > 0 ? `-${exactDiamonds(activeRivalry.ties)}` : ''} Vs ${activeRivalry.opponentName}`}
                        </span>
                    ) : null}
                </div>
                {typeof onJumpToMyMatch === 'function' ? (
                    <button
                        type="button"
                        className="tc-word"
                        onClick={onJumpToMyMatch}
                        style={{ minHeight: '44px', padding: '6px 12px', fontSize: '12.5px' }}
                    >
                        Focus My Bracket Slot
                    </button>
                ) : null}
            </div>

            <ol
                style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                    gap: '10px',
                }}
            >
                {nodes.map((node) => {
                    const borderColor = node.status === 'won'
                        ? 'rgba(74, 222, 128, 0.6)'
                        : node.status === 'live'
                            ? '#86daff'
                            : node.status === 'lost'
                                ? 'rgba(255, 91, 110, 0.65)'
                                : '#445e77';
                    const statusColor = node.status === 'won'
                        ? '#4ade80'
                        : node.status === 'live'
                            ? '#86daff'
                            : node.status === 'lost'
                                ? '#ff5b6e'
                                : '#bdd0e2';
                    const statusTag = node.status === 'won'
                        ? 'Cleared'
                        : node.status === 'live'
                            ? 'Live Now'
                            : node.status === 'lost'
                                ? 'Eliminated'
                                : node.status === 'projected'
                                    ? 'Next Up'
                                    : 'Final Goal';

                    return (
                        <li key={node.key} style={{ display: 'flex' }}>
                            <button
                                type="button"
                                onClick={() => {
                                    if (typeof onSelectRound === 'function' && node.roundNumber > 0) {
                                        onSelectRound(node.roundNumber);
                                    }
                                }}
                                data-road-node={node.status}
                                style={{
                                    width: '100%',
                                    minHeight: '44px',
                                    textAlign: 'left',
                                    padding: '10px 12px',
                                    borderRadius: '8px',
                                    border: `1px solid ${borderColor}`,
                                    background: node.isCurrent ? '#0a1829' : '#040d18',
                                    color: '#f2f7ff',
                                    cursor: typeof onSelectRound === 'function' ? 'pointer' : 'default',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '5px',
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', width: '100%' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#bdd0e2' }}>{node.label}</span>
                                    <span style={{ fontSize: '12px', fontWeight: 800, color: statusColor }}>{statusTag}</span>
                                </div>
                                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#f2f7ff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {node.status === 'future' ? node.opponentName : `Vs ${node.opponentName}`}
                                </div>
                                {node.isCurrent ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#86daff', fontVariantNumeric: 'tabular-nums' }}>
                                            {`Q${node.answered}/${node.questionCount}`}
                                        </span>
                                        <span
                                            aria-label={`${node.answered} Of ${node.questionCount} Questions Answered`}
                                            style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}
                                        >
                                            {Array.from({ length: Math.min(10, node.questionCount) }, (_, idx) => (
                                                <span
                                                    key={idx}
                                                    style={{
                                                        width: '8px',
                                                        height: '8px',
                                                        borderRadius: '999px',
                                                        background: idx < node.answered ? '#4ade80' : '#243951',
                                                        border: idx < node.answered ? '1px solid #4ade80' : '1px solid #445e77',
                                                        display: 'inline-block',
                                                    }}
                                                />
                                            ))}
                                        </span>
                                    </div>
                                ) : (
                                    <div style={{ fontSize: '12px', color: '#bdd0e2' }}>{node.detail}</div>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
