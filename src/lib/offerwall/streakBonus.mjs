/**
 * Micro Task streak: the one place that says what a streak is and what it pays.
 * The feed shows these numbers and the postback route pays them, so a player is
 * never promised a bonus that does not exist.
 *
 * A streak day is an America/Chicago day with at least one partner-paid credit.
 * A large reward that is held was still reported by the partner that day, so it
 * counts. A screen-out consolation is house money and does not extend a streak.
 */
export const STREAK_BONUSES = Object.freeze([
  Object.freeze({ days: 3, diamonds: 50, actionKey: 'micro_task_streak_3' }),
  Object.freeze({ days: 7, diamonds: 150, actionKey: 'micro_task_streak_7' }),
]);

const HISTORY_DAYS = 45;
const HISTORY_ROWS = 1000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });

export function chicagoDay(ms) {
  return dayFormat.format(new Date(ms));
}

function dayBefore(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

export function computeStreak(ledgerRows = [], now = Date.now()) {
  const days = new Set();
  let earnedTodayCount = 0;
  const today = chicagoDay(now);
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (!['credited', 'held'].includes(String(row?.status || '').trim().toLowerCase())) continue;
    const at = Date.parse(row?.created_at || '');
    if (!Number.isFinite(at)) continue;
    const day = chicagoDay(at);
    days.add(day);
    if (day === today) earnedTodayCount += 1;
  }
  let cursor = days.has(today) ? today : dayBefore(today);
  let currentDays = 0;
  let startDay = '';
  while (days.has(cursor)) {
    currentDays += 1;
    startDay = cursor;
    cursor = dayBefore(cursor);
  }
  const next = STREAK_BONUSES.find((bonus) => bonus.days > currentDays) || null;
  return {
    currentDays,
    startDay,
    earnedTodayCount,
    nextMilestoneDays: next ? next.days : null,
    nextBonusDiamonds: next ? next.diamonds : 0,
  };
}

/**
 * Pay every bonus the player's streak has reached. award_diamonds_v2 pays a
 * reference once, and the reference names the day the streak began, so a repeat
 * call pays nothing and a new streak can earn again. Call it after any credit
 * the partner reports, including a repeat of one, so a failed award is paid by
 * the next postback.
 */
export async function payStreakBonuses(supabase, { userId, now = Date.now() } = {}) {
  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('status, created_at')
    .eq('user_id', userId)
    .eq('kind', 'credit')
    .in('status', ['credited', 'held', 'reversed'])
    .gte('created_at', new Date(now - HISTORY_DAYS * 86_400_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(HISTORY_ROWS);
  if (error) throw new Error(`streak history unreadable: ${error.message}`);
  const streak = computeStreak(data, now);
  // A streak that reaches the edge of what was read began earlier than its first
  // visible day, so that day is not its name. Its bonuses were paid long ago.
  const edgeDay = chicagoDay(now - (HISTORY_DAYS - 1) * 86_400_000);
  // A payment taken back leaves the streak shorter, but the run keeps its name:
  // a new name would pay the same bonuses again.
  const seen = new Set(data.map((row) => chicagoDay(Date.parse(row.created_at))));
  let runStart = streak.startDay;
  while (runStart && seen.has(dayBefore(runStart))) runStart = dayBefore(runStart);
  if (runStart <= edgeDay || data.length >= HISTORY_ROWS) return [];
  const paid = [];
  for (const bonus of STREAK_BONUSES) {
    if (streak.currentDays < bonus.days) continue;
    const { data: award, error: awardError } = await supabase.rpc('award_diamonds_v2', {
      p_user_id: userId,
      p_action_key: bonus.actionKey,
      p_reference_id: `${bonus.actionKey}:${userId}:${runStart}`,
      p_target_id: null,
      p_metadata: { source: 'earn_diamonds_streak', streak_days: streak.currentDays, streak_start: runStart },
    });
    if (awardError) throw new Error(`${bonus.actionKey} not paid: ${awardError.message}`);
    if (award?.success) paid.push({ actionKey: bonus.actionKey, diamonds: award.awarded });
    else if (award?.reason !== 'duplicate' && award?.reason !== 'action_limit') {
      throw new Error(`${bonus.actionKey} refused: ${award?.reason || 'no answer'}`);
    }
  }
  return paid;
}
