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
