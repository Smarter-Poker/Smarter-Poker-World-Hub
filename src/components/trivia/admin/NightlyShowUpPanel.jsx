import { useCallback, useEffect, useRef, useState } from 'react';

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

function chicagoDateTime(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return { label: '', hour24: null };
    const datePart = date.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
    const timePart = date.toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
    const hourStr = date.toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false });
    const hour24 = Number.parseInt(hourStr, 10);
    return {
        label: `${datePart} · ${timePart}`,
        hour24: Number.isFinite(hour24) ? hour24 : null,
    };
}

function resolveShowUpSlotBadge(event, hour24) {
    if (event?.slotKey === 'matinee' || event?.localStartTime === '13:00' || String(event?.scheduleKey || '').startsWith('matinee:')) {
        return { label: '1 PM Matinee', color: '#86daff' };
    }
    if (event?.slotKey === 'nightly' || event?.localStartTime === '20:00' || String(event?.scheduleKey || '').startsWith('nightly:')) {
        return { label: '8 PM Nightly', color: '#4ade80' };
    }
    if (hour24 !== null && hour24 < 17) {
        return { label: '1 PM Matinee', color: '#86daff' };
    }
    return { label: '8 PM Nightly', color: '#4ade80' };
}

/**
 * Operator panel: who actually showed up to each recent Matinee / Nightly. Read-only.
 * Rendered inside the Trivia operations page, which already gates on the
 * operator role; the API re-checks it.
 */
export default function NightlyShowUpPanel({ fetchWithAuth = null }) {
    const [state, setState] = useState({ loading: true, events: [], error: '', sessionExpired: false });
    const [openId, setOpenId] = useState('');
    const reqIdRef = useRef(0);

    const loadShowUp = useCallback(async () => {
        const reqId = reqIdRef.current + 1;
        reqIdRef.current = reqId;
        setState((prev) => ({ ...prev, loading: true, error: '', sessionExpired: false }));
        try {
            let response;
            if (typeof fetchWithAuth === 'function') {
                const raw = await fetchWithAuth('/api/admin/trivia-nightly-showup', { cache: 'no-store' });
                response = raw && typeof raw === 'object' && 'response' in raw ? raw.response : raw;
            } else {
                const token = readToken();
                if (!token) {
                    if (reqIdRef.current === reqId) {
                        setState({ loading: false, events: [], error: 'Operator Session Expired. Please Sign In Again.', sessionExpired: true });
                    }
                    return;
                }
                response = await fetch('/api/admin/trivia-nightly-showup', {
                    headers: { Authorization: `Bearer ${token}` },
                    cache: 'no-store',
                });
            }
            if (reqIdRef.current !== reqId) return;
            if (!response || response.status === 401) {
                setState({ loading: false, events: [], error: 'Operator Session Expired. Please Sign In Again.', sessionExpired: true });
                return;
            }
            const body = typeof response.json === 'function' ? await response.json().catch(() => null) : null;
            if (reqIdRef.current !== reqId) return;
            if (!response.ok || body?.success !== true) {
                setState({ loading: false, events: [], error: `Show-Up Report Unavailable (${body?.error || response.status}).`, sessionExpired: false });
                return;
            }
            setState({ loading: false, events: Array.isArray(body.events) ? body.events : [], error: '', sessionExpired: false });
        } catch {
            if (reqIdRef.current === reqId) {
                setState({ loading: false, events: [], error: 'Show-Up Report Unavailable (Network).', sessionExpired: false });
            }
        }
    }, [fetchWithAuth]);

    useEffect(() => {
        void loadShowUp();
        return () => { reqIdRef.current += 1; };
    }, [loadShowUp]);

    if (state.loading && state.events.length === 0) return <p style={{ margin: 0, color: '#bdd0e2' }}>Loading Show-Up Report...</p>;
    if (state.error) {
        return (
            <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <p style={{ margin: 0, color: '#ff5b6e' }}>{state.error}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {state.sessionExpired ? (
                        <a
                            href="/auth/login?redirect=%2Fadmin%2Ftrivia-operations"
                            className="sd-button sd-primary"
                            style={{ minHeight: '44px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
                        >
                            Sign In Again
                        </a>
                    ) : null}
                    <button
                        type="button"
                        className="sd-button"
                        onClick={() => void loadShowUp()}
                        style={{ minHeight: '44px', padding: '6px 12px' }}
                    >
                        Retry Show-Up Report
                    </button>
                </div>
            </div>
        );
    }
    if (state.events.length === 0) {
        return (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <p style={{ margin: 0, color: '#bdd0e2' }}>No Tournament Event Has Gone Live Yet.</p>
                <button
                    type="button"
                    className="sd-button"
                    onClick={() => void loadShowUp()}
                    style={{ minHeight: '44px', padding: '6px 12px' }}
                >
                    Refresh
                </button>
            </div>
        );
    }

    return (
        <div data-nightly-showup-report="true" style={{ maxWidth: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
                <button
                    type="button"
                    className="sd-button"
                    disabled={state.loading}
                    onClick={() => void loadShowUp()}
                    style={{ minHeight: '44px', padding: '6px 12px', fontSize: '12.5px' }}
                >
                    {state.loading ? 'Refreshing...' : 'Refresh Show-Up Report'}
                </button>
            </div>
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
                    {state.events.map((event) => {
                        const ct = chicagoDateTime(event.startTime);
                        const slotBadge = resolveShowUpSlotBadge(event, ct.hour24);
                        return (
                        <tr key={event.tournamentId}>
                            <th style={{ ...cell, ...left, fontWeight: 700 }} scope="row">
                                <span>{ct.label || event.localDate}</span>{' '}
                                <span
                                    data-showup-slot-badge={slotBadge.label === '1 PM Matinee' ? 'matinee' : 'nightly'}
                                    style={{
                                        display: 'inline-block',
                                        padding: '2px 7px',
                                        borderRadius: '999px',
                                        border: `1px solid ${slotBadge.color}`,
                                        color: slotBadge.color,
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        marginRight: '4px',
                                    }}
                                >
                                    {slotBadge.label}
                                </span>
                                <span style={{ color: '#9ab0c7', fontWeight: 500 }}>{event.state}</span>
                            </th>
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
                        );
                    })}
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
