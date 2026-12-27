/**
 * The Promotions to payment funnel for the operator screen. The database counts
 * distinct players (fn_micro_task_funnel); this names each number and says which
 * ones nobody has recorded.
 */

export const FUNNEL_DAYS = Object.freeze([7, 30]);

const count = (value) => (Number.isFinite(Number(value)) && value !== null ? Number(value) : null);

function rowsOf(list) {
  return (Array.isArray(list) ? list : []).map((row) => ({
    provider: String(row?.provider || ''),
    ...(row?.offer_id !== undefined ? { offerId: String(row.offer_id), title: String(row.title || row.offer_id) } : {}),
    started: count(row?.started) ?? 0,
    paid: count(row?.paid) ?? 0,
    ...(row?.finished !== undefined ? { finished: count(row.finished) ?? 0, diamonds: count(row.diamonds) ?? 0 } : {}),
  }));
}

export function shapeFunnel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const trackedSince = raw.opened_task_tracked_since || null;
  const since = String(raw.since || '');
  const partly = trackedSince && trackedSince > since;
  return {
    days: count(raw.days),
    since,
    steps: [
      { id: 'opened_promotions', label: 'Opened Promotions', players: count(raw.opened_promotions), note: '' },
      {
        id: 'opened_task',
        label: 'Opened A Task',
        // Zero before the first recorded tap means "not recorded", not "nobody".
        players: trackedSince ? count(raw.opened_task) : null,
        note: !trackedSince ? 'Not Tracked Yet' : partly ? `Counted Since ${trackedSince}` : '',
      },
      { id: 'started', label: 'Started A Task', players: count(raw.started), note: '' },
      { id: 'finished', label: 'Finished A Task', players: count(raw.finished), note: 'Reported By The Partner, Or The Survey Was Handed In' },
      { id: 'paid', label: 'Were Paid', players: count(raw.paid), note: '' },
    ],
    screenedOut: count(raw.screened_out),
    held: count(raw.held),
    diamondsPaid: count(raw.diamonds_paid),
    partners: rowsOf(raw.partners),
    topTasks: rowsOf(raw.top_tasks),
    neverPaidCount: count(raw.never_paid_count),
    neverPaid: rowsOf(raw.never_paid),
  };
}

export const FUNNEL_NOTES = Object.freeze([
  'Every Number Is Distinct Players. Platform Test Accounts Are Left Out.',
  'Opened Promotions And Opened A Task Count The Club Arena Promotions Page Only. Visits To The World Hub Task List Are Not Tracked.',
  'A Player Can Start Before The Window And Be Paid Inside It, So Paid Can Be Higher Than Started For A Partner.',
  'A Task That Was Never Paid Has Never Paid Anybody, Not Only In This Window.',
]);

export async function readFunnel(supabase) {
  const answers = await Promise.all(FUNNEL_DAYS.map(async (days) => {
    try {
      const { data, error } = await supabase.rpc('fn_micro_task_funnel', { p_days: days });
      if (error) throw new Error(error.message);
      return shapeFunnel(data);
    } catch (error) {
      console.error('[admin/micro-task-funnel] not read', days, error?.message || error);
      return null;
    }
  }));
  return answers.every(Boolean) ? answers : null;
}

export function shapeOfferFunnel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const offers = (Array.isArray(raw.offers) ? raw.offers : []).map((row) => ({
    provider: String(row?.provider || ''),
    offerId: String(row?.offer_id || ''),
    title: String(row?.title || row?.offer_id || ''),
    viewed: count(row?.viewed) ?? 0,
    clicked: count(row?.clicked) ?? 0,
    started: count(row?.started) ?? 0,
    credited: count(row?.credited) ?? 0,
  }));
  return {
    days: count(raw.days),
    since: String(raw.since || ''),
    offers,
  };
}

export async function readOfferFunnel(supabase) {
  const answers = await Promise.all(FUNNEL_DAYS.map(async (days) => {
    try {
      const { data, error } = await supabase.rpc('fn_micro_task_offer_funnel', { p_days: days });
      if (error) throw new Error(error.message);
      return shapeOfferFunnel(data);
    } catch (error) {
      console.error('[admin/micro-task-funnel] offer funnel not read', days, error?.message || error);
      return null;
    }
  }));
  return answers.every(Boolean) ? answers : null;
}

// ---------------------------------------------------------------------------
// The old Micro Tasks page against the new one
// ---------------------------------------------------------------------------

/** The new Club Arena page went live December 25, 2026, 5:47 PM Chicago (23:47 UTC). */
export const PAGE_CHANGED_ON = '2026-12-25';

/** Read by hand from production on the day of the change, and never recounted. */
export const RECORDED_BASELINE = Object.freeze({ days: 30, openedPromotions: 329, started: 14, paid: 6, paidBySurvey: 5 });

/** Below these, a difference between the pages is luck, so none is stated. */
export const MIN_OPENED = 100;
export const MIN_AT_STEP = 10;

const STEP_LABELS = Object.freeze({ started: 'Started', finished: 'Finished', paid: 'Were Paid' });

function share(part, whole) {
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/**
 * Both periods hold the same number of whole days. `compare` is a sentence only
 * when the numbers can carry one, else 'Not Enough Data Yet'.
 */
export function shapeComparison(raw) {
  const days = count(raw?.days);
  if (days === null) return null;
  const before = raw.periods?.before || null;
  const after = raw.periods?.after || null;
  if (days < 1 || !before || !after) return { days: 0, baseline: RECORDED_BASELINE, groups: [] };

  // A count that began inside the old period covers fewer days than the new one.
  const known = (field, trackedSince) => {
    const whole = Boolean(trackedSince) && trackedSince <= before.first_day;
    const anyBefore = Boolean(trackedSince) && trackedSince <= before.last_day;
    return { before: anyBefore ? count(before[field]) : null, after: trackedSince ? count(after[field]) : null, whole, trackedSince };
  };
  const promotions = known('opened_promotions', raw.opened_promotions_tracked_since);
  const task = known('opened_task', raw.opened_task_tracked_since);
  const day = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }).format(new Date(`${iso}T00:00:00Z`));
  const openRow = (id, label, side) => ({
    id, label, before: side.before, after: side.after, compare: '',
    note: side.whole ? '' : side.trackedSince ? `Counted Since ${day(side.trackedSince)}` : 'Not Tracked Yet',
  });
  const canCompare = promotions.whole && promotions.before >= MIN_OPENED && promotions.after >= MIN_OPENED;
  const rows = (source) => Object.entries(STEP_LABELS).map(([id, label]) => {
    const was = count(before[source]?.[id]);
    const now = count(after[source]?.[id]);
    const enough = canCompare && Math.min(was ?? 0, now ?? 0) >= MIN_AT_STEP;
    return {
      id, label, before: was, after: now, note: '',
      compare: enough ? `${share(was, promotions.before)} Then ${share(now, promotions.after)} Of Players Who Opened` : 'Not Enough Data Yet',
    };
  });
  return {
    days,
    before: { from: before.first_day, to: before.last_day },
    after: { from: after.first_day, to: after.last_day },
    baseline: RECORDED_BASELINE,
    groups: [
      { id: 'page', label: 'The Page', rows: [openRow('opened_promotions', 'Opened Promotions', promotions), openRow('opened_task', 'Opened A Task', task)] },
      { id: 'partner', label: 'Partner Tasks', rows: rows('partner') },
      { id: 'survey', label: 'Our Own Survey', rows: rows('survey') },
    ],
  };
}

export const COMPARISON_NOTES = Object.freeze([
  'Both Sides Hold The Same Number Of Whole Chicago Days. December 25 Had Both Pages, And Today Is Not Over, So Neither Is Counted.',
  'Opened Counts The Club Arena Promotions Page. Started, Finished And Paid Count Every Task, Also Those Opened From The Diamond Store.',
  'Every Number Is Distinct Players. A Large Reward Counts As Finished While It Is Held, And As Paid Once It Is Credited.',
]);

/** null when it could not be read, which is not a zero. */
export async function readComparison(supabase) {
  try {
    const { data, error } = await supabase.rpc('fn_micro_task_page_comparison', { p_changed_on: PAGE_CHANGED_ON });
    if (error) throw new Error(error.message);
    return shapeComparison(data);
  } catch (error) {
    console.error('[admin/micro-task-funnel] comparison not read', error?.message || error);
    return null;
  }
}
