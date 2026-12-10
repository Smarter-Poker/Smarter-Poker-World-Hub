export function gameKey(type, stakes) {
  return [String(type).trim().toLowerCase(), String(stakes).replace(/[$\s]/g, '').toLowerCase()].join('|');
}

export function playerBoard(publicRoom, feed, venueId) {
  const byGame = new Map();
  const canonical = String(publicRoom?.venue?.id) === String(venueId);
  if (!canonical || !feed || (feed.venue_id != null && String(feed.venue_id) !== String(venueId))) {
    return { columns: [], reason: 'unavailable' };
  }
  const modern = Object.hasOwn(feed, 'mobile_waitlist_mode');
  const lists = Array.isArray(feed.waitlists) ? feed.waitlists : [];
  const games = modern ? (feed.mobile_games || []) : (publicRoom.live_games || []).filter(g => ['running', 'waiting'].includes(g.status));
  const offered = new Map(games.map(g => [gameKey(g.game_type, g.stakes), g]));
  const open = modern ? feed.mobile_waitlist_mode === 'join' && feed.room_open === true : publicRoom.room_open === true;
  for (const g of [...lists, ...games]) {
    if (!g.game_type || !g.stakes) continue;
    const key = gameKey(g.game_type, g.stakes);
    if (byGame.has(key)) continue;
    byGame.set(key, { gameType: g.game_type, stakes: g.stakes, players: g.players || [],
      count: Number(g.count) || 0, kind: offered.get(key)?.kind, canJoin: open && (offered.has(key) || !modern) });
  }
  return { columns: [...byGame.values()], reason: modern ? feed.mobile_waitlist_reason : (open ? 'open' : 'closed') };
}

export async function submitPlayerGame(col, venueId, token, request = fetch) {
  try {
    const response = await request('/api/commander/waitlist/public-join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ venue_id: Number(venueId), game_type: col.gameType, stakes: col.stakes }),
    });
    const result = await response.json();
    if (response.ok && result.success) {
      const data = result.data;
      const entry = data?.entry?.id ? { ...data.entry, status_token: data.status_token,
        position: data.position, venue_time_zone: data.venue_time_zone } : null;
      return { ...col, status: 'joined', message: 'Joined', entry };
    }
    if (result.error?.code === 'ALREADY_ON_WAITLIST') return { ...col, status: 'existing', message: 'Already On List' };
    return { ...col, status: 'failed', message: result.error?.message || 'Could Not Join' };
  } catch {
    return { ...col, status: 'failed', message: 'Unable To Confirm Signup' };
  }
}
