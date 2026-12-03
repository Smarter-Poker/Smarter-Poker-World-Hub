import { isDeepStrictEqual } from 'node:util';

const columns = 'id, lab_id, tier, accuracy_pct, best_streak, created_at';

export const validPracticeRunId = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function storePracticeRun(db, values, requestId) {
  const table = db.from('academy_lab_runs');
  const inserted = await table.insert(requestId ? { ...values, id: requestId } : values)
    .select(columns).maybeSingle();
  if (!inserted.error) {
    if (!inserted.data?.id) throw new Error('Missing saved practice run receipt');
    return inserted.data;
  }
  if (!requestId || inserted.error.code !== '23505') throw inserted.error;

  const prior = await table.select('*').eq('id', requestId).eq('user_id', values.user_id).maybeSingle();
  if (prior.error) throw prior.error;
  const matches = prior.data && Object.keys(values).every(key =>
    key === 'created_at' || isDeepStrictEqual(values[key], prior.data[key]));
  if (!matches) return null;
  return Object.fromEntries(columns.split(', ').map(key => [key, prior.data[key]]));
}
