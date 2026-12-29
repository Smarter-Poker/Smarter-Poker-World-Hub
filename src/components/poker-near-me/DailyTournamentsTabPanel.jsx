/**
 * DailyTournamentsTabPanel — Extracted from poker-near-me.js renderDailyTournaments()
 * Daily tournament listing with day selector, game type chips, and filters.
 */
import React, { useEffect, useState } from 'react';
import DiscoveryNextSteps from './DiscoveryNextSteps';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import NextStartingEventBanner from './NextStartingEventBanner';
import TournamentFormatSelect from './TournamentFormatSelect';
import { matchesTournamentFormat, registrationLabel, computeEntriesToCover, describeLateRegWindow } from '../../lib/poker-near-me/tournamentValue.mjs';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PAGE_SIZE = 50;

// Guarantees are the number players drive on — never round them UP.
// toFixed(0) turned a $1,500 GTD into "$2K" and a $1.5M GTD into "$2M".
// One decimal is kept whenever the value is not a clean multiple.
function formatMoney(amount) {
    if (!amount) return '';
    const num = Number(amount);
    if (!Number.isFinite(num)) return '';
    if (num >= 1000000) {
        const m = num / 1000000;
        return '$' + (num % 1000000 === 0 ? m.toFixed(0) : m.toFixed(1)) + 'M';
    }
    if (num >= 1000) {
        const k = num / 1000;
        return '$' + (num % 1000 === 0 ? k.toFixed(0) : k.toFixed(1)) + 'K';
    }
    return '$' + num.toLocaleString();
}

// Buy-in can arrive null/empty/non-numeric from the scrapers — never render a bare '$'
function formatBuyIn(amount) {
    if (amount === null || amount === undefined || amount === '') return 'TBD';
    const num = Number(amount);
    if (!Number.isFinite(num)) return 'TBD';
    return '$' + num.toLocaleString();
}

function formatGameType(raw) {
    if (!raw) return 'NLH';
    const lower = raw.toLowerCase();
    if (lower === 'holdem' || lower === 'hold\'em' || lower === 'texas hold\'em') return 'Hold\'em';
    if (lower === 'nlh' || lower === 'no limit holdem' || lower === 'no limit hold\'em') return 'NLH';
    if (lower === 'plo' || lower === 'omaha') return 'PLO';
    if (lower === 'horse') return 'HORSE';
    if (lower === 'mixed') return 'Mixed';
    if (lower === 'stud') return 'Stud';
    if (lower === 'deepstack' || lower === 'deep stack') return 'Deep Stack';
    return raw.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function DailyTournamentsTabPanel({
    dailyTournaments,
    filters,
    setFilters,
    fetchDailyTournaments,
}) {
    const dtGameType = filters.hubDailyGameType || 'all';
    const dtMinBuyin = filters.hubDailyMinBuyin || '';
    const dtMaxBuyin = filters.hubDailyMaxBuyin || '';
    const dtMinGtd = filters.hubDailyMinGtd || '';
    const [formatFilter, setFormatFilter] = useState('all');
    const dtSort = filters.hubDailySort || 'time';
    const [nowTick, setNowTick] = useState(null);
    useEffect(() => {
        const refreshClock = () => setNowTick(new Date());
        refreshClock();
        const timer = setInterval(refreshClock, 60000);
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', refreshClock);
        return () => {
            clearInterval(timer);
            if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', refreshClock);
        };
    }, []);

    // UX FIX: the list used to be hard-capped at 50 with no way to reach the rest,
    // while the counter above advertised the full (unsliced) total.
    const [renderLimit, setRenderLimit] = React.useState(PAGE_SIZE);

    // UX FIX: switching days fires an async fetch with no loading signal, so the panel
    // showed the previous day's rows (silently attributed to the new day) or flashed
    // "No daily tournaments match your filters". Track the pending day locally and show
    // skeletons until fresh data lands (or the safety timeout fires).
    const [pendingDay, setPendingDay] = React.useState(null);
    const pendingTimerRef = React.useRef(null);

    const clearPending = React.useCallback(() => {
        if (pendingTimerRef.current) {
            clearTimeout(pendingTimerRef.current);
            pendingTimerRef.current = null;
        }
        setPendingDay(null);
    }, []);

    // Fresh data arrived — drop the pending flag and start the list from the top again.
    React.useEffect(() => {
        clearPending();
        setRenderLimit(PAGE_SIZE);
    }, [dailyTournaments, clearPending]);

    React.useEffect(() => () => {
        if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    }, []);

    // Filter changes re-slice the list from the top
    React.useEffect(() => {
        setRenderLimit(PAGE_SIZE);
    }, [formatFilter, dtGameType, dtMinBuyin, dtMaxBuyin, dtMinGtd, dtSort]);

    const selectDay = (day) => {
        // Re-tapping the day already on screen refetches the same URL, which the PNM API
        // cache answers with the SAME array instance — React bails out of that state update,
        // so the [dailyTournaments] effect never re-runs and the skeletons would sit there
        // until the 10s safety timeout. Only show them for an actual day change.
        const isNewDay = day !== filters.selectedDay;
        setFilters(f => ({ ...f, selectedDay: day }));
        if (isNewDay) {
            setPendingDay(day);
            if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
            // Safety net: a failed/short-circuited fetch must never strand the skeletons
            pendingTimerRef.current = setTimeout(() => setPendingDay(null), 10000);
        }
        fetchDailyTournaments(day);
    };

    // Apply client-side filters
    let filtered = Array.isArray(dailyTournaments) ? dailyTournaments : [];
    if (dtGameType !== 'all') {
        filtered = filtered.filter(t => {
            const gt = (t.game_type || '').toLowerCase();
            if (dtGameType === 'nlh') return gt.includes('nlh') || gt.includes('hold') || gt.includes('holdem') || gt === 'no limit holdem';
            if (dtGameType === 'plo') return /\b(?:plo|pot[- ]limit omaha)\b/.test(gt) && !/hi[- /]?lo|omaha ?8/.test(gt);
            if (dtGameType === 'mixed') return gt.includes('mix') || gt.includes('horse') || gt.includes('dealer');
            if (dtGameType === 'omaha') return gt.includes('omaha') || gt.includes('plo');
            return true;
        });
    }
    if (formatFilter !== 'all') filtered = filtered.filter(t => matchesTournamentFormat(t, formatFilter));
    if (dtMinBuyin) filtered = filtered.filter(t => Number(t.buy_in) >= Number(dtMinBuyin));
    if (dtMaxBuyin) filtered = filtered.filter(t => Number(t.buy_in) > 0 && Number(t.buy_in) <= Number(dtMaxBuyin));
    if (dtMinGtd) filtered = filtered.filter(t => Number(t.guaranteed) >= Number(dtMinGtd));

    // Sort
    if (dtSort === 'buyin') filtered = [...filtered].sort((a, b) => (a.buy_in || 0) - (b.buy_in || 0));
    else if (dtSort === 'guaranteed') filtered = [...filtered].sort((a, b) => (b.guaranteed || 0) - (a.guaranteed || 0));

    const shown = filtered.slice(0, renderLimit);

    return (
        <>
            {/* The day selector, the game-type chips, the buy-in fields and the
                result count are one filter bank, so they sit in one painted
                well rather than floating as four loose rows on black. */}
            <PokerNearMePanelShell as="div" className="pnm-section__frame" bodyClassName="pnm-filter-well">
            {/* Day selector */}
            <div className="day-selector">
                {DAYS_OF_WEEK.map(day => (
                    <button
                        key={day}
                        className={'day-btn' + (filters.selectedDay === day ? ' active' : '')}
                        onClick={() => selectDay(day)}
                    >
                        {day.slice(0, 3)}
                    </button>
                ))}
            </div>

            {/* Game type chips */}
            <div className="daily-filter-rail">
                {[{ key: 'all', label: 'All Games' }, { key: 'nlh', label: 'NLH' }, { key: 'plo', label: 'PLO' }, { key: 'mixed', label: 'Mixed' }, { key: 'omaha', label: 'Omaha' }].map(g => (
                    <button key={g.key}
                        type="button"
                        className={'daily-filter-chip' + (dtGameType === g.key ? ' active' : '')}
                        aria-pressed={dtGameType === g.key}
                        onClick={() => setFilters(f => ({ ...f, hubDailyGameType: g.key }))}
                    >{g.label}</button>
                ))}
            </div>

            <div className="daily-filter-rail">
                <TournamentFormatSelect className="sort-select" value={formatFilter} onChange={setFormatFilter} />
            </div>

            {/* Buy-in range + GTD + Sort */}
            <div className="daily-filter-fields">
                <input type="number" placeholder="Min $" value={dtMinBuyin}
                    onChange={(e) => setFilters(f => ({ ...f, hubDailyMinBuyin: e.target.value }))}
                    className="daily-filter-input" />
                <span className="daily-filter-separator">To</span>
                <input type="number" placeholder="Max $" value={dtMaxBuyin}
                    onChange={(e) => setFilters(f => ({ ...f, hubDailyMaxBuyin: e.target.value }))}
                    className="daily-filter-input" />
                <input type="number" placeholder="Min GTD" value={dtMinGtd}
                    onChange={(e) => setFilters(f => ({ ...f, hubDailyMinGtd: e.target.value }))}
                    className="daily-filter-input daily-filter-input--gtd" />
                <select value={dtSort}
                    onChange={(e) => setFilters(f => ({ ...f, hubDailySort: e.target.value }))}
                    className="sort-select" style={{ fontSize: 12 }}>
                    <option value="time">Start Time</option>
                    <option value="buyin">Buy-In</option>
                    <option value="guaranteed">Guaranteed</option>
                </select>
            </div>

            {/* Result count */}
            <div className="results-bar" style={{ marginBottom: 8 }}>
                <span className="results-count"><span style={{ color: '#ffffff', fontWeight: 800 }}>{filtered.length}</span> {filtered.length !== 1 ? 'tournaments' : 'tournament'}</span>
                {!pendingDay && filtered.length > shown.length && (
                    <span className="results-showing">Showing {shown.length} Of {filtered.length}</span>
                )}
            </div>
            </PokerNearMePanelShell>

            {pendingDay ? (
                <div className="card-grid daily-grid">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <PokerNearMePanelShell key={'skel-' + i} className="entity-card skeleton-card">
                            <div className="skel skel-header"></div>
                            <div className="skel skel-title"></div>
                            <div className="skel skel-text"></div>
                            <div className="skel skel-tags"></div>
                            <div className="skel skel-footer"></div>
                        </PokerNearMePanelShell>
                    ))}
                </div>
            ) : filtered.length === 0 ? (
                <div className="empty-state">
                    <p>No Daily Tournaments Match Your Filters For {filters.selectedDay}</p>
                    <button onClick={() => {
                        setFormatFilter('all');
                        setFilters(f => ({ ...f, hubDailyGameType: 'all', hubDailyMinBuyin: '', hubDailyMaxBuyin: '', hubDailyMinGtd: '' }));
                    }}>Clear Daily Filters</button>
                    <DiscoveryNextSteps kind="tournament" context="empty" title="No Tournament That Fits? Play One Online Now" />
                </div>
            ) : (
                <>
                <NextStartingEventBanner tournaments={filtered} title="Next Starting Daily Tournament" />
                <div className="card-grid daily-grid">
                    {shown.map((t, i) => {
                        const valueInfo = computeEntriesToCover(t.guaranteed, t.buy_in);
                        const regWindow = describeLateRegWindow(t, t.timezone, nowTick);
                        const structHref = t.structure_sheet_url && /^https?:\/\//i.test(String(t.structure_sheet_url).trim())
                            ? String(t.structure_sheet_url).trim()
                            : null;
                        const logHref = `/hub/bankroll-manager?view=log-session&category=tournament${t.venue_id ? `&venue_id=${encodeURIComponent(String(t.venue_id))}` : ''}${t.venue_name ? `&venue_name=${encodeURIComponent(t.venue_name)}` : ''}${Number(t.buy_in) > 0 ? `&buy_in=${encodeURIComponent(String(t.buy_in))}` : ''}${t.tournament_name ? `&description=${encodeURIComponent(t.tournament_name)}` : ''}`;
                        return (
                        <PokerNearMePanelShell key={t.id || i} className="entity-card daily-card">
                            <div className="card-header">
                                <span className="time-badge">{t.start_time}</span>
                                <span className="badge game-type">{formatGameType(t.game_type)}</span>
                            </div>
                            <h4>
                                {t.venue_id ? (
                                    <a href={`/hub/venues/${encodeURIComponent(t.venue_id)}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                                        {t.venue_name}
                                    </a>
                                ) : t.venue_name}
                            </h4>
                            {(t.city || t.state) && <p className="card-location">{[t.city, t.state].filter(Boolean).join(', ')}</p>}
                            <div className="card-tags">
                                <span className="tag buyin">{formatBuyIn(t.buy_in)}</span>
                                {t.guaranteed > 0 && <span className="tag gtd">{formatMoney(t.guaranteed)} GTD</span>}
                                {valueInfo && <span className="tag format">{valueInfo.label}</span>}
                                {regWindow?.label && <span className="tag format">{registrationLabel(regWindow)}</span>}
                                {t.structure_speed && <span className="tag format">{t.structure_speed}</span>}
                                {Number(t.starting_stack) > 0 && <span className="tag format">{Number(t.starting_stack).toLocaleString()} Chips</span>}
                                {Number(t.level_duration_minutes) > 0 && <span className="tag format">{t.level_duration_minutes}m Levels</span>}
                                {t.late_registration && <span className="tag format">Late Reg: {t.late_registration}</span>}
                                {t.rebuy_addon && <span className="tag format">{t.rebuy_addon}</span>}
                                {t.format && <span className="tag format">{t.format}</span>}
                            </div>
                            {t.tournament_name && (
                                <p className="card-detail">{t.tournament_name}</p>
                            )}
                            <div className="card-footer">
                                {t.venueType && t.venueType !== 'Unknown' && <span className="venue-type">{t.venueType.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}</span>}
                                <a href={logHref} className="action-btn secondary" style={{ textDecoration: 'none' }}>
                                    Log Entry
                                </a>
                                {structHref && (
                                    <a href={structHref} target="_blank" rel="noopener noreferrer" className="action-btn secondary" style={{ textDecoration: 'none' }}>
                                        Structure PDF
                                    </a>
                                )}
                                {t.pokerAtlasUrl && /^https?:\/\//i.test(String(t.pokerAtlasUrl).trim()) && (
                                    <a href={String(t.pokerAtlasUrl).trim()} target="_blank" rel="noopener noreferrer" className="action-btn primary pnm-console-cta pnm-console-cta--primary">
                                        Info
                                    </a>
                                )}
                            </div>
                        </PokerNearMePanelShell>
                        );
                    })}
                </div>
                {filtered.length > shown.length && (
                    <div className="load-more">
                        <button className="load-more-btn" onClick={() => setRenderLimit(l => l + PAGE_SIZE)}>
                            Load More ({filtered.length - shown.length} Remaining)
                        </button>
                    </div>
                )}
                </>
            )}
        </>
    );
}
