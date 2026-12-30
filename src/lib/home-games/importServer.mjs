import { collectHomeGames } from './collector.mjs';
import { checkedSource } from './collectorSource.mjs';

export const isId = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const area = /^[\p{L}][\p{L} .’'-]{0,59}$/u;

export function sourceInput(input, actor) {
  const row = Object.fromEntries(
    ['city', 'state', 'country', 'timezone', 'format', 'url', 'permission'].map((k) => [
      k,
      clean(input[k]),
    ])
  );
  if (
    ![row.city, row.state, row.country].every((x) => area.test(x)) ||
    !/^[A-Z]{2}$/.test(row.country) ||
    !row.timezone ||
    row.permission.length < 10 ||
    row.permission.length > 500 ||
    input.authorized !== true
  )
    return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: row.timezone });
    return checkedSource({ ...row, created_by: actor });
  } catch {
    return null;
  }
}

export async function refreshSource(db, source) {
  if (!source?.enabled) throw Error('Disabled');
  const started = new Date().toISOString();
  let batch;
  try {
    batch = await collectHomeGames(source);
    if (batch.games.length > 200)
      throw Error('Check Feed Format');
  } catch (error) {
    const { error: failure } = await db
      .from('pnm_game_sources')
      .update({ failed: true, last_run: started })
      .eq('id', source.id)
      .or('last_run.is.null,last_run.lt.' + started);
    if (failure) throw failure;
    throw error;
  }
  const { data, error } = await db.rpc('pnm_game_ingest', {
    p_source: source.id,
    p_games: batch.games,
    p_rejected: batch.rejected,
    p_started: started,
  });
  if (error) throw error;
  return data;
}

export function publicFilters(input) {
  const { id, city, state, offset = '0', limit = '20' } = input;
  if (id !== undefined && !isId(id)) return null;
  if (
    ![city, state].every((v) => v === undefined || (typeof v === 'string' && (!v || area.test(v))))
  )
    return null;
  if (
    ![limit, offset].every((v) => typeof v === 'string' && /^\d{1,5}$/.test(v)) ||
    +limit < 1 ||
    +limit > 50 ||
    +offset > 5000
  )
    return null;
  return { id, city, state, offset: +offset, limit: +limit };
}

export async function publicImports(db, filters, now = new Date()) {
  const { id, city, state, offset, limit } = filters;
  const fields = 'id,name,city,state,country,game_type,stakes,frequency,starts_at,last_seen_at';
  let q = db
    .from('pnm_game_imports')
    .select(fields + ',pnm_game_sources!inner(enabled)')
    .eq('status', 'published')
    .eq('pnm_game_sources.enabled', true)
    .gt('expires_at', now.toISOString());
  if (id) q = q.eq('id', id);
  if (city) q = q.ilike('city', city);
  if (state) q = q.ilike('state', state);
  const { data, error } = await q
    .order('last_seen_at', { ascending: false })
    .order('id')
    .range(offset, offset + limit);
  if (error) throw error;
  return {
    listings: data
      .slice(0, limit)
      .map((row) => Object.fromEntries(fields.split(',').map((k) => [k, row[k]]))),
    hasMore: data.length > limit,
  };
}

export function requestInput(body, actor) {
  const reason = clean(body?.reason);
  if (
    !isId(body?.id) ||
    !['claim', 'report'].includes(body.action) ||
    reason.length < 10 ||
    reason.length > 500
  )
    return null;
  if (body.group_id !== undefined && (body.action !== 'claim' || !isId(body.group_id))) return null;
  return {
    group_id: body.group_id || null,
    listing_id: body.id,
    reporter_id: actor,
    action: body.action,
    reason,
  };
}
