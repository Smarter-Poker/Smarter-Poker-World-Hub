import VerifiedHostBadge from './VerifiedHostBadge';
import { idBatches } from '../../lib/inBatches.mjs';
import { LISTING_AMENITIES as listingAmenities, LISTING_STYLES as listingStyles, listingFilterParams } from '../../lib/home-games/listingOptions.mjs';
import React, { useEffect, useState } from 'react';
import { playerSchedule } from '../../lib/home-games/playerSchedule.mjs';
import { matchesListingChoices, selectedKeys, toggleKey } from '../../lib/home-games/amenityFilters.mjs';
import { LobbyPodAction, LobbyPodPanel, LobbyPodField } from '../poker-near-me/lobby/LobbyPodConsole';

export function listingFields(g) {
  return {
    page_verified: g.page_verified,
    host_verified: g.host_verified === true,
    amenities: g.amenities || [],
    confirmed: g.host_confirmed,
    welcoming: g.new_players_welcome,
    requires_approval: g.requires_approval,
    frequency: g.frequency,
    variant: g.next_game_type || g.default_game_type,
    stakes: g.next_game_stakes || g.default_stakes,
    format: g.next_game_format,
    next_game_format: g.next_game_format,
    next_game_structure: g.next_game_structure,
    next_game_starting_stack: g.next_game_starting_stack,
    next_game_time: g.next_game_time,
    next_game_zone: g.next_game_zone,
    next_game_date: g.next_game_date || null,
    start: g.next_game_date ? playerSchedule([{ status: 'scheduled', scheduled_date: g.next_game_date,
      start_time: g.next_game_time, timezone: g.next_game_zone }])[0].start : null,
    next_game_title: g.next_game_title || null,
    next_game_seats_left: g.next_game_rsvp_closed ? null : g.next_game_seats_left ?? null,
    distance_mi: g.distance_miles ?? null,
  };
}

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

export function browseGames(rows, details, prefs, now = Date.now()) {
  const games = [];
  for (const row of rows) {
    const personal = details[row.id];
    const live = personal?.live === true;
    const friends = personal?.friends || 0;
    const soon = row.start != null && row.start >= now && row.start <= now + 3 * 3600000;
    const recurring = ['daily', 'weekly', 'biweekly', 'monthly'].includes(row.frequency);
    const day = row.next_game_date ? new Date(row.next_game_date + 'T12:00Z').getUTCDay() : -1;
    if ((prefs.day && Number(prefs.day) !== day)
      || (prefs.start && (!row.next_game_time || row.next_game_time.slice(0, 5) < prefs.start))
      || (prefs.format && prefs.format !== row.format)
      || (prefs.variant && row.variant !== prefs.variant)
      || (prefs.stakes && row.stakes !== prefs.stakes)
      || (prefs.inviteOnly && !row.amenities?.includes('invite_only'))
      || (prefs.invite && !row.amenities?.includes('invite'))
      || (prefs.serverIds ? !prefs.serverIds.has(String(row.id)) : !matchesListingChoices(row.amenities, prefs))
      || (prefs.welcoming && !row.welcoming) || (prefs.confirmed && !row.confirmed)
      || (prefs.entry === 'instant' && row.requires_approval !== false)
      || (prefs.entry === 'approval' && !row.requires_approval)
      || (prefs.open && !(row.next_game_seats_left > 0))
      || (prefs.now && !live) || (prefs.soon && !soon) || (prefs.verified && !row.page_verified)
      || (prefs.recurring && !recurring) || (prefs.friends && !friends)) continue;
    const rank = (friends ? 16 : 0) + (live ? 8 : 0) + (soon ? 4 : 0)
      + (row.next_game_seats_left > 0 ? 2 : 0) + (row.page_verified ? 1 : 0);
    games.push({ row, live, friends, soon, recurring, rank, member: personal?.member });
  }
  return games.sort((a, b) => {
    if (prefs.sort === 'preserve') return 0;
    if (prefs.sort === 'start') return (a.row.start ?? Infinity) - (b.row.start ?? Infinity);
    if (prefs.sort !== 'distance' && a.rank !== b.rank) return b.rank - a.rank;
    return (a.row.distance_mi ?? Infinity) - (b.row.distance_mi ?? Infinity);
  });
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
    const fetcher = url => fetch(url, { headers: { Accept: 'application/json' } }).then(r => r.ok ? r.json() : null);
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
                {choose('day', 'Game Day', [['', 'Any Day'], ...['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, i) => [String(i), day])])}
                <LobbyPodField label="Starts At Or After" icon="filter">
                  <input type="time" value={prefs.start || ''} onChange={e => change('start', e.target.value)} />
                </LobbyPodField>
                {!sort && choose('format', 'Format', [['', 'Any Format'], ['cash', 'Cash'], ['tournament', 'Tournament'], ['sitngo', 'Sit And Go'], ['mixed', 'Mixed']])}
                {!sort && choose('variant', 'Game Type', [['', 'All Games'], ...labels('variant').map(v => [v, v.toUpperCase()])])}
                {choose('stakes', 'Stakes', [['', 'All Stakes'], ...labels('stakes').map(v => [v, v])])}
                {choose('entry', 'New Players', [['', 'Any Entry'], ['instant', 'No Approval Required'], ['approval', 'Host Approval']])}
              </div>
              {chips('amenity', 'Amenities', 'A Game Must Have Every Amenity You Select.', listingAmenities)}
              {chips('style', 'Atmosphere And Games', 'A Game Can Match Any Style You Select.', listingStyles)}
              {picked > 0 && <div className="pnm-lobby-pod__actions">
                <LobbyPodAction variant="secondary" onClick={() => setPrefs(prev => ({ ...prev, amenity: '', style: '' }))}>
                  Clear All Amenities And Styles ({picked})</LobbyPodAction>
              </div>}
              <div className="pnm-lobby-pod__actions">
                {[['welcoming', 'New Players Welcome'], ['invite', 'Invitation Preferred'], ['inviteOnly', 'Invitation Only'], ['confirmed', 'Host Confirmed This Week'], ['open', 'Open Seats'], ['soon', 'Starting Soon'], ['recurring', 'Recurring'], ['verified', 'Verified Page'],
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

// Searches stay on the signed-in player's device. Store filter choices and
// public event fingerprints only, never location fixes or friend identities.
export function SavedHomeSearch({ userId, value, rows, loading, restore }) {
  const key = 'pnm.home.saved.v1.' + userId;
  const [saved, setSaved] = useState([]);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(stored)) throw new Error('Invalid Searches');
      const entries = stored.filter(({ name, value, events } = {}) => typeof name === 'string'
        && typeof value?.search === 'string' && typeof value.sortBy === 'string'
        && ['gameType', 'selectedState', 'format'].every(k => typeof value.filters?.[k] === 'string')
        && ['string', 'number'].includes(typeof value.filters.radius)
        && value.prefs && typeof value.prefs === 'object' && !Array.isArray(value.prefs)
        && Object.values(value.prefs).every(v => ['string', 'boolean'].includes(typeof v))
        && Array.isArray(events) && events.every(v => typeof v === 'string'));
      setSaved(entries.slice(0, 8));
    } catch { setNote('Saved Searches Are Unavailable On This Device.'); }
  }, [key]);
  function write(list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
      setSaved(list);
      setNote('Saved Searches Updated On This Device.');
      setName('');
    } catch { setNote('Could Not Update Device Storage.'); }
  }
  const events = rows.map(row => [row.id, row.next_game_date, row.next_game_time, row.next_game_seats_left > 0].join(':'));
  const current = saved.find(s => JSON.stringify(s.value) === JSON.stringify(value));
  const known = new Set(current?.events);
  const changes = current && !loading ? events.filter(e => !known.has(e)).length : 0;
  return <LobbyPodPanel as="div">
    <details>
      <summary className="cursor-pointer py-3 font-semibold">Saved Searches ({saved.length})</summary>
      <p>Open A Search To Check For New Games, Changed Starts And Seat Availability. Searches Stay On This Device.</p>
      {saved.map(s => <div className="pnm-lobby-pod__actions py-1" key={s.name}>
        <LobbyPodAction onClick={() => { restore(s.value); setName(s.name); setNote(''); }}>{s.name}</LobbyPodAction>
        <LobbyPodAction variant="secondary" aria-label={'Remove ' + s.name} onClick={() => write(saved.filter(a => a !== s))}>Remove</LobbyPodAction>
      </div>)}
      <LobbyPodField label="Search Name" icon="search">
        <input maxLength={40} value={name} onChange={e => setName(e.target.value)} />
      </LobbyPodField>
      <LobbyPodAction disabled={loading || !name.trim()} onClick={() => {
        const others = saved.filter(s => s.name !== name.trim());
        if (others.length >= 8) { setNote('Remove A Search Before Saving Another.'); return; }
        write([{ name: name.trim(), value, events }, ...others]);
      }}>{saved.some(s => s.name === name.trim()) ? 'Update Search' : 'Save Search'}</LobbyPodAction>
      {note && <p role="status">{note}</p>}
    </details>
    {changes > 0 && <div role="status">{changes} New Or Updated Matches
      <LobbyPodAction onClick={() => write(saved.map(s => s === current ? { ...s, events } : s))}>Mark Seen</LobbyPodAction>
    </div>}
  </LobbyPodPanel>;
}
