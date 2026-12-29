/**
 * CityTripPlanner: pick a city and dates, see every daily tournament and
 * series event in range plus your saved and followed rooms there, and share
 * the plan as a link (discovery item 4).
 *
 * Reads the same public APIs the rest of Poker Near Me uses:
 *   /api/poker/daily-tournaments?exact_date=&state=   one read per trip day
 *   /api/poker/series?start_date=&end_date=           series overlapping the trip
 *   /api/poker/follow-alerts                          followed rooms (signed in)
 * The share link carries only the destination and dates (never an origin,
 * account or saved list): /hub/poker-near-me/roadtrip?tripCity=&tripStart=&tripEnd=
 */
import React from 'react';
import { useRouter } from 'next/router';
import {
  addDaysIso,
  buildCityTripShareUrl,
  filterDailyTournamentRows,
  flattenDailyTournamentPayload,
  readCityTripQuery,
  seriesOverlapsRange,
  splitPlaceLabel,
  validateCityTrip,
  CITY_TRIP_MAX_DAYS,
} from '../../lib/poker-near-me/discoverySearch.mjs';
import { buildWebcalFeedUrl } from '../../lib/poker-near-me/tournamentValue.mjs';
import { fetchPokerSeriesJson } from '../../lib/poker-near-me/seriesClientCache.mjs';
import { recordSearchGap } from '../../services/pokerNearMeSearchGaps';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import DiscoveryNextSteps from './DiscoveryNextSteps';
import styles from './PlayerPlanningPanel.module.css';

const DAY_LIMIT = 30;

function formatDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}
function money(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? '$' + n.toLocaleString('en-US') : null;
}
function sameCity(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

async function readJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function followedTargets() {
  try {
    const { getFreshAccessToken } = await import('../../lib/authUtils');
    const token = await getFreshAccessToken();
    if (!token) return [];
    const json = await readJson('/api/poker/follow-alerts', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    return Array.isArray(json?.targets) ? json.targets : [];
  } catch {
    return [];
  }
}

export default function CityTripPlanner({ venues = [], favorites = {}, defaultPlace = '' }) {
  const router = useRouter();
  // The page's location label can briefly be raw coordinates; only a
  // "City, ST" label is ever used to prefill.
  const [place, setPlace] = React.useState(() => {
    const coarse = splitPlaceLabel(defaultPlace);
    return coarse.city ? `${coarse.city}, ${coarse.state}` : '';
  });
  const [start, setStart] = React.useState('');
  const [end, setEnd] = React.useState('');
  const [state, setState] = React.useState({ status: 'idle', error: '' });
  const [plan, setPlan] = React.useState(null);
  const [expanded, setExpanded] = React.useState({});
  const [copied, setCopied] = React.useState('');
  const seqRef = React.useRef(0);
  const autoRanRef = React.useRef(false);

  const savedVenueIds = React.useMemo(() => new Set(
    Object.keys(favorites || {}).filter((k) => k.startsWith('venue-') && favorites[k]).map((k) => k.slice(6)),
  ), [favorites]);

  const runPlan = React.useCallback(async (input) => {
    const checked = validateCityTrip(input);
    if (checked.error) { setState({ status: 'error', error: checked.error }); setPlan(null); return; }
    const seq = ++seqRef.current;
    setState({ status: 'loading', error: '' });
    setCopied('');
    try {
      const days = [];
      for (let i = 0; i < checked.dates.length; i += 4) {
        const batch = checked.dates.slice(i, i + 4);
        const payloads = await Promise.all(batch.map((date) => readJson(
          `/api/poker/daily-tournaments?${new URLSearchParams({ exact_date: date, state: checked.state, limit: '999', compact: '1' })}`,
        )));
        payloads.forEach((payload, index) => {
          const { matches } = filterDailyTournamentRows(flattenDailyTournamentPayload(payload), { city: checked.city });
          days.push({ date: batch[index], rows: matches });
        });
        if (seq !== seqRef.current) return;
      }
      const first = checked.dates[0];
      const last = checked.dates[checked.dates.length - 1];
      const [seriesJson, followed] = await Promise.all([
        fetchPokerSeriesJson(`/api/poker/series?${new URLSearchParams({ start_date: addDaysIso(first, -60), end_date: last, limit: '999' })}`),
        followedTargets(),
      ]);
      if (seq !== seqRef.current) return;
      const seriesRows = (Array.isArray(seriesJson?.data) ? seriesJson.data : [])
        .filter((s) => String(s.state || '').toUpperCase() === checked.state && sameCity(s.city, checked.city)
          && seriesOverlapsRange(s, first, last));
      const followedRoomIds = new Set(followed.filter((t) => t.kind === 'venue' && t.following).map((t) => String(t.id)));
      const myRoomIds = new Set([...savedVenueIds, ...followedRoomIds]);
      const rooms = new Map();
      for (const v of Array.isArray(venues) ? venues : []) {
        if (v && myRoomIds.has(String(v.id)) && sameCity(v.city, checked.city) && String(v.state || '').toUpperCase() === checked.state) {
          rooms.set(String(v.id), { id: String(v.id), name: v.name, followed: followedRoomIds.has(String(v.id)) });
        }
      }
      for (const t of followed) {
        const placeParts = String(t.place || '').split(',').map((part) => part.trim());
        const placeCity = placeParts[0] || '';
        const placeState = (placeParts[1] || '').toUpperCase();
        if (t.kind === 'venue' && t.following && !rooms.has(String(t.id))
          && sameCity(placeCity, checked.city)
          && (!placeState || placeState === checked.state)) {
          rooms.set(String(t.id), { id: String(t.id), name: t.name, followed: true });
        }
      }
      const total = days.reduce((sum, d) => sum + d.rows.length, 0);
      setPlan({ ...checked, first, last, days, series: seriesRows, rooms: [...rooms.values()], myRoomIds, total });
      setState({ status: 'ready', error: '' });
      if (total === 0 && seriesRows.length === 0) {
        recordSearchGap({ surface: 'trip-planner', query: `${checked.city}, ${checked.state}`, filters: { date: `${first}..${last}` }, city: checked.city, state: checked.state });
      }
    } catch (error) {
      if (seq === seqRef.current) setState({ status: 'error', error: 'Trip Schedules Could Not Be Loaded. Check Your Connection And Try Again.' });
    }
  }, [venues, savedVenueIds]);

  React.useEffect(() => {
    if (!router.isReady || autoRanRef.current) return;
    const shared = readCityTripQuery(router.query);
    if (!shared) return;
    autoRanRef.current = true;
    setPlace(shared.place);
    setStart(shared.start);
    setEnd(shared.end);
    runPlan(shared);
  }, [router.isReady, router.query, runPlan]);

  const shareUrl = plan ? buildCityTripShareUrl({ city: plan.city, state: plan.state, start: plan.first, end: plan.last }) : '';
  const copyLink = async () => {
    const absolute = typeof window !== 'undefined' ? window.location.origin + shareUrl : shareUrl;
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied('Trip Link Copied');
    } catch {
      setCopied(`Copy This Link: ${absolute}`);
    }
  };

  return (
    <PokerNearMePanelShell className="pnm-city-trip" bodyClassName={styles.body} data-pnm-city-trip={state.status}>
      <h3 className={styles.title}>City Trip Planner</h3>
      <p className={styles.copy}>Pick A City And Your Dates To See Every Daily Tournament And Series Event There, Plus The Rooms You Saved Or Follow. Up To {CITY_TRIP_MAX_DAYS} Days.</p>
      <form
        className={styles.item}
        onSubmit={(event) => { event.preventDefault(); runPlan({ place, start, end }); }}
      >
        <label className={styles.field}>City And State
          <span className={styles.well}><input className={styles.input} value={place} maxLength={100} placeholder="Las Vegas, NV" onChange={(e) => setPlace(e.target.value)} autoComplete="address-level2" /></span>
        </label>
        <div className={styles.actions}>
          <label className={styles.field}>Arrive
            <span className={styles.well}><input className={styles.input} type="date" value={start} onChange={(e) => setStart(e.target.value)} /></span>
          </label>
          <label className={styles.field}>Leave
            <span className={styles.well}><input className={styles.input} type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} /></span>
          </label>
        </div>
        <button type="submit" className={styles.button} disabled={state.status === 'loading'}>
          {state.status === 'loading' ? 'Planning...' : 'Plan My Trip'}
        </button>
      </form>

      {state.status === 'error' && <p className={`${styles.copy} ${styles.error}`} role="alert">{state.error}</p>}
      {state.status === 'loading' && <p className={styles.copy} role="status">Reading Schedules For Your Trip...</p>}

      {state.status === 'ready' && plan && (() => {
        const tripVenueIds = [...new Set(
          (plan.days || []).flatMap((d) => (d.rows || []).map((r) => Number(r.venue_id))).filter((n) => Number.isFinite(n) && n > 0)
        )].slice(0, 12);
        const totalBuyins = (plan.days || []).reduce(
          (sum, d) => sum + (d.rows || []).reduce((acc, r) => acc + (Number(r.buy_in) > 0 ? Number(r.buy_in) : 0), 0),
          0,
        );
        const icsFeedHref = tripVenueIds.length > 0
          ? `/api/poker/calendar-feed?venue_ids=${encodeURIComponent(tripVenueIds.join(','))}&start=${encodeURIComponent(plan.first)}&end=${encodeURIComponent(plan.last)}`
          : null;
        const webcalHref = icsFeedHref ? buildWebcalFeedUrl(icsFeedHref) : null;
        return (
        <div className={styles.list} data-pnm-city-trip-result="ready">
          <p className={styles.copy} role="status">
            {plan.city}, {plan.state}: {plan.total} {plan.total === 1 ? 'Tournament' : 'Tournaments'} And {plan.series.length} Series From {formatDay(plan.first)} To {formatDay(plan.last)}.
            {totalBuyins > 0 ? ` Combined Listed Buy-Ins: $${totalBuyins.toLocaleString()}.` : ''}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} onClick={copyLink}>Copy Trip Link</button>
            <a className={styles.button} href={shareUrl}>Open Trip Link</a>
            {webcalHref && <a className={styles.button} href={webcalHref}>Subscribe Live Feed</a>}
            {icsFeedHref && <a className={styles.button} href={icsFeedHref}>Download ICS</a>}
          </div>
          {copied && <p className={styles.copy} role="status">{copied}</p>}

          <section className={styles.item} aria-label="Your Rooms In This City">
            <p className={styles.copy}><strong>Your Rooms Here</strong></p>
            {plan.rooms.length ? (
              <ul className={styles.list}>
                {plan.rooms.map((room) => (
                  <li key={room.id} className={styles.copy}>
                    <a href={`/hub/venues/${room.id}`}>{room.name}</a>{room.followed ? ' (Alerts On)' : ' (Saved)'}
                  </li>
                ))}
              </ul>
            ) : <p className={styles.copy}>You Have Not Saved Or Followed A Room In This City Yet.</p>}
          </section>

          <section className={styles.item} aria-label="Series During Your Trip">
            <p className={styles.copy}><strong>Series During Your Trip</strong></p>
            {plan.series.length ? (
              <ul className={styles.list}>
                {plan.series.map((s) => (
                  <li key={s.id} className={styles.copy}>
                    <a href={`/hub/series/${s.id}`}>{s.series_name || s.name}</a>
                    {` ${s.start_date || ''}${s.end_date && s.end_date !== s.start_date ? ` To ${s.end_date}` : ''}`}
                    {s.venue_name ? `, ${s.venue_name}` : ''}
                  </li>
                ))}
              </ul>
            ) : <p className={styles.copy}>No Published Series Overlap These Dates Here.</p>}
          </section>

          {plan.days.map((day) => {
            const open = !!expanded[day.date];
            const shown = open ? day.rows : day.rows.slice(0, DAY_LIMIT);
            return (
              <section key={day.date} className={styles.item} aria-label={`Tournaments On ${formatDay(day.date)}`}>
                <p className={styles.copy}><strong>{formatDay(day.date)}</strong>: {day.rows.length} {day.rows.length === 1 ? 'Tournament' : 'Tournaments'}</p>
                {day.rows.length ? (
                  <ul className={styles.list}>
                    {shown.map((row) => (
                      <li key={row.id} className={styles.copy}>
                        {row.start_time || 'Time Not Published'} {row.venue_name}
                        {plan.myRoomIds.has(String(row.venue_id)) ? ' (Your Room)' : ''}: {row.tournament_name || 'Tournament'}
                        {money(row.buy_in) ? `, ${money(row.buy_in)} Buy-In` : ', Buy-In Not Published'}
                        {money(row.guaranteed) ? `, ${money(row.guaranteed)} GTD` : ''}
                      </li>
                    ))}
                  </ul>
                ) : <p className={styles.copy}>No Published Tournaments In {plan.city} This Day.</p>}
                {day.rows.length > DAY_LIMIT && (
                  <button type="button" className={styles.button} onClick={() => setExpanded((prev) => ({ ...prev, [day.date]: !open }))}>
                    {open ? 'Show Fewer' : `Show All ${day.rows.length}`}
                  </button>
                )}
              </section>
            );
          })}

          {plan.total === 0 && plan.series.length === 0
            ? <DiscoveryNextSteps kind="tournament" context="empty" title={`No Published Poker In ${plan.city} For These Dates. Keep Playing`} />
            : <DiscoveryNextSteps kind={plan.total > 0 ? 'tournament' : 'cash'} context="trip" />}
        </div>
        );
      })()}
    </PokerNearMePanelShell>
  );
}
