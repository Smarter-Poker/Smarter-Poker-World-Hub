/**
 * THE ALL-DAY PLAYER CHECK: the doors between signing in and a seat.
 *
 * On 2026-12-24 every player who had to accept the terms was locked out from
 * 4:24 to 8:12 AM Chicago. The published client asked for terms the database
 * refused. table-socket-probe signed in and opened a table every five minutes
 * the whole time and stayed green, because it never read the client players
 * were given, never pressed Accept, and never tried a seat. It now does, with
 * the steps below, and `withCronHealth` raises one critical alert at the second
 * failure in a row and closes it on the next good run.
 *
 * Nothing here takes a seat or moves a chip. The seat step asks the real
 * buy-in door for an amount below the table's minimum and requires that exact
 * refusal: the door has then checked the session, the caller and the freeze,
 * found the table, and stopped before any row is written. A hand is watched,
 * not played; a played hand is certified daily by Club Arena's Rabbit Hunt
 * Certification, in a club made for it and retired after.
 */
import { randomUUID } from 'node:crypto';

export const CLIENT_BASE = 'https://smarter.poker/hub/club-arena';
export const PLAYER_CHECK_ALERT = Object.freeze({
  alertname: 'PlayerCheckFailing',
  severity: 'critical',
  subject: 'Players may not be able to get in or play: the all-day player check',
});
const REVISION = /["'`](\d{4}-\d{2}-\d{2}-[0-9a-f]{16})["'`]/g;
const STEP_TIMEOUT_MS = 6_000;

/** 04:00 to 06:00 Chicago is the closed window: nothing new runs in it. */
export function inClosedWindow(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23' }).format(now));
  return hour >= 4 && hour < 6;
}

async function text(fetchImpl, url) {
  const answer = await fetchImpl(url, { signal: AbortSignal.timeout(STEP_TIMEOUT_MS), headers: { 'Cache-Control': 'no-cache' } });
  if (!answer.ok) throw new Error(`${new URL(url).pathname} answered HTTP ${answer.status}`);
  return answer.text();
}

/**
 * The client players are given right now: the page, its script, and the terms
 * revision that script will send. Read from the served files, never from source.
 */
export async function readPublishedClient({ fetchImpl = fetch, base = CLIENT_BASE } = {}) {
  const origin = new URL(base).origin;
  const page = await text(fetchImpl, base);
  const entry = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(page)?.[1]
    || /<script[^>]+src="([^"]+)"[^>]+type="module"/.exec(page)?.[1];
  if (!entry) throw new Error('the Club Arena page names no script');
  const script = await text(fetchImpl, new URL(entry, origin).href);
  let source = script;
  const chunk = /legalDates-[A-Za-z0-9_-]+\.js/.exec(script)?.[0];
  if (chunk) source = await text(fetchImpl, new URL(chunk, new URL(entry, origin)).href);
  const revisions = new Set([...source.matchAll(REVISION)].map((m) => m[1]));
  if (revisions.size !== 1) throw new Error(`the published client names ${revisions.size} terms revisions, not one`);
  let release = null;
  try {
    release = JSON.parse(await text(fetchImpl, `${base}/build-info.json`)).ca_sha ?? null;
  } catch { /* the release name is evidence, not a door */ }
  return { terms_revision: [...revisions][0], release };
}

/**
 * The client asks nothing of a player who already accepted later terms
 * (Club Arena legalDates.ts, coversPublishedTerms), and the database refuses to
 * put older terms over newer ones. So after an older client is put back this
 * account, which accepted the newer terms, is not asked either.
 */
export async function alreadyCoveredByLaterTerms({ player, playerId, revision }) {
  const { data, error } = await player.from('profiles').select('club_arena_tos_revision').eq('id', playerId).maybeSingle();
  if (error || !data) throw new Error(`the player's own terms could not be read (${error?.message || 'no profile'})`);
  const day = (value) => /^(\d{4}-\d{2}-\d{2})-[0-9a-f]{16}$/.exec(value || '')?.[1] || '';
  return day(data.club_arena_tos_revision) > day(revision);
}

/** What pressing Accept does, with the revision the published client sends. */
export async function acceptPublishedTerms({ token, revision, fetchImpl = fetch, origin = new URL(CLIENT_BASE).origin }) {
  const answer = await fetchImpl(`${origin}/api/club-arena/accept-tos`, {
    method: 'POST',
    signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': randomUUID() },
    body: JSON.stringify({ termsRevision: revision }),
  });
  const receipt = await answer.json().catch(() => null);
  if (!answer.ok) throw new Error(`terms ${revision} refused (HTTP ${answer.status}: ${String(receipt?.error || 'no reason').slice(0, 80)})`);
  if (receipt?.success !== true || receipt.termsRevision !== revision) throw new Error('the terms acceptance was not confirmed');
  return { http_status: answer.status };
}

/** The club lobby and the table's own row, read as this signed-in player. */
export async function openLobby({ player, tableId }) {
  const table = await player.from('tables').select('id, club_id, min_buy_in, max_players, status').eq('id', tableId).maybeSingle();
  if (table.error) throw new Error(`the table list was refused (${table.error.message})`);
  if (!table.data) throw new Error('the lobby does not show a table that is dealing');
  const lobby = await player.rpc('get_club_home', { p_club_key: table.data.club_id });
  if (lobby.error) throw new Error(`the club lobby was refused (${lobby.error.message})`);
  if (lobby.data?.found !== true) throw new Error(`the club lobby did not open (${lobby.data?.reason || 'not found'})`);
  return table.data;
}

/**
 * Ask for a seat with less than the minimum. Only the door's own "below the
 * minimum" passes. Anything else, a success included, is a failure.
 */
export async function askForASeat({ player, playerId, table }) {
  const minimum = Number(table.min_buy_in);
  if (!(minimum > 0.01)) return { skipped: 'this table has no minimum to be refused by' };
  const { error } = await player.rpc('atomic_table_buyin', {
    p_user_id: playerId,
    p_table_id: table.id,
    p_seat_number: 1,
    p_amount: 0.01,
    p_auto_rebuy: false,
    p_club_id: table.club_id,
  });
  if (!error) throw new Error('the seat door accepted a buy-in below the minimum');
  if (/^PLATFORM_FROZEN/.test(error.message)) return { skipped: 'buy-ins are closed for a break' };
  if (!/^Buy-in below table minimum/.test(error.message)) throw new Error(`the seat door refused the player (${error.message.slice(0, 120)})`);
  return { refused_as_expected: true };
}
