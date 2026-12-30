import { isListedRoom } from './listedRooms.mjs';
import { readOperatorCash, operatorCashVenueIds } from './operatorCash.server.mjs';

// Only explicit public venue associations may add observations. Never use
// normalized name matching to join a floor to a different branch of a chain.
export async function operatorRows(db, directory, { venue, venueIdParam, parsedState, parsedBbox, search }, read = readOperatorCash) {
  const slug = v => v.pokeratlas_slug ? 'pa-' + v.pokeratlas_slug : v.slug;
  const ids = operatorCashVenueIds.filter(id => {
    const v = directory.get(String(id));
    if (!v || (venue && venue !== slug(v)) || (venueIdParam && String(id) !== String(venueIdParam).trim())) return false;
    if (parsedState && v.state !== parsedState) return false;
    if (search && !v.name.toLowerCase().includes(String(search).trim().toLowerCase())) return false;
    return !parsedBbox || (v.latitude >= parsedBbox.south && v.latitude <= parsedBbox.north &&
      v.longitude >= parsedBbox.west && v.longitude <= parsedBbox.east);
  });
  if (!ids.length) return [];
  const { data, error } = await db.from('poker_venues')
    .select('id,name,slug,city,state,address,venue_type,commander_enabled,is_active,is_suppressed,is_sandbox,canonical_venue_id,source,data_quality')
    // in-list: bounded by the fixed rooms in operatorCash.server.mjs (five today)
    .in('id', ids).eq('is_active', true).eq('is_suppressed', false).eq('is_sandbox', false)
    .abortSignal(AbortSignal.timeout(1250));
  if (error || !Array.isArray(data)) return [];
  const groups = await Promise.allSettled(data.map(async room => {
    const id = Number(room.id);
    const v = directory.get(String(id));
    if (!ids.includes(id) || !isListedRoom(room) || room.is_sandbox !== false || room.commander_enabled ||
        !['name','slug','city','state','address'].every(k => room[k] === v[k])) return [];
    const result = await read(id);
    const age = Date.now() - Date.parse(result?.observedAt);
    if (!result || result.venueId !== id || !(age >= 0 && age <= 90000)) return [];
    return result.games.map(g => ({
      venue_name: v.name, bravo_slug: slug(v), game_name: g.game,
      tables_running: g.tables_running, players_waiting: g.players_waiting,
      scrape_timestamp: result.observedAt, scrape_batch_id: 'operator-' + id + '-' + result.observedAt,
      source: 'operator', source_url: result.sourceUrl, observation_kind: 'observed', data_quality: 'operator_verified',
    }));
  }));
  return groups.flatMap(group => group.status === 'fulfilled' ? group.value : []);
}
