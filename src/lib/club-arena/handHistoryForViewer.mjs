/**
 * A STORED CLUB ARENA HAND, AS AN ORDINARY PLAYER MAY SEE IT (2026-12-08).
 *
 * Security review F4.3, the World Hub half. At a table created with
 * `tables.is_anonymous` the engine shows every seat as "Player <seat>" and
 * every other seat's account id as an alias. The stored hand does not: the
 * `hand_history` row keeps every real account id (players[].userId, and the
 * same ids inside actions, winners, showdown, pots, hole_cards keys and the
 * other JSON columns) and the real usernames.
 *
 * Club Arena migration 20261208201041 adds `public.hand_history_for_viewer`,
 * the participant's view of the archive, and a later window migration closes
 * the direct read of an anonymous hand from `hand_history` for a signed-in
 * caller. Browser code here reads that view. A World Hub API route that reads
 * with the service role is not affected by RLS, so a route that hands stored
 * hands of OTHER seats to an ordinary player passes every row through
 * `maskHandRowsForViewer` below before it uses or returns it.
 *
 * This is the SAME rule as the database function fn_ca_hand_json_for_viewer:
 *
 *   - a hand is anonymous when any players[] entry carries "anonymous": true
 *     or its table is anonymous (fn_ca_hand_is_anonymous);
 *   - in an anonymous hand every other player's account id (players[].userId,
 *     at least 32 characters, not the viewer's) is replaced, everywhere in
 *     every identity column, by md5("<secret>:<hand id>:<account id>")
 *     written as a uuid. The secret is the one row of
 *     public.ca_hand_alias_secret, readable by the service role only, so the
 *     alias here is byte-identical to the one the view returns;
 *   - every object that describes a player (it carries a user or player id)
 *     gets its name fields set to "Player <seat>" and its picture and
 *     cosmetic fields removed (fn_ca_anonymous_hand_names);
 *   - winner_name and summary are withheld;
 *   - the viewer's own id is kept, exactly as the live table keeps it.
 *
 * Horses and people are treated identically: nothing here reads is_horse.
 *
 * Fail closed. "Could not tell" never reads as "ordinary hand":
 *   - a tables lookup that errors marks every hand it could not classify as
 *     anonymous;
 *   - an anonymous hand that cannot be aliased (the secret is missing or
 *     unreadable, for example before the migration installs) is WITHHELD, not
 *     returned with real ids. The database view refuses the same read with
 *     ANONYMOUS_HAND_ALIAS_UNAVAILABLE;
 *   - an anonymous row read without its `players` column has every identity
 *     column it does carry set to null, because the alias list comes from
 *     players and nothing else can be aliased safely.
 *
 * Server only (node:crypto). Browser code reads hand_history_for_viewer.
 */
import { createHash } from 'node:crypto';

export const HAND_VIEWER_VIEW = 'hand_history_for_viewer';

/** The JSON columns the view passes through fn_ca_hand_json_for_viewer. */
export const HAND_IDENTITY_JSON_COLUMNS = Object.freeze([
  'winners',
  'players',
  'actions',
  'hole_cards',
  'board',
  'pots',
  'showdown',
  'rit_boards',
  'bomb_pot',
  'daily_mission_events',
  'winners_by_board',
  'kill_pot',
  'cash_rake_policy',
  'public_memory_domain',
  'cadence',
]);

/** Text columns the view withholds for an anonymous hand. */
export const HAND_WITHHELD_TEXT_COLUMNS = Object.freeze(['winner_name', 'summary']);

const TABLE_LOOKUP_CHUNK = 200;

const PERSON_KEYS =['userId', 'user_id', 'playerId', 'player_id', 'winnerId', 'winner_id'];
const NAME_KEYS = new Set([
  'username', 'name', 'display_name', 'displayName', 'player_name',
  'playerName', 'winner_name', 'winnerName', 'arena_name',
]);
const ART_KEYS = new Set([
  'avatar_url', 'avatarUrl', 'avatar', 'equipped_frame',
  'equipped_aura', 'frame', 'aura', 'playerNumber', 'player_number',
]);

/** Postgres `->>` on one JSON value: the text, or null for missing/JSON null. */
function jsonText(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function parseJsonColumn(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return value; }
}

/** fn_ca_hand_is_anonymous: an engine stamp in players[] or an anonymous table. */
export function isAnonymousHand(players, tableIsAnonymous) {
  const list = parseJsonColumn(players);
  if (Array.isArray(list) && list.some((entry) => (
    entry && typeof entry === 'object' && !Array.isArray(entry) && entry.anonymous === true
  ))) {
    return true;
  }
  return tableIsAnonymous === true;
}

/** md5("<secret>:<hand id>:<account id>")::uuid, as Postgres writes it. */
export function handAlias(secret, handId, accountId) {
  const hex = createHash('md5').update(`${secret}:${handId}:${accountId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** fn_ca_anonymous_hand_names, value for value. */
export function anonymousHandNames(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((entry) => anonymousHandNames(entry));
  if (typeof value !== 'object') return value;
  const isPerson = PERSON_KEYS.some((key) => Object.prototype.hasOwnProperty.call(value, key));
  const seat = jsonText(value.seat) ?? jsonText(value.seat_number) ?? jsonText(value.seatNumber);
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isPerson && ART_KEYS.has(key)) continue;
    if (isPerson && NAME_KEYS.has(key) && typeof entry === 'string') {
      out[key] = seat !== null && /^[0-9]+$/.test(seat) ? `Player ${seat}` : 'Player';
    } else {
      out[key] = anonymousHandNames(entry);
    }
  }
  return out;
}

/** The account ids fn_ca_hand_json_for_viewer aliases for this viewer. */
export function otherAccountIds(players, viewerId) {
  const list = parseJsonColumn(players);
  if (!Array.isArray(list)) return [];
  const viewer = viewerId === undefined || viewerId === null ? null : String(viewerId);
  const ids = new Set();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const uid = jsonText(entry.userId);
    if (uid !== null && uid.length >= 32 && uid !== viewer) ids.add(uid);
  }
  return [...ids];
}

/** fn_ca_hand_json_for_viewer for one JSON value of an anonymous hand. */
export function aliasHandJsonForViewer({ handId, players, viewerId, secret, value }) {
  if (value === null || value === undefined) return value;
  const parsed = parseJsonColumn(value);
  let text = JSON.stringify(parsed);
  for (const uid of otherAccountIds(players, viewerId)) {
    text = text.split(uid).join(handAlias(secret, handId, uid));
  }
  return anonymousHandNames(JSON.parse(text));
}

/**
 * One row of an anonymous hand as the viewer may see it, or null when it
 * must be withheld. Ordinary hands never reach this function.
 */
export function maskAnonymousHandRow(row, { viewerId, secret }) {
  if (!secret) return null;
  const handId = row?.id;
  const out = { ...row };
  const hasPlayers = Object.prototype.hasOwnProperty.call(row, 'players');
  if (!handId) {
    // The alias is keyed by the hand id; a row read without it cannot be
    // aliased, so its identity columns are not returned.
    for (const column of HAND_IDENTITY_JSON_COLUMNS) {
      if (Object.prototype.hasOwnProperty.call(out, column)) out[column] = null;
    }
  } else {
    const players = hasPlayers ? row.players : null;
    for (const column of HAND_IDENTITY_JSON_COLUMNS) {
      if (!Object.prototype.hasOwnProperty.call(out, column)) continue;
      out[column] = hasPlayers
        ? aliasHandJsonForViewer({ handId, players, viewerId, secret, value: row[column] })
        : null;
    }
  }
  for (const column of HAND_WITHHELD_TEXT_COLUMNS) {
    if (Object.prototype.hasOwnProperty.call(out, column)) out[column] = null;
  }
  return out;
}

async function readAnonymousTableIds(db, tableIds) {
  const anonymous = new Set();
  if (!tableIds.length) return { anonymous, unknown: new Set() };
  const unknown = new Set();
  // in-list: bounded to TABLE_LOOKUP_CHUNK ids per request.
  for (let index = 0; index < tableIds.length; index += TABLE_LOOKUP_CHUNK) {
    const chunk = tableIds.slice(index, index + TABLE_LOOKUP_CHUNK);
    try {
      const { data, error } = await db.from('tables').select('id, is_anonymous').in('id', chunk);
      if (error || !Array.isArray(data)) {
        chunk.forEach((id) => unknown.add(id));
        continue;
      }
      for (const table of data) {
        if (table?.is_anonymous === true) anonymous.add(String(table.id));
      }
    } catch {
      chunk.forEach((id) => unknown.add(id));
    }
  }
  return { anonymous, unknown };
}

async function readAliasSecret(db) {
  try {
    const { data, error } = await db
      .from('ca_hand_alias_secret')
      .select('secret')
      .eq('id', true)
      .maybeSingle();
    if (error || !data?.secret) return null;
    return String(data.secret);
  } catch {
    return null;
  }
}

/**
 * Every row passed through the viewer rule. `db` must be a service-role
 * client (it reads tables.is_anonymous and the alias secret). Returns the
 * rows that may be shown, in order, and how many anonymous hands were
 * withheld because they could not be aliased.
 */
export async function maskHandRowsForViewer(db, rows, viewerId) {
  const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
  if (!list.length) return { rows: [], withheld: 0 };

  const tableIds = [...new Set(list.map((row) => row.table_id).filter(Boolean).map(String))];
  const { anonymous: anonymousTables, unknown } = await readAnonymousTableIds(db, tableIds);

  const isAnonymous = list.map((row) => {
    const tableId = row.table_id ? String(row.table_id) : null;
    // A row read without its table_id column cannot be classified (its table
    // may be anonymous even when no players[] entry is stamped, as in hands
    // written before 2026-12-02): treat it as anonymous.
    const unclassifiable = !Object.prototype.hasOwnProperty.call(row, 'table_id');
    return unclassifiable
      || (tableId !== null && unknown.has(tableId))
      || isAnonymousHand(row.players, tableId !== null && anonymousTables.has(tableId));
  });

  const secret = isAnonymous.some(Boolean) ? await readAliasSecret(db) : null;
  const out = [];
  let withheld = 0;
  list.forEach((row, index) => {
    if (!isAnonymous[index]) {
      out.push(row);
      return;
    }
    const masked = maskAnonymousHandRow(row, { viewerId, secret });
    if (masked) out.push(masked);
    else withheld += 1;
  });
  return { rows: out, withheld };
}

/** One row through the viewer rule; null when it must be withheld. */
export async function maskHandRowForViewer(db, row, viewerId) {
  if (!row) return row ?? null;
  const { rows } = await maskHandRowsForViewer(db, [row], viewerId);
  return rows[0] || null;
}

export default {
  HAND_VIEWER_VIEW,
  HAND_IDENTITY_JSON_COLUMNS,
  HAND_WITHHELD_TEXT_COLUMNS,
  isAnonymousHand,
  handAlias,
  anonymousHandNames,
  otherAccountIds,
  aliasHandJsonForViewer,
  maskAnonymousHandRow,
  maskHandRowsForViewer,
  maskHandRowForViewer,
};
