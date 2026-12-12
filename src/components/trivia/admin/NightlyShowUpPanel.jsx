import { useEffect, useState } from 'react';

function readToken() {
    try {
        return JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || null;
    } catch {
        return null;
    }
}

const cell = { padding: '6px 8px', borderBottom: '1px solid #445e77', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const head = { ...cell, color: '#9ab0c7', fontWeight: 700, fontSize: '12px' };
const left = { textAlign: 'left' };

function chicago(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
}

/**
 * Operator panel: who actually showed up to each recent Nightly. Read-only.
 * Rendered inside the Trivia operations page, which already gates on the
 * operator role; the API re-checks it.
 */
export default function NightlyShowUpPanel() {
    const [state, setState] = useState({ loading: true, events: [], error: '' });
    const [openId, setOpenId] = useState('');

    useEffect(() => {
        let active = true;
        const token = readToken();
        if (!token) {
            setState({ loading: false, events: [], error: 'Sign In Again To Load The Show-Up Report.' });
            return undefined;
        }
        fetch('/api/admin/trivia-nightly-showup', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
            .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
            .then(({ response, body }) => {
                if (!active) return;
                if (!response.ok || body?.success !== true) {
                    setState({ loading: false, events: [], error: `Show-Up Report Unavailable (${body?.error || response.status}).` });
                    return;
                }
                setState({ loading: false, events: Array.isArray(body.events) ? body.events : [], error: '' });
            })
            .catch(() => { if (active) setState({ loading: false, events: [], error: 'Show-Up Report Unavailable (Network).' }); });
        return () => { active = false; };
    }, []);

    if (state.loading) return <p style={{ margin: 0, color: '#bdd0e2' }}>Loading Show-Up Report</p>;
    if (state.error) return <p style={{ margin: 0, color: '#ff5b6e' }} role="alert">{state.error}</p>;
    if (state.events.length === 0) return <p style={{ margin: 0, color: '#bdd0e2' }}>No Nightly Event Has Gone Live Yet.</p>;

    return (
        <div data-nightly-showup-report="true" style={{ maxWidth: '100%' }}>
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', color: '#f2f7ff', fontSize: '13px' }}>
                <thead>
                    <tr>
                        <th style={{ ...head, ...left }} scope="col">Event (CT)</th>
                        <th style={head} scope="col">Entrants</th>
                        <th style={head} scope="col">Humans</th>
                        <th style={head} scope="col">House Players</th>
                        <th style={head} scope="col">Humans Seated R1</th>
                        <th style={head} scope="col">Opened R1</th>
                        <th style={head} scope="col">Answered 1+</th>
                        <th style={head} scope="col">R1 No-Shows</th>
                        <th style={head} scope="col">Show-Up Rate</th>
                        <th style={head} scope="col">By Round</th>
                    </tr>
                </thead>
                <tbody>
                    {state.events.map((event) => (
                        <tr key={event.tournamentId}>
                            <th style={{ ...cell, ...left, fontWeight: 700 }} scope="row">{chicago(event.startTime) || event.localDate} <span style={{ color: '#9ab0c7', fontWeight: 500 }}>{event.state}</span></th>
                            <td style={cell}>{event.entrants}</td>
                            <td style={cell}>{event.humans}</td>
                            <td style={cell}>{event.housePlayers}</td>
                            <td style={cell}>{event.roundOneSeated}{event.roundOneByes > 0 ? ` (+${event.roundOneByes} Bye)` : ''}</td>
                            <td style={cell}>{event.openedRoundOne}</td>
                            <td style={cell}>{event.answeredAny}</td>
                            <td style={{ ...cell, color: event.roundOneNoShows > 0 ? '#ff5b6e' : '#f2f7ff' }}>{event.roundOneNoShows}</td>
                            <td style={{ ...cell, color: event.showUpRate !== null && event.showUpRate >= 80 ? '#4ade80' : '#f2f7ff' }}>{event.showUpRate === null ? 'No Humans' : `${event.showUpRate}%`}</td>
                            <td style={cell}>
                                <button
                                    type="button"
                                    className="sd-button"
                                    style={{ minHeight: '44px', padding: '6px 10px' }}
                                    aria-expanded={openId === event.tournamentId}
                                    disabled={event.byRound.length === 0}
                                    onClick={() => setOpenId(openId === event.tournamentId ? '' : event.tournamentId)}
                                >
                                    {openId === event.tournamentId ? 'Hide' : 'Show'}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
                </table>
            </div>
            {state.events.filter(event => event.tournamentId === openId).map((event) => (
                <div key={event.tournamentId} style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', maxWidth: '100%', marginTop: '10px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', color: '#f2f7ff', fontSize: '13px' }} aria-label="Humans By Round">
                        <thead>
                            <tr>
                                <th style={{ ...head, ...left }} scope="col">Round</th>
                                <th style={head} scope="col">Humans Seated</th>
                                <th style={head} scope="col">Opened</th>
                                <th style={head} scope="col">Answered 1+</th>
                                <th style={head} scope="col">Finished</th>
                                <th style={head} scope="col">No-Shows</th>
                            </tr>
                        </thead>
                        <tbody>
                            {event.byRound.map((row) => (
                                <tr key={row.round}>
                                    <th style={{ ...cell, ...left }} scope="row">Round {row.round}</th>
                                    <td style={cell}>{row.seated}</td>
                                    <td style={cell}>{row.opened}</td>
                                    <td style={cell}>{row.answered}</td>
                                    <td style={cell}>{row.finished}</td>
                                    <td style={cell}>{row.noShows}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ))}
        </div>
    );
}
