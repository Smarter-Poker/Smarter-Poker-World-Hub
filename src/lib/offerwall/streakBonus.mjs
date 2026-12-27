/**
 * Micro Task streak: the one place that says what a streak is and what it pays.
 * The feed shows these numbers and the postback route pays them, so a player is
 * never promised a bonus that does not exist.
 *
 * A streak day is an America/Chicago day with at least one partner-paid credit.
 * A large reward that is held was still reported by the partner that day, so it
 * counts. A screen-out consolation is house money and does not extend a streak.
 * A credit with fraud flags does not count, and a streak bonus is not paid
 * while any counted day of the run carries fraud flags.
 *
 * Amounts, funded from house margin, never from a partner postback:
 *   5 Diamonds on each consecutive verified day from day 2
 *     (at most 5 a day, at most 35 in any seven Chicago days)
 *   50 Diamonds when the streak reaches 3 days
 *   150 Diamonds when the streak reaches 7 days
 * Each award is written to offerwall_ledger as kind streak_bonus.
 */
export const STREAK_BONUSES = Object.freeze([
  Object.freeze({ days: 3, diamonds: 50, actionKey: 'micro_task_streak_3' }),
  Object.freeze({ days: 7, diamonds: 150, actionKey: 'micro_task_streak_7' }),
]);

export const STREAK_DAILY = Object.freeze({
  fromDay: 2,
  diamonds: 5,
  actionKey: 'micro_task_streak_day',
  capPerDay: 5,
  capPerWeek: 35,
});

const HISTORY_DAYS = 45;
const HISTORY_ROWS = 1000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });

export function chicagoDay(ms) {
  return dayFormat.format(new Date(ms));
}

function dayBefore(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

function fraudHeld(row) {
  const flags = row?.fraud_flags;
  return Array.isArray(flags) ? flags.length > 0 : Boolean(flags && typeof flags === 'object' && Object.keys(flags).length);
}

function verifiedCredit(row) {
  if (String(row?.kind || 'credit').trim().toLowerCase() !== 'credit') return false;
  if (!['credited', 'held'].includes(String(row?.status || '').trim().toLowerCase())) return false;
  if (fraudHeld(row)) return false;
  return true;
}

export function computeStreak(ledgerRows = [], now = Date.now()) {
  const days = new Set();
  let earnedTodayCount = 0;
  const today = chicagoDay(now);
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (!verifiedCredit(row)) continue;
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
  const nextMilestone = STREAK_BONUSES.find((bonus) => bonus.days > currentDays) || null;
  const nextDaily = currentDays + (days.has(today) ? 0 : 1) >= STREAK_DAILY.fromDay - 1
    ? STREAK_DAILY.diamonds
    : 0;
  const next = nextMilestone;
  return {
    currentDays,
    startDay,
    earnedTodayCount,
    nextMilestoneDays: next ? next.days : null,
    nextBonusDiamonds: next ? next.diamonds : 0,
    nextDailyDiamonds: currentDays >= 1 ? STREAK_DAILY.diamonds : 0,
    dailyBonusDiamonds: STREAK_DAILY.diamonds,
    dailyCapDiamonds: STREAK_DAILY.capPerDay,
    weeklyDailyCapDiamonds: STREAK_DAILY.capPerWeek,
    nextDailyHint: nextDaily,
  };
}

async function recordLedger(supabase, { userId, actionKey, diamonds, day, runStart }) {
  const reference = `${actionKey}:${userId}:${actionKey === STREAK_DAILY.actionKey ? day : runStart}`;
  const { error } = await supabase.from('offerwall_ledger').insert({
    provider: 'smarterpoker',
    transaction_id: reference,
    reference_id: reference,
    user_id: userId,
    kind: 'streak_bonus',
    status: 'credited',
    diamonds,
    payout_usd: 0,
    raw_payload: { source: 'earn_diamonds_streak', action_key: actionKey, streak_start: runStart, day },
  });
  if (error && error.code !== '23505') throw new Error(`streak ledger not written: ${error.message}`);
}

async function awardOnce(supabase, { userId, actionKey, reference, diamonds, metadata }) {
  const { data: award, error: awardError } = await supabase.rpc('award_diamonds_v2', {
    p_user_id: userId,
    p_action_key: actionKey,
    p_reference_id: reference,
    p_target_id: null,
    p_metadata: metadata,
  });
  if (awardError) throw new Error(`${actionKey} not paid: ${awardError.message}`);
  if (award?.success) return { actionKey, diamonds: award.awarded ?? diamonds, paid: true };
  if (award?.reason === 'duplicate' || award?.reason === 'action_limit') return { actionKey, diamonds: 0, paid: false };
  throw new Error(`${actionKey} refused: ${award?.reason || 'no answer'}`);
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
    .select('status, created_at, kind, fraud_flags')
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
  if (!runStart || runStart <= edgeDay || data.length >= HISTORY_ROWS) return [];
  if (data.some((row) => fraudHeld(row) && chicagoDay(Date.parse(row.created_at)) >= runStart)) return [];

  const paid = [];
  const today = chicagoDay(now);

  if (streak.currentDays >= STREAK_DAILY.fromDay && streak.earnedTodayCount > 0) {
    const weekStart = chicagoDay(now - 6 * 86_400_000);
    const { data: weekRows, error: weekError } = await supabase
      .from('offerwall_ledger')
      .select('diamonds, created_at, kind, status')
      .eq('user_id', userId)
      .eq('kind', 'streak_bonus')
      .eq('status', 'credited')
      .gte('created_at', new Date(now - 8 * 86_400_000).toISOString())
      .limit(50);
    if (weekError) throw new Error(`streak bonus history unreadable: ${weekError.message}`);
    const dailyRows = (weekRows || []).filter((row) => Math.floor(Number(row.diamonds) || 0) === STREAK_DAILY.diamonds);
    const weekPaid = dailyRows
      .filter((row) => chicagoDay(Date.parse(row.created_at)) >= weekStart)
      .reduce((sum, row) => sum + STREAK_DAILY.diamonds, 0);
    const alreadyToday = dailyRows.some((row) => chicagoDay(Date.parse(row.created_at)) === today);
    if (!alreadyToday && weekPaid + STREAK_DAILY.diamonds <= STREAK_DAILY.capPerWeek) {
      const reference = `${STREAK_DAILY.actionKey}:${userId}:${today}`;
      const award = await awardOnce(supabase, {
        userId,
        actionKey: STREAK_DAILY.actionKey,
        reference,
        diamonds: STREAK_DAILY.diamonds,
        metadata: { source: 'earn_diamonds_streak', streak_days: streak.currentDays, streak_start: runStart, day: today },
      });
      if (award.paid) {
        await recordLedger(supabase, {
          userId, actionKey: STREAK_DAILY.actionKey, diamonds: award.diamonds, day: today, runStart,
        });
        paid.push({ actionKey: award.actionKey, diamonds: award.diamonds });
      }
    }
  }

  for (const bonus of STREAK_BONUSES) {
    if (streak.currentDays < bonus.days) continue;
    const reference = `${bonus.actionKey}:${userId}:${runStart}`;
    const award = await awardOnce(supabase, {
      userId,
      actionKey: bonus.actionKey,
      reference,
      diamonds: bonus.diamonds,
      metadata: { source: 'earn_diamonds_streak', streak_days: streak.currentDays, streak_start: runStart },
    });
    if (award.paid) {
      await recordLedger(supabase, {
        userId, actionKey: bonus.actionKey, diamonds: award.diamonds, day: today, runStart,
      });
      paid.push({ actionKey: award.actionKey, diamonds: award.diamonds });
    }
  }
  return paid;
}
