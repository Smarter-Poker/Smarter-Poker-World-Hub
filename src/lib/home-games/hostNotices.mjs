// Notices that bring games about (2026-12-30): a review request after a game,
// "5 Players Near Austin Want NLH" to hosts who could schedule it, and one
// invitation to host for a regular of other people's games. And, since
// 2026-12-31, the 500 Diamonds a host earns once for a real first game.
//
// They ride the existing minute push dispatcher (pages/api/cron/push-dispatch.js)
// like the saved search sweep: no schedule of their own. Once an hour is enough,
// because the database sends only between ten in the morning and eight in the
// evening where the game is, only once each, and only to a player who has not
// switched the notice off. It NEVER throws.
import { readDemand } from './localInterest.mjs';

/** The one minute of each hour this runs in. A skipped minute waits an hour. */
export const HOST_NOTICES_MINUTE = 7;

export async function sendHostNotices(db, now = Date.now()) {
  if (new Date(now).getUTCMinutes() !== HOST_NOTICES_MINUTE) return { due: false };
  const stats = { due: true, reviews: -1, demand: -1, invites: -1, rewards: -1 };
  const step = async (name, work) => {
    try { stats[name] = await work(); }
    catch (error) { console.warn('[home-games] ' + name + ' notices failed:', error?.message || error); }
  };
  const call = async (name, args) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  };
  await step('reviews', async () => Number((await call('fn_home_game_recap_prompt'))?.prompts_sent) || 0);
  await step('demand', async () => {
    const demand = await readDemand(db, now);
    return demand.length ? Number(await call('hg_send_demand_alerts', { p_demand: demand })) || 0 : 0;
  });
  await step('invites', async () => Number(await call('hg_send_host_invites')) || 0);
  await step('rewards', async () => Number(await call('hg_pay_first_game_rewards')) || 0);
  return stats;
}
