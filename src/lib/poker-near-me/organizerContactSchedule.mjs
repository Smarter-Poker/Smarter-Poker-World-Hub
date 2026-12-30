import { contactOperation } from './organizerContactServer.mjs';

// The daily Poker Near Me refresh owns this batch. It only records public
// business contacts for staff review. It never sends or queues a message.
const LIMIT = 48;
const WIDTH = 6;
// Stop opening new batches early enough for the route's 300 second ceiling.
const BUDGET_MS = 120000;

export async function refreshDueContacts(db, { check = contactOperation, clock = Date.now } = {}) {
  const started = clock();
  const { data, error } = await db.rpc('organizer_contacts_due', { p_limit: LIMIT });
  if (error || !Array.isArray(data)) throw Error('Contact Schedule Unavailable');
  const counts = { checked: 0, unavailable: 0, skipped: 0, deferred: 0 };
  for (let index = 0; index < data.length; index += WIDTH) {
    if (clock() - started >= BUDGET_MS) {
      counts.deferred = data.length - index;
      break;
    }
    const results = await Promise.allSettled(data.slice(index, index + WIDTH).map(id =>
      check(db, 'pnm-integrity-refresh', 'POST', { kind: 'venue', id, action: 'refresh' })));
    for (const result of results) {
      const body = result.status === 'fulfilled' ? result.value?.body : null;
      if (!body?.success) counts.unavailable++;
      else if (body.blocked) counts.skipped++;
      else counts.checked++;
    }
  }
  return counts;
}
