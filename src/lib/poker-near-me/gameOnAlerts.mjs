/**
 * "A Game Is On": tells the players who asked, once two different players in the room have
 * confirmed the same game. Never sent from an estimate, a schedule or one person's word.
 *
 * Who asked: everyone following the room, everyone who saved it, and everyone who picked this
 * game there. One message per room in twenty hours, three in total, never to the two reporters.
 * Quiet hours and the Venue Alerts switch are the notification gateway's.
 */
import { venueDisplayName } from './venueDisplayName.mjs';
import { normalizeGameName } from '../../components/poker-near-me/normalize-game.js';

export const GAME_ON_KIND = 'game_on';
export const ROOM_QUIET_MS = 20 * 60 * 60 * 1000;
export const MOST_A_DAY = 3;
const MOST_PLAYERS = 200;
const LONG_NAMES = { NLH: 'No Limit Holdem', PLO: 'Pot Limit Omaha', LHE: 'Limit Holdem' };
export const gameKey = (name) => normalizeGameName(String(name || '').replace(/^(NLH|PLO|LHE)\b/i, (short) => LONG_NAMES[short.toUpperCase()])).canonical;

/** The players still due a message, given what each was already sent. */
export function whoToTell(asked, sent, venueId, reporters, nowMs) {
  return [...new Set(asked)].filter((id) => id && !reporters.includes(id)).filter((id) => {
    const mine = sent.filter((row) => row.user_id === id && nowMs - Date.parse(row.created_at) < ROOM_QUIET_MS);
    return mine.length < MOST_A_DAY && !mine.some((row) => String(row.data?.venue_id) === String(venueId));
  }).slice(0, MOST_PLAYERS);
}

/** Returns how many players were told. Never throws: a report stands without it. */
export async function tellPlayersGameIsOn({ supabase, notify, report, reporters, nowMs = Date.now() }) {
  try {
    const { data: room, error: roomError } = await supabase.from('poker_venues').select('id, name').eq('id', report.venue_id).maybeSingle();
    if (roomError || !room) return 0;
    const [follows, saves, picks] = await Promise.all([
      supabase.from('page_followers').select('user_id').eq('page_type', 'venue').eq('page_id', String(room.id)).limit(MOST_PLAYERS),
      supabase.from('poker_near_me_favorites').select('user_id').eq('venue_id', String(room.id)).limit(MOST_PLAYERS),
      supabase.from('venue_game_alerts').select('user_id, game_type')// in-list: bounded to the room's stored name and the way pages show it
        .in('venue_name', [...new Set([room.name, venueDisplayName(room.name)])]).eq('active', true).limit(MOST_PLAYERS),
    ]);
    const game = [report.stakes, report.game_type].filter(Boolean).join(' ');
    const asked = [...(follows.data || []), ...(saves.data || []), ...(picks.data || []).filter((row) => /^any\b/i.test(row.game_type || '') || gameKey(row.game_type) === gameKey(game))].map((row) => row.user_id);
    if (!asked.length) return 0;
    const people = [...new Set(asked)].slice(0, MOST_PLAYERS);
    const { data: sent, error: sentError } = await supabase.from('notifications').select('user_id, created_at, data')
      // in-list: bounded to MOST_PLAYERS
      .in('user_id', people).eq('type', 'pnm_follow_update').contains('data', { kind: GAME_ON_KIND })
      .gte('created_at', new Date(nowMs - ROOM_QUIET_MS).toISOString()).limit(1000);
    // Not knowing who was told already is a reason to stay quiet.
    if (sentError) return 0;
    const due = whoToTell(people, sent || [], room.id, reporters, nowMs);
    const tables = report.table_count === 1 ? '1 Table' : `${report.table_count} Tables`;
    let told = 0;
    for (let at = 0; at < due.length; at += 20) {
      const answers = await Promise.all(due.slice(at, at + 20).map((userId) => notify(supabase, {
        userId, type: 'pnm_follow_update', title: `A Game Is On At ${room.name}`,
        body: `${game}, About ${tables}. Two Players Just Reported It.`,
        url: `/hub/venues/${room.id}`, tag: `game-on-${room.id}`, data: { kind: GAME_ON_KIND, venue_id: String(room.id) },
      })));
      told += answers.filter((answer) => answer?.ok).length;
    }
    return told;
  } catch { return 0; }
}
