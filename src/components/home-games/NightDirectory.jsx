import VerifiedHostBadge from './VerifiedHostBadge';
import { idBatches } from '../../lib/inBatches.mjs';
import { LISTING_AMENITIES as listingAmenities, LISTING_STYLES as listingStyles, listingFilterParams } from '../../lib/home-games/listingOptions.mjs';
import React, { useEffect, useState } from 'react';
import { selectedKeys, toggleKey } from '../../lib/home-games/amenityFilters.mjs';
// What a search asks discovery for, which games match it and how a match is
// fingerprinted are defined once, for this screen and for the server's saved
// search alerts alike.
import { listingFields, browseGames, matchFingerprints, sameSavedValue, alertBlocker, searchUsesLocation, SAVED_SEARCH_LIMIT, SAVED_SEARCH_NAME_MAX } from '../../lib/home-games/savedSearchMatch.mjs';
import { listSavedSearches, saveSearch, removeSavedSearch, markSavedSearchSeen, setSavedSearchAlerts, importDeviceSearches, savedSearchError } from '../../lib/home-games/savedSearchStore.mjs';
import { pausedMessage } from '../../lib/home-games/featureSwitches.mjs';
import { viewerHeaders } from '../../lib/home-games/viewerHeaders.mjs';
import { LobbyPodAction, LobbyPodPanel, LobbyPodField } from '../poker-near-me/lobby/LobbyPodConsole';

export { listingFields, browseGames };

// Only public venue-shaped rows go to the shared map. Personal results stay
// in this mounted pod, bound to both the caller and this particular search.
export async function nightDetails(client, rows) {
  const details = {};
  for (const batch of idBatches(rows.map(row => row.id))) {
    const directory = await client.rpc('hg_night_directory', { p_groups: batch });
    if (directory.error) throw new Error('Personal Results Unavailable');
    for (const id of batch) {
      const item = directory.data?.[id];
      if (item) details[id] = { friends: Number(item.friends) || 0, live: item.live === true, member: item.member === true };
    }
  }
  return details;
}

// Amenity and style choices are applied by the discover API (amenities=ALL,
// styles=ANY) when the caller passes the query it searched with. The ids the
// server returns become the filter; the client predicate stays only as the
// fallback while that answer is pending, unavailable or not requested.
export async function serverListingIds(fetcher, baseQuery, prefs, maxPages = 5) {
  const extra = listingFilterParams(prefs);
  if (baseQuery == null || !Object.keys(extra).length) return null;
  const params = new URLSearchParams(baseQuery);
  params.delete('amenities'); params.delete('styles');
  for (const [k, v] of Object.entries(extra)) params.set(k, v);
  const ids = new Set();
  let offset = 0;
  for (let page = 0; page < maxPages; page += 1) {
    params.set('offset', String(offset));
    const data = await fetcher('/api/public/home-games/discover?' + params.toString());
    if (!data || data.success === false || !Array.isArray(data.groups)) throw new Error('Listing Filter Unavailable');
    data.groups.forEach(g => { if (g?.id != null) ids.add(String(g.id)); });
    const next = data.pagination?.next_offset;
    if (data.pagination?.has_more !== true || !Number.isSafeInteger(next) || next <= offset) return ids;
    offset = next;
  }
  return null; // too many pages to be sure; the client predicate decides
}

export function useNightDirectory(podHomeGames, userId, sort, discoverQuery = null) {
  const [personal, setPersonal] = useState(null);
  useEffect(() => {
    if (!userId || !podHomeGames?.length) { setPersonal(null); return; }
    let stale = false;
    async function load() {
      try {
        const { supabase } = await import('../../lib/supabase');
        const { getAuthUserId } = await import('../../lib/authUtils');
        if (stale) return;
        if (getAuthUserId() !== userId) throw new Error('Session Changed');
        const details = await nightDetails(supabase, podHomeGames);
        if (!stale && getAuthUserId() === userId) setPersonal({ userId, rows: podHomeGames, details });
      } catch {
        if (!stale) setPersonal({ userId, rows: podHomeGames, error: true });
      }
    }
    void load();
    return () => { stale = true; };
  }, [userId, podHomeGames]);
  const current = personal?.userId === userId && personal?.rows === podHomeGames ? personal : null;
  const displayGames = podHomeGames || [];
  const [prefs, setPrefs] = useState({});
  const change = (key, value) => setPrefs(prev => ({ ...prev, [key]: value }));
  const [server, setServer] = useState(null);
  const listingKey = discoverQuery == null ? '' : discoverQuery + '|' + (prefs.amenity || '') + '|' + (prefs.style || '');
  useEffect(() => {
    if (!listingKey || !(prefs.amenity || prefs.style)) { setServer(null); return; }
    let stale = false;
    const fetcher = url => fetch(url, { headers: viewerHeaders({ Accept: 'application/json' }) }).then(r => r.ok ? r.json() : null);
    serverListingIds(fetcher, discoverQuery, prefs).then(ids => { if (!stale) setServer(ids ? { key: listingKey, ids } : null); },
      () => { if (!stale) setServer(null); });
    return () => { stale = true; };
  }, [listingKey]);
  const serverIds = server && server.key === listingKey ? server.ids : null;
  const base = serverIds ? { ...prefs, serverIds } : prefs;
  const options = userId ? base : { ...base, now: false, friends: false };
  const matches = browseGames(displayGames, current?.details || {}, sort ? {...options, sort} : options);
  const labels = key => [...new Set([...displayGames.map(row => row[key]), prefs[key]].filter(Boolean))].sort();
  const choose = (key, label, options) => (
    <LobbyPodField label={label} icon="filter">
      <select aria-label={label} value={prefs[key] || ''} onChange={e => change(key, e.target.value)}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </LobbyPodField>
  );
  // Amenities and styles are multi-select chips. Each chip is a toggle button
  // whose pressed state is announced, and the group is named for screen readers.
  const picked = selectedKeys(prefs.amenity).length + selectedKeys(prefs.style).length;
  const chips = (key, label, hint, options) => (
    <div role="group" aria-label={label}>
      <p>{label} · {hint}</p>
      <div className="pnm-lobby-pod__actions">
        {Object.entries(options).map(([value, name]) => {
          const on = selectedKeys(prefs[key]).includes(value);
          return <LobbyPodAction key={value} variant={on ? 'primary' : 'secondary'} aria-pressed={on}
            onClick={() => setPrefs(prev => ({ ...prev, [key]: toggleKey(prev[key], value) }))}>{name}</LobbyPodAction>;
        })}
      </div>
    </div>
  );

  const loading = !!(userId && displayGames.length && !current);
  const controls = <>
          {displayGames.length > 0 && <LobbyPodPanel as="div">
            <details>
              <summary className="cursor-pointer py-3 font-semibold">Game Night Filters</summary>
              <p>Next Game Times Are Local To The Host. Recommended Games Prioritize Friends, Playing Now, Starts Within Three Hours, Open Seats And Verified Pages.</p>
              <div className="pnm-lobby-pod__field-row">
                {!sort && choose('sort', 'Sort', [['', 'Recommended'], ['start', 'Next Start'], ...(displayGames.some(v => v.distance_mi != null) ? [['distance', 'Nearest']] : [])])}
                {/* These two read each group's next game only. The Home Games page
                    (`sort`) asks the server for dates instead, so a group that
                    also plays later in the range is found. */}
                {!sort && <LobbyPodField label="Next Game Date" icon="filter">
                  <input type="date" aria-label="Next Game Date" value={prefs.date || ''} onChange={e => change('date', e.target.value)} />
                </LobbyPodField>}
                {choose('day', 'Next Game Day', [['', 'Any Day'], ...['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, i) => [String(i), day])])}
                <LobbyPodField label="Starts At Or After" icon="filter">
                  <input type="time" value={prefs.start || ''} onChange={e => change('start', e.target.value)} />
                </LobbyPodField>
                {!sort && choose('format', 'Format', [['', 'Any Format'], ['cash', 'Cash'], ['tournament', 'Tournament'], ['sitngo', 'Sit And Go'], ['mixed', 'Mixed']])}
                {!sort && choose('variant', 'Game Type', [['', 'All Games'], ...labels('variant').map(v => [v, v.toUpperCase()])])}
                {choose('stakes', 'Stakes', [['', 'All Stakes'], ...labels('stakes').map(v => [v, v])])}
                {!sort && <LobbyPodField label="Max Buy-In (Dollars)" icon="filter">
                  <input type="number" inputMode="numeric" min="1" max="999999" value={prefs.maxBuyin || ''} onChange={e => change('maxBuyin', e.target.value)} />
                </LobbyPodField>}
                {choose('entry', 'New Players', [['', 'Any Entry'], ['instant', 'No Approval Required'], ['approval', 'Host Approval']])}
              </div>
              {chips('amenity', 'Amenities', 'A Game Must Have Every Amenity You Select.', listingAmenities)}
              {chips('style', 'Atmosphere And Games', 'A Game Can Match Any Style You Select.', listingStyles)}
              {picked > 0 && <div className="pnm-lobby-pod__actions">
                <LobbyPodAction variant="secondary" onClick={() => setPrefs(prev => ({ ...prev, amenity: '', style: '' }))}>
                  Clear All Amenities And Styles ({picked})</LobbyPodAction>
              </div>}
              <div className="pnm-lobby-pod__actions">
                {[['welcoming', 'New Players Welcome'], ['invite', 'Invitation Preferred'], ['inviteOnly', 'Invitation Only'], ['confirmed', 'Host Confirmed This Week'], ['open', 'Open Seats'], ['soon', 'Starting Soon'], ['recurring', 'Recurring'], ['verified', 'Verified Page'], ...(sort ? [] : [['hostVerified', 'Verified Host']]),
                  ...(userId ? [['friends', 'Friends Attending'], ['now', 'Playing Now']] : [])].map(([key, label]) => (
                    <LobbyPodAction key={key} variant={prefs[key] ? 'primary' : 'secondary'}
                      aria-pressed={!!prefs[key]} onClick={() => setPrefs(prev => ({...prev,
                        ...(['invite', 'inviteOnly', 'welcoming'].includes(key) ? { welcoming: false, invite: false, inviteOnly: false } : {}),
                        [key]: !prev[key] }))}>{label}</LobbyPodAction>
                  ))}
                <LobbyPodAction variant="secondary" onClick={() => setPrefs({})}>Reset Filters</LobbyPodAction>
              </div>
              {!userId && <p>Sign In To See Friends Attending, Active Games And Member Cameras.</p>}
            </details>
          </LobbyPodPanel>}
          {current?.error && <p role="status">Friends, Active Games And Member Cameras Are Unavailable. Search Again To Retry.</p>}
    {loading && <p role="status">Checking Friends And Active Games</p>}
  </>;
  return { matches, controls, prefs, setPrefs, loading, failed: !!current?.error, reset: () => setPrefs({}) };
}

export function NightBadges({ game, onCamera, compact = false }) {
  if (!game) return null;
  const { row: v, live, friends, member, soon, recurring } = game;
  return (
                <div className="flex flex-wrap items-center gap-2 text-sm text-sky-100">
                  <VerifiedHostBadge row={v} />
                  {v.page_verified && <strong>Verified Page</strong>}
                  {v.confirmed && <span>Host Confirmed This Week</span>}
                  {v.welcoming && <strong>New Players Welcome</strong>}
                  {v.amenities?.length > 0 && <span>{v.amenities.map(k => k === 'invite' ? 'Invitation Preferred' : k === 'invite_only' ? 'Invitation Only' : listingAmenities[k] || listingStyles[k]).filter(Boolean).join(' · ')}</span>}
                  {live && <strong>Playing Now</strong>}
                  {soon && <span>Starting Soon</span>}
                  {friends > 0 && <span>{friends} {friends === 1 ? 'Friend' : 'Friends'} Attending</span>}
                  {recurring && <span>{v.frequency[0].toUpperCase() + v.frequency.slice(1)}</span>}
                  {!compact && v.variant && <span>{v.variant.toUpperCase()} {v.stakes}</span>}
                  {!compact && v.next_game_date && <span>{v.next_game_date} {v.next_game_time?.slice(0, 5)} {v.next_game_zone}</span>}
                  {!compact && v.next_game_seats_left != null && <span>{v.next_game_seats_left} Open Seats</span>}
                  <span>{v.requires_approval ? 'Host Approval' : 'No Approval Required'}</span>
                  {member && <LobbyPodAction variant="secondary" onClick={e => {
                    e.stopPropagation();
                    onCamera('/room-live?group=' + encodeURIComponent(v.id));
                  }}>Room Camera</LobbyPodAction>}
                </div>
  );
}

// TOLD ONCE, WHOEVER ASKED (2026-12-26). The load that moves a device's searches
// can be replaced before it reports: the page signs in again, or the panel is
// rebuilt. The next load found nothing left to move, so the player was never
// told. Loads for one account share one move, and the notice waits here until a
// panel shows it.
const moving = new Map();
const movedFor = new Set();
function moveDeviceSearches(supabase, userId) {
  if (!moving.has(userId)) {
    moving.set(userId, importDeviceSearches(supabase, localStorage, userId).then((moved) => {
      if (moved?.imported > 0) movedFor.add(userId);
      return moved;
    }).finally(() => moving.delete(userId)));
  }
  return moving.get(userId);
}

// Searches are saved to the signed-in player's account, so they follow the
// player to every device and the server can alert on them. A search stores
// filter choices and public event fingerprints only, never friend identities.
// No location is stored with a search, with one exception the player opts in
// to on this screen: alerts for a radius search keep a coarse point (two
// decimals), deleted when alerts are turned off or the search is removed.
// Searches a device kept before 2026-12-22 are moved to the account once.
export function SavedHomeSearch({ userId, value, rows, loading, restore, location = null, openId = null }) {
  const [saved, setSaved] = useState([]);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [asking, setAsking] = useState(null);
  const [opened, setOpened] = useState(null);
  const show = (result, message) => {
    setSaved(result.searches);
    setPaused(result.alertsPaused);
    if (message != null) setNote(message);
  };
  useEffect(() => {
    let stale = false;
    setReady(false);
    setFailed(false);
    async function load() {
      try {
        const { supabase } = await import('../../lib/supabase');
        const { getAuthUserId } = await import('../../lib/authUtils');
        if (stale) return;
        if (getAuthUserId() !== userId) throw new Error('Session Changed');
        let result = await listSavedSearches(supabase);
        let message = '';
        try {
          const moved = await moveDeviceSearches(supabase, userId);
          if (moved) result = moved;
        } catch { message = 'Searches On This Device Could Not Be Moved Yet. They Will Be Tried Again.'; }
        if (stale || getAuthUserId() !== userId) return;
        if (movedFor.delete(userId)) message = 'Searches From This Device Were Moved To Your Account.';
        show(result, message);
        setReady(true);
      } catch (error) {
        if (!stale) { setNote(savedSearchError(error)); setFailed(true); }
      }
    }
    void load();
    return () => { stale = true; };
  }, [userId, attempt]);
  // One request at a time; the screen shows what the account stored, or says why not.
  async function run(work, message) {
    if (busy || !ready) return false;
    setBusy(true);
    try {
      const { supabase } = await import('../../lib/supabase');
      show(await work(supabase), message);
      return true;
    } catch (error) {
      setNote(savedSearchError(error));
      return false;
    } finally { setBusy(false); }
  }
  // An alert that covers several games links here with the search to open.
  useEffect(() => {
    if (!ready || !openId || opened === openId) return;
    setOpened(openId);
    const target = saved.find(s => s.id === openId);
    if (!target) { setNote('That Search Is No Longer Saved.'); return; }
    restore(target.value);
    setName(target.name);
  }, [ready, openId, opened, saved]);
  const events = matchFingerprints(rows);
  const current = saved.find(s => sameSavedValue(s.value, value));
  const known = new Set(current?.seen);
  const changes = current && !loading ? events.filter(e => !known.has(e)).length : 0;
  function setAlerts(search, on) {
    setAsking(null);
    if (!on) {
      void run(db => setSavedSearchAlerts(db, search, false, null),
        search.hasLocation ? 'Alerts Are Off For This Search And Its Approximate Location Was Deleted.' : 'Alerts Are Off For This Search.');
      return;
    }
    const blocker = alertBlocker(search.value, location);
    if (blocker === 'personal') { setNote('Friends Attending And Playing Now Filters Cannot Be Alerted. Remove Them From The Search First.'); return; }
    if (blocker === 'location') { setNote('Enable Location To Alert On A Radius Search. A State Or City Search Can Be Alerted Without Location.'); return; }
    if (blocker) { setNote('That Search Cannot Be Alerted.'); return; }
    // A radius search needs a rough location: say so before anything is stored.
    if (searchUsesLocation(search.value)) { setNote(''); setAsking(search.id); return; }
    void run(db => setSavedSearchAlerts(db, search, true, null), 'You Will Be Alerted About New Matches With An Open Seat.');
  }
  return <LobbyPodPanel as="div">
    <details>
      <summary className="cursor-pointer py-3 font-semibold">Saved Searches ({saved.length})</summary>
      <p>Open A Search To Check For New Games, Changed Starts And Seat Availability. Searches Are Saved To Your Account And Follow You To Every Device. Alerts Follow Your New Home Games Notification Setting.</p>
      {paused && <p role="status">{pausedMessage('saved_search_alerts')}</p>}
      {saved.map(s => <div className="py-1" key={s.id}>
        <div className="pnm-lobby-pod__actions">
          <LobbyPodAction onClick={() => { restore(s.value); setName(s.name); setNote(''); }}>{s.name}</LobbyPodAction>
          <LobbyPodAction variant="secondary" disabled={busy} aria-label={'Remove ' + s.name}
            onClick={() => { setAsking(null); void run(db => removeSavedSearch(db, s.id), 'Saved Searches Updated On Your Account.'); }}>Remove</LobbyPodAction>
        </div>
        <label className="flex min-h-[44px] items-center gap-2">
          <input type="checkbox" role="switch" checked={s.alerts} disabled={busy || !ready || (paused && !s.alerts)}
            aria-label={'Alert Me About New Matches For ' + s.name}
            onChange={e => setAlerts(s, e.target.checked)} />
          <span>Alert Me About New Matches</span>
        </label>
        {s.alerts && s.hasLocation && <p>Alerts For This Search Use An Approximate Location Stored With It. Turning Alerts Off Deletes It.</p>}
        {asking === s.id && <div role="group" aria-label="Approximate Location For Alerts">
          <p>This Search Uses A Radius. To Alert You, An Approximate Location, Rounded To About One Mile, Will Be Stored With This Search. It Is Deleted When You Turn Alerts Off Or Remove The Search.</p>
          <div className="pnm-lobby-pod__actions">
            <LobbyPodAction disabled={busy} onClick={() => { setAsking(null);
              void run(db => setSavedSearchAlerts(db, s, true, location), 'You Will Be Alerted About New Matches With An Open Seat.'); }}>Store Approximate Location And Alert Me</LobbyPodAction>
            <LobbyPodAction variant="secondary" onClick={() => setAsking(null)}>Cancel</LobbyPodAction>
          </div>
        </div>}
      </div>)}
      <LobbyPodField label="Search Name" icon="search">
        <input maxLength={SAVED_SEARCH_NAME_MAX} value={name} onChange={e => setName(e.target.value)} />
      </LobbyPodField>
      <LobbyPodAction disabled={loading || busy || !ready || !name.trim()} onClick={() => {
        const wanted = name.trim();
        if (!saved.some(s => s.name === wanted) && saved.length >= SAVED_SEARCH_LIMIT) { setNote('Remove A Search Before Saving Another.'); return; }
        void run(db => saveSearch(db, wanted, value, events), 'Saved Searches Updated On Your Account.').then(ok => { if (ok) setName(''); });
      }}>{saved.some(s => s.name === name.trim()) ? 'Update Search' : 'Save Search'}</LobbyPodAction>
      {note && <p role="status">{note}</p>}
      {failed && <LobbyPodAction onClick={() => { setNote(''); setAttempt(n => n + 1); }}>Try Again</LobbyPodAction>}
    </details>
    {changes > 0 && <div role="status">{changes} New Or Updated Matches
      <LobbyPodAction disabled={busy} onClick={() => { void run(db => markSavedSearchSeen(db, current.id, events), ''); }}>Mark Seen</LobbyPodAction>
    </div>}
  </LobbyPodPanel>;
}
