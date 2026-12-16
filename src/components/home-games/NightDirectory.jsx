import React, { useEffect, useState } from 'react';
import { playerSchedule } from '../../lib/home-games/playerSchedule.mjs';
import { LobbyPodAction, LobbyPodPanel, LobbyPodField } from '../poker-near-me/lobby/LobbyPodConsole';

export function listingFields(g) {
  return {
    page_verified: g.page_verified,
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
export async function nightDetails(client, userId, rows) {
  const details = {};
  for (let offset = 0; offset < rows.length; offset += 100) {
    const ids = rows.slice(offset, offset + 100).map(row => row.id);
    const [directory, membership] = await Promise.all([
      client.rpc('hg_night_directory', { p_groups: ids }),
      client.rpc('get_my_home_groups', { p_caller_user_id: userId }).select('group_id')
        .eq('my_status', 'approved').in('group_id', ids),
    ]);
    if (directory.error || membership.error) throw new Error('Personal Results Unavailable');
    const approved = new Set((membership.data || []).map(row => row.group_id));
    for (const id of ids) {
      const item = directory.data?.[id];
      if (item) details[id] = { friends: Number(item.friends) || 0, live: item.live === true, member: approved.has(id) };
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

export function useNightDirectory(podHomeGames, userId, sort) {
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
        const details = await nightDetails(supabase, userId, podHomeGames);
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
  const options = userId ? prefs : { ...prefs, now: false, friends: false };
  const matches = browseGames(displayGames, current?.details || {}, sort ? {...options, sort} : options);
  const labels = key => [...new Set([...displayGames.map(row => row[key]), prefs[key]].filter(Boolean))].sort();
  const choose = (key, label, options) => (
    <LobbyPodField label={label} icon="filter">
      <select aria-label={label} value={prefs[key] || ''} onChange={e => change(key, e.target.value)}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </LobbyPodField>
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
              <div className="pnm-lobby-pod__actions">
                {[['open', 'Open Seats'], ['soon', 'Starting Soon'], ['recurring', 'Recurring'], ['verified', 'Verified Page'],
                  ...(userId ? [['friends', 'Friends Attending'], ['now', 'Playing Now']] : [])].map(([key, label]) => (
                    <LobbyPodAction key={key} variant={prefs[key] ? 'primary' : 'secondary'}
                      aria-pressed={!!prefs[key]} onClick={() => change(key, !prefs[key])}>{label}</LobbyPodAction>
                  ))}
                <LobbyPodAction variant="secondary" onClick={() => setPrefs({})}>Reset Filters</LobbyPodAction>
              </div>
              {!userId && <p>Sign In To See Friends Attending, Active Games And Member Cameras.</p>}
            </details>
          </LobbyPodPanel>}
          {current?.error && <p role="status">Friends, Active Games And Member Cameras Are Unavailable. Search Again To Retry.</p>}
    {loading && <p role="status">Checking Friends And Active Games</p>}
  </>;
  return { matches, controls, loading, failed: !!current?.error, reset: () => setPrefs({}) };
}

export function NightBadges({ game, onCamera, compact = false }) {
  if (!game) return null;
  const { row: v, live, friends, member, soon, recurring } = game;
  return (
                <div className="flex flex-wrap items-center gap-2 text-sm text-sky-100">
                  {v.page_verified && <strong>Verified Page</strong>}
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
