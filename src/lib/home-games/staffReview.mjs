// Staff review of game-night safety reports and possible underage flags
// (2026-12-18). hg_flag_underage holds an account out of every new Home Game
// until hg_review_age_flag answers, and hg_safety_alert stays open until
// hg_resolve_safety_alert. Both answers are service-role only, so staff reach
// them here, through the Home Game Operations page, or not at all.
// Pinned by __tests__/home-game-staff-review.test.mjs.
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
export const AGE_OUTCOMES = Object.freeze(['cleared', 'confirmed']);
const SHOWN = 100;

const rowsOf = (result) => { if (result.error) throw result.error; return result.data || []; };
const byId = (rows, name) => new Map(rows.map((r) => [r.id, r[name]]));

// Open items, emergencies first and then oldest first: the longest wait is
// the person still held out of games.
export async function readStaffReview(db) {
  const [safety, flags] = await Promise.all([
    db.from('hg_safety_alerts').select('id, game_id, user_id, kind, note, created_at').is('resolved_at', null).order('created_at', { ascending: true }).limit(SHOWN),
    db.from('hg_age_flags').select('id, user_id, group_id, note, created_at').is('reviewed_at', null).order('created_at', { ascending: true }).limit(SHOWN),
  ]).then((all) => all.map(rowsOf));
  const ids = (list) => [...new Set(list.filter(Boolean))];
  const read = async (table, columns, wanted) => {
    const rows = [];
    for (let i = 0; i < wanted.length; i += SHOWN) rows.push(...rowsOf(await db.from(table).select(columns).in('id', wanted.slice(i, i + SHOWN))));
    return rows;
  };
  const games = await read('commander_home_games', 'id, title, group_id', ids(safety.map((r) => r.game_id)));
  const [groups, people] = await Promise.all([
    read('commander_home_groups', 'id, name', ids([...games.map((g) => g.group_id), ...flags.map((r) => r.group_id)])),
    read('profiles', 'id, display_name, username', ids([...safety, ...flags].map((r) => r.user_id))),
  ]);
  const game = new Map(games.map((g) => [g.id, g]));
  const group = byId(groups, 'name');
  const person = new Map(people.map((p) => [p.id, p]));
  const player = (id) => ({ name: person.get(id)?.display_name || person.get(id)?.username || 'Account Removed', username: person.get(id)?.username || null });
  return {
    safety: safety.map((r) => ({ id: r.id, kind: r.kind, note: r.note, created_at: r.created_at, game: game.get(r.game_id)?.title || 'Home Game', group: group.get(game.get(r.game_id)?.group_id) || null, player: player(r.user_id) }))
      .sort((a, b) => (b.kind === 'emergency') - (a.kind === 'emergency')),
    ageFlags: flags.map((r) => ({ id: r.id, note: r.note, created_at: r.created_at, group: group.get(r.group_id) || null, player: player(r.user_id) })),
  };
}

// One staff answer: { safety: id } or { ageFlag: id, outcome }. Returns the
// HTTP status to send; an unexpected database error is thrown.
export async function answerStaffReview(db, body, staff) {
  let result;
  if (!isUuid(staff)) return 400;
  if (isUuid(body?.safety)) result = await db.rpc('hg_resolve_safety_alert', { p_alert: body.safety, p_staff: staff });
  else if (isUuid(body?.ageFlag) && AGE_OUTCOMES.includes(body.outcome)) result = await db.rpc('hg_review_age_flag', { p_flag: body.ageFlag, p_outcome: body.outcome, p_staff: staff });
  else return 400;
  if (!result.error) return 200;
  // Another admin answered first.
  if (/^(ALERT|FLAG)_UNAVAILABLE$/.test(result.error.message || '')) return 409;
  throw result.error;
}
