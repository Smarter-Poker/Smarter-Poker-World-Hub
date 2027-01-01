import { contactOperation } from './organizerContactServer.mjs';

// The daily Poker Near Me refresh owns this batch. It only records public
// business contacts for staff review. It never sends or queues a message.
//
// Each listing has one fixed weekday slot derived from its permanent ID. A new
// listing is reached within a week, and a website that refuses collection
// waits for its next slot instead of holding up everyone behind it.
const SLOTS = 7;
const WIDTH = 6;
const PAGE = 500;
const DAY = 86400000;
const FRESH_MS = 30 * DAY;
// A listing without a published email is read again at its next weekly slot.
const FRESH_WITHOUT_EMAIL_MS = 6 * DAY;
// Where invitations go out first. An invitation needs an address, so these are
// asked every night until they have one, ahead of the weekly turn of the rest.
const LAUNCH_STATES = ['IL', 'IN', 'WI', 'IA', 'MO', 'MI', 'KY'];
// Stop opening new batches early enough for the route's 300 second ceiling.
const BUDGET_MS = 120000;

const host = website => {
  const url = String(website || '').trim().replace(/^http:/i, 'https:');
  return URL.canParse(url) ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : null;
};

async function directory(db) {
  const rows = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await db.from('poker_venues').select('id,website,state')
      .eq('is_active', true).in('venue_type', ['casino', 'poker_room', 'poker_club', 'charity']).is('canonical_venue_id', null)
      .is('retired_at', null).is('home_group_id', null).not('website', 'is', null)
      .order('id').range(start, start + PAGE - 1);
    if (error || !Array.isArray(data)) throw Error('Contact Schedule Unavailable');
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export async function refreshDueContacts(db, { operate = contactOperation, clock = Date.now } = {}) {
  const started = clock();
  const rows = (await directory(db)).map(row => ({ id: String(row.id), host: host(row.website),
    launch: LAUNCH_STATES.includes(String(row.state || '').trim().toUpperCase()) }))
    .filter(row => row.host);
  // A domain shared by several rooms cannot attribute a contact to one of them.
  const sharing = new Map();
  for (const row of rows) sharing.set(row.host, (sharing.get(row.host) || 0) + 1);
  const slot = Math.floor(started / DAY) % SLOTS;
  const due = rows.filter(row => sharing.get(row.host) === 1 && (row.launch || Number(row.id) % SLOTS === slot))
    .sort((a, b) => b.launch - a.launch);

  const call = async (method, id) => {
    const { body, reason } = await operate(db, 'pnm-integrity-refresh', method,
      { kind: 'venue', id, action: method === 'POST' ? 'refresh' : undefined });
    if (!body?.success) throw Object.assign(Error('Website Check Unavailable'), { reason: reason || 'Other' });
    return body;
  };
  async function visit({ id }) {
    // Suppressed, sandbox and opted-out listings are refused by the database.
    const saved = await call('GET', id);
    if (saved.blocked) return 'skipped';
    const fresh = saved.contacts?.some(contact => contact.type === 'email') ? FRESH_MS : FRESH_WITHOUT_EMAIL_MS;
    if (started - Date.parse(saved.checkedAt) < fresh) return 'current';
    return (await call('POST', id)).blocked ? 'skipped' : 'checked';
  }

  const counts = { checked: 0, current: 0, skipped: 0, unavailable: 0, deferred: 0 };
  // Until 2026-12-31 a failed visit was one number with no cause, so 29 of 31
  // visits could fail in one night and look like an ordinary run.
  const reasons = {};
  for (let index = 0; index < due.length; index += WIDTH) {
    if (clock() - started >= BUDGET_MS) {
      counts.deferred = due.length - index;
      break;
    }
    const results = await Promise.allSettled(due.slice(index, index + WIDTH).map(visit));
    for (const result of results) {
      counts[result.status === 'fulfilled' ? result.value : 'unavailable']++;
      if (result.status === 'rejected') { const why = result.reason?.reason || 'Other'; reasons[why] = (reasons[why] || 0) + 1; }
    }
  }
  return { ...counts, reasons };
}
