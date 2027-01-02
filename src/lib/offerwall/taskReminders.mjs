/**
 * Micro Task reminders (owner order, 2026-12-25). A player who started a partner
 * task 1 to 14 days ago and left a step unpaid is told, once a day at most, what
 * the next step is and what it pays.
 *
 * The schedule is the product: Open Claw calls /api/cron/live-reminders with
 * mode=micro-tasks at two times, and a run acts only from 5 PM to 7:59 PM Central.
 * A row in micro_task_reminders is written before the phone is told. Its keys
 * allow one reminder a player a day and two a task, so two runs send one.
 *
 * Never sent: to a player who switched it off, muted pushes, is in quiet hours or
 * has no device; for a task that is paid, held, being checked by the partner,
 * reported missing or no longer listed. A read that fails sends nothing.
 */
import { gateDecision, loadGateContext } from '../push/push-gate.js';
import { buildUserOfferHistory, extractPaidMilestonesByOffer, normalizeCatalogOfferRows } from './feed/aggregate.mjs';
import { stageOf } from './guidance.mjs';
import { STAGE_STATUSES } from './playerRows.mjs';
import { microTaskLink, namesPartnerPrize, taskWords } from './sendToPhone.mjs';
import { whatToDo } from './whatToDo.mjs';
import { deadlineAtMs, deadlineReminderDue, timeLeftWords } from './offerDeadline.mjs';

export const REMINDER_TYPE = 'micro_task_reminder';
export const REMINDER_MIN_AGE_DAYS = 1;
export const REMINDER_MAX_AGE_DAYS = 14;
export const REMINDERS_PER_TASK = 2;
/** First and last Central hour a run may send in. */
export const REMINDER_HOURS = Object.freeze([17, 19]);

const DAY_MS = 86_400_000;
const PAGE = 1000;
const MAX_PAGES = 10;
const ID_CHUNK = 100;
const PENDING_NOTE = stageOf({ status: 'pending' }).stageNote;
const PAYS_RE = /^(.+) For ([\d,]+ Diamonds?)$/;

const chicago = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});

export function chicagoDayAndHour(now) {
  const part = Object.fromEntries(chicago.formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, hour: Number(part.hour) };
}

/** Said when the partner's own step promises a prize (sendToPhone.mjs). */
const SEE_NEXT_STEP = 'Open Your Micro Task To See The Next Step.';

const diamondWords = (amount) => `${amount.toLocaleString('en-US')} Diamond${amount === 1 ? '' : 's'}`;

/** The words for one started task, or null when nothing true can be said. */
export function reminderWords(offer, paidTokens = new Set()) {
  const name = taskWords(offer.title);
  const milestones = (offer.milestones || []).map((step) => ({
    ...step,
    paid: [step.id, step.title].some((token) => paidTokens.has(String(token ?? '').trim().toLowerCase())),
  }));
  const steps = whatToDo({ ...offer, milestones });
  // The same next step, with the same reward, that the card shows.
  const next = milestones.length ? steps.map((step) => PAYS_RE.exec(step)).find(Boolean) : null;
  if (next) {
    const inTask = next[1].toLowerCase().includes(name.toLowerCase()) ? next[1] : `${next[1]} In ${name}`;
    return { title: `You Are 1 Step From ${next[2]}`, body: namesPartnerPrize(inTask) ? SEE_NEXT_STEP : `${inTask}.` };
  }
  const reward = Math.floor(Number(offer.payoutDiamonds) || 0);
  if (milestones.length || reward < 1 || !steps.length) return null;
  return { title: `Finish Your Task For ${diamondWords(reward)}`, body: namesPartnerPrize(steps.at(-1)) ? SEE_NEXT_STEP : `${name}: ${steps.at(-1)}.` };
}

/** The task to remind this player of, or null. `sent` maps a task to how often it was used. */
export function pickReminder({ ledgerRows, activityRows, catalogRows, sent = new Map(), userId, now, env }) {
  const { inProgress } = buildUserOfferHistory({ ledgerRows, activityRows, catalogRows, now });
  const live = new Map(normalizeCatalogOfferRows(catalogRows, { userId, env }).map((offer) => [offer.id, offer]));
  const paid = extractPaidMilestonesByOffer(ledgerRows);
  const due = inProgress.filter((item) => {
    const age = (now - Date.parse(item.startedAt)) / DAY_MS;
    return age >= REMINDER_MIN_AGE_DAYS && age <= REMINDER_MAX_AGE_DAYS
      && (item.stage === 'started' || item.stage === 'waiting') && !item.claimSubmitted && item.stageNote !== PENDING_NOTE
      && live.has(item.id) && (sent.get(item.id) || 0) < REMINDERS_PER_TASK;
  });
  // A published deadline inside 36 hours comes first, then a task they have not
  // heard about, then the newest.
  due.sort((a, b) => {
    const aDue = deadlineReminderDue(deadlineAtMs(live.get(a.id), a.startedAt), now) ? 0 : 1;
    const bDue = deadlineReminderDue(deadlineAtMs(live.get(b.id), b.startedAt), now) ? 0 : 1;
    return aDue - bDue || (sent.get(a.id) || 0) - (sent.get(b.id) || 0);
  });
  for (const item of due) {
    const offer = live.get(item.id);
    const deadlineAt = deadlineAtMs(offer, item.startedAt);
    if (deadlineReminderDue(deadlineAt, now)) {
      const left = timeLeftWords(deadlineAt, now);
      const name = taskWords(offer.title);
      return {
        offerKey: item.id,
        nth: (sent.get(item.id) || 0) + 1,
        title: `${name}: ${left}`,
        body: `Finish The Remaining Steps Before The Deadline. Never Pay To Earn Diamonds.`,
      };
    }
    const words = reminderWords(offer, paid.get(item.id.toLowerCase()));
    if (words) return { offerKey: item.id, nth: (sent.get(item.id) || 0) + 1, ...words };
  }
  return null;
}

async function rows(query, what) {
  const { data, error } = await query;
  if (error || !Array.isArray(data)) throw new Error(`${what} could not be read: ${error?.message || 'no answer'}`);
  return data;
}

async function everyPage(build, what) {
  const all = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const batch = await rows(build().range(page * PAGE, (page + 1) * PAGE - 1), what);
    all.push(...batch);
    if (batch.length < PAGE) break;
  }
  return all;
}

/** Unlike the feed's readers, a failed read here is never an empty history. */
async function readPlayer(supabase, userId) {
  const [ledgerRows, activityRows] = await Promise.all([
    rows(supabase.from('offerwall_ledger')
      .select('provider, transaction_id, kind, status, diamonds, payout_usd, created_at, raw_payload, release_at')
      .eq('user_id', userId)
      // in-list: bounded by the fixed STAGE_STATUSES
      .in('status', STAGE_STATUSES)
      .order('created_at', { ascending: false }).limit(PAGE), 'payments'),
    rows(supabase.from('offerwall_user_activity')
      .select('provider, offer_id, event, transaction_id, diamonds, title, category, repeatable, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(PAGE), 'activity'),
  ]);
  const keys = [...new Set(activityRows.filter((row) => row.event === 'start' || row.event === 'click').map((row) => {
    const provider = String(row.provider).toLowerCase();
    const id = String(row.offer_id);
    return id.startsWith(`${provider}:`) ? id : `${provider}:${id}`;
  }))].slice(0, ID_CHUNK);
  const catalogRows = keys.length ? await rows(supabase.from('micro_task_offers')
    .select('id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, estimated_minutes, claimed_minutes, requirements, milestones, tracking_url, hero_image, rating, conversion, status, hidden_reason, measured_success_rate, first_seen_at, updated_at')
    // in-list: bounded by ID_CHUNK (100)
    .in('id', keys)
    .limit(ID_CHUNK), 'tasks') : [];
  return { ledgerRows, activityRows, catalogRows };
}

/**
 * @param {{ notify: Function, now?: Date, dryRun?: boolean, deadline?: number, env?: object }} options
 *   dryRun counts who would be told, at any hour, and writes and sends nothing
 */
export async function runTaskReminders(supabase, { notify, now = new Date(), dryRun = false, deadline = Infinity, env = process.env } = {}) {
  const { day, hour } = chicagoDayAndHour(now);
  const summary = { ok: true, day, dryRun, players: 0, sent: 0, due: 0, failed: 0, skipped: {}, outOfTime: false };
  if (!dryRun && (hour < REMINDER_HOURS[0] || hour > REMINDER_HOURS[1])) return { ...summary, outsideHours: true };
  const skip = (reason) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; };
  const fail = (error) => {
    summary.failed += 1;
    console.error('[micro-task-reminders]', error?.message || error);
  };

  const started = await everyPage(() => supabase.from('offerwall_user_activity')
    .select('user_id')
    // in-list: two fixed events
    .in('event', ['start', 'click'])
    .gte('created_at', new Date(now.getTime() - REMINDER_MAX_AGE_DAYS * DAY_MS).toISOString())
    .lte('created_at', new Date(now.getTime() - REMINDER_MIN_AGE_DAYS * DAY_MS).toISOString())
    .order('id', { ascending: true }), 'started tasks');
  const players = [...new Set(started.map((row) => row.user_id))];
  summary.players = players.length;

  for (let i = 0; i < players.length && !summary.outOfTime; i += ID_CHUNK) {
    const chunk = players.slice(i, i + ID_CHUNK);
    let gates;
    let told;
    let devices;
    try {
      [gates, told, devices] = await Promise.all([
        loadGateContext(supabase, chunk, { strict: true }),
        everyPage(() => supabase.from('micro_task_reminders').select('user_id, day, offer_key')
          // in-list: bounded by ID_CHUNK (100)
          .in('user_id', chunk)
          .order('user_id', { ascending: true }).order('day', { ascending: true }), 'past reminders'),
        everyPage(() => supabase.from('push_subscriptions').select('id, user_id')
          // in-list: bounded by ID_CHUNK (100)
          .in('user_id', chunk)
          .eq('is_active', true).order('id', { ascending: true }), 'devices'),
      ]);
    } catch (error) {
      fail(error);
      continue;
    }
    const reachable = new Set(devices.map((row) => row.user_id));
    for (const userId of chunk) {
      if (Date.now() >= deadline) { summary.outOfTime = true; break; }
      if (!reachable.has(userId)) { skip('no_device'); continue; }
      const mine = told.filter((row) => row.user_id === userId);
      if (mine.some((row) => String(row.day).slice(0, 10) === day)) { skip('told_today'); continue; }
      const gate = gateDecision(gates.get(userId), REMINDER_TYPE, { now });
      if (!gate.allowed) { skip(gate.reason); continue; }
      try {
        const sent = new Map();
        for (const row of mine) sent.set(row.offer_key, (sent.get(row.offer_key) || 0) + 1);
        const pick = pickReminder({ ...await readPlayer(supabase, userId), sent, userId, now: now.getTime(), env });
        if (!pick) { skip('nothing_due'); continue; }
        summary.due += 1;
        if (dryRun) continue;
        const { error } = await supabase.from('micro_task_reminders')
          .insert({ user_id: userId, day, offer_key: pick.offerKey, nth: pick.nth });
        if (error?.code === '23505') { skip('told_today'); continue; }
        if (error) throw new Error(`reminder not recorded: ${error.message}`);
        const result = await notify(supabase, {
          userId,
          type: REMINDER_TYPE,
          title: pick.title,
          body: pick.body,
          url: microTaskLink(pick.offerKey),
          tag: 'micro-task-reminder',
          data: { source: 'micro_tasks', kind: 'reminder', offer_key: pick.offerKey },
        });
        if (!result?.ok) throw new Error('a recorded reminder was not delivered');
        summary.sent += 1;
      } catch (error) {
        fail(error);
      }
    }
  }
  return { ...summary, ok: summary.failed === 0 };
}
