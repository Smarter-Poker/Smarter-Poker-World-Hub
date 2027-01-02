/**
 * Diamonds for a table report, and only when a second player says the same (agreed plan,
 * owner order 2027-01-01). Nothing is paid for a report nobody confirmed.
 *
 * The same room and game, two different accounts at least a day old, within an hour of each
 * other, and a table count no more than one apart. Each is paid at most once per room per
 * Chicago day; the amount, two a day, the daily cap and the budget are award_diamonds_v2's.
 *
 * Both phones must have been at the room (owner order 2027-01-02): two accounts can agree from a
 * sofa. The position is compared once and thrown away; only the yes or no is kept.
 *
 * The same two players are paid together at most three times in thirty days: friends who play
 * together are welcome, two accounts confirming each other for a living are not.
 */
import { normalizeGameName } from '../../components/poker-near-me/normalize-game.js';
import { milesBetween } from './nearbyRooms.mjs';

export const REPORT_ACTION = 'table_report_confirmed';
export const AGREE_WITHIN_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const PAIR_LIMIT = 3;
const PAIR_DAYS = 30;

/** One city first, for six weeks: reports are only worth reading where enough players make them. */
export const LAUNCH = Object.freeze({ action: 'table_report_confirmed_launch', city: 'Chicago', lat: 41.8781, lng: -87.6298, miles: 90, through: '2027-02-14', diamonds: 25 });
export const REPORT_DIAMONDS = 10;
export function inLaunch(room, now = new Date()) {
  const lat = Number(room?.latitude ?? room?.lat); const lng = Number(room?.longitude ?? room?.lng);
  return Boolean(lat && lng) && chicagoDay(now) <= LAUNCH.through && milesBetween(LAUNCH, { lat, lng }) <= LAUNCH.miles;
}
/** Within a mile, by a phone that knows where it is to within a mile: a casino is big and GPS is poor indoors. */
export function isAtRoom(room, here) {
  const at = { lat: here?.lat, lng: here?.lng };
  const spot = { lat: Number(room?.latitude), lng: Number(room?.longitude) };
  if (![at.lat, at.lng].every((value) => typeof value === 'number' && Number.isFinite(value)) || Math.abs(at.lat) > 90 || Math.abs(at.lng) > 180) return false;
  if (!spot.lat || !spot.lng || !(here.accuracy >= 0 && here.accuracy <= 1609)) return false;
  return milesBetween(at, spot) <= 1;
}
/** One game, however a form spelled it: "NL Holdem", "nlh" and "No Limit Hold'em" are the same, 1/2 and 1/2/5 are not. */
const named = (report) => {
  const stakes = String(report.stakes || '').toLowerCase().replace(/[$\s]/g, '').replace(/-/g, '/');
  const words = String(report.game_type || '').toLowerCase().trim();
  const known = normalizeGameName(({ nlh: 'No Limit Holdem', plo: 'Pot Limit Omaha', lhe: 'Limit Holdem' })[words] || words.replace(/hold'?\s*'?em/, 'holdem')).type;
  return `${stakes} ${known === 'Unknown' ? words : known}`.trim();
};

/** A report by somebody else that agrees with this one, one from the room before the newest, or null. */
export function agreeingReport(mine, others) {
  const at = Date.parse(mine?.created_at);
  return (others || []).filter((other) => other.user_id && other.user_id !== mine.user_id && named(other) === named(mine)
    && mine.table_count > 0 && other.table_count > 0 && Math.abs(other.table_count - mine.table_count) <= 1
    && Math.abs(at - Date.parse(other.created_at)) <= AGREE_WITHIN_MS)
    .sort((a, b) => Number(Boolean(b.at_room)) - Number(Boolean(a.at_room)) || Date.parse(b.created_at) - Date.parse(a.created_at))[0] || null;
}

const chicagoDay = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** Pays both players. Returns what this player was paid, 0 when nobody has agreed yet. Never throws: a report stands without it. */
export async function rewardAgreement({ supabase, award, mine, now = new Date(), onAgreed = null }) {
  try {
    const { data, error } = await supabase.from('live_games').select('user_id, stakes, game_type, table_count, at_room, created_at')
      .eq('venue_id', mine.venue_id).neq('user_id', mine.user_id)
      .gte('created_at', new Date(now.getTime() - AGREE_WITHIN_MS).toISOString()).order('created_at', { ascending: false }).limit(50);
    const other = error ? null : agreeingReport(mine, data);
    if (!other) return 0;
    const players = [mine.user_id, other.user_id];
    // in-list: bounded to the two players who agree
    const { data: profiles, error: profileError } = await supabase.from('profiles').select('id, created_at').in('id', players);
    const settled = new Set((profileError ? [] : profiles || []).filter((profile) => now - Date.parse(profile.created_at) >= DAY_MS).map((profile) => profile.id));
    // A day-old second account cannot confirm a first one.
    if (!players.every((id) => settled.has(id))) return 0;
    // The game is confirmed whether or not these two are still paid for saying so.
    if (onAgreed) await onAgreed(players);
    if (!mine.at_room || !other.at_room) return 0;
    const { data: room } = await supabase.from('poker_venues').select('latitude, longitude').eq('id', mine.venue_id).limit(1);
    const action = inLaunch(room?.[0], now) ? LAUNCH.action : REPORT_ACTION;
    // in-list: bounded to the two names one reward goes by
    const { count: together, error: pairError } = await supabase.from('diamond_transactions').select('id', { count: 'exact', head: true })
      .eq('user_id', mine.user_id).in('transaction_type', [REPORT_ACTION, LAUNCH.action]).contains('metadata', { agreed_with: other.user_id })
      .gte('created_at', new Date(now.getTime() - PAIR_DAYS * DAY_MS).toISOString());
    // Not knowing is not permission to pay.
    if (pairError || !(together < PAIR_LIMIT)) return 0;
    let paid = 0;
    for (const id of players) {
      const answer = await award(supabase, { p_user_id: id, p_action_key: action,
        p_reference_id: `${REPORT_ACTION}_${mine.venue_id}_${chicagoDay(now)}_${id}`, p_target_id: String(mine.venue_id),
        p_metadata: { venue_id: mine.venue_id, game: named(mine), agreed_with: players.find((player) => player !== id) } });
      if (id === mine.user_id && answer.ok && answer.data?.success === true) paid = Number(answer.data.awarded) || 0;
    }
    return paid;
  } catch { return 0; }
}
