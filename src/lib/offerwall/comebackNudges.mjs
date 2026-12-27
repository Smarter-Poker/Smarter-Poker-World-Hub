/**
 * Comeback nudges for started-but-unfinished Micro Tasks. In-app always, SMS
 * only when the player consented to texts. Caps: one in-app a Chicago day, one
 * SMS in seven days. Opt-out is earn_diamonds_consent.comeback_opt_out.
 * Reuses the existing reminder words ("You Are 1 Step From ...").
 */
import { pickReminder, reminderWords } from './taskReminders.mjs';
import { chicagoDay } from './streakBonus.mjs';
import { textPermissionAt } from '../promoCampaigns/sendRules.mjs';
import { sendSms } from '../dailyDigest/delivery.mjs';
import { ensureSmsStopFooter } from '../promoCampaigns/sendRules.mjs';

export const COMEBACK_IN_APP_PER_DAY = 1;
export const COMEBACK_SMS_PER_WEEK = 1;

export function comebackWords(offer, paidTokens) {
  return reminderWords(offer, paidTokens);
}

export async function readComebackOptOut(supabase, userId) {
  if (!userId || typeof supabase?.from !== 'function') return false;
  try {
    const { data, error } = await supabase
      .from('earn_diamonds_consent')
      .select('comeback_opt_out')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return false;
    return data?.comeback_opt_out === true;
  } catch {
    return false;
  }
}

export async function saveComebackOptOut(supabase, userId, optOut) {
  if (!userId) return { ok: false };
  const { error } = await supabase.from('earn_diamonds_consent').upsert({
    user_id: userId,
    comeback_opt_out: optOut === true,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  return error ? { ok: false, error: error.message } : { ok: true, optOut: optOut === true };
}

export function inAppNudgeFromHistory({ inProgress = [], offers = [], paid = new Map() } = {}) {
  const live = new Map((offers || []).map((offer) => [offer.id, offer]));
  for (const item of inProgress || []) {
    if (item.stage !== 'started' && item.stage !== 'waiting') continue;
    const offer = live.get(item.id);
    if (!offer) continue;
    const words = reminderWords(offer, paid.get(String(item.id).toLowerCase()) || new Set());
    if (words) return { offerKey: item.id, ...words };
  }
  return null;
}

async function alreadySent(supabase, userId, day, channel) {
  const { data } = await supabase
    .from('micro_task_comeback_nudges')
    .select('user_id')
    .eq('user_id', userId)
    .eq('day', day)
    .eq('channel', channel)
    .maybeSingle();
  return Boolean(data);
}

export async function recordComebackNudge(supabase, { userId, day, offerKey, channel }) {
  const { error } = await supabase.from('micro_task_comeback_nudges').insert({
    user_id: userId, day, offer_key: offerKey, channel,
  });
  if (error?.code === '23505') return false;
  if (error) throw new Error(error.message);
  return true;
}

export async function runComebackNudges(supabase, {
  notify, now = new Date(), dryRun = false, env = process.env,
} = {}) {
  const summary = { ok: true, sentInApp: 0, sentSms: 0, skipped: {}, failed: 0 };
  const skip = (reason) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; };
  const day = chicagoDay(now.getTime());
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);

  let starters;
  try {
    const { data, error } = await supabase.from('offerwall_user_activity')
      .select('user_id')
      // in-list: two fixed events
      .in('event', ['start', 'click'])
      .gte('created_at', new Date(now.getTime() - 14 * 86_400_000).toISOString())
      .limit(2000);
    if (error) throw error;
    starters = [...new Set((data || []).map((row) => row.user_id))];
  } catch (error) {
    return { ...summary, ok: false, error: error.message };
  }

  for (const userId of starters.slice(0, 200)) {
    try {
      if (await readComebackOptOut(supabase, userId)) { skip('opt_out'); continue; }
      const pick = pickReminder({
        ...(await loadPlayerSlice(supabase, userId)),
        sent: new Map(),
        userId,
        now: now.getTime(),
        env,
      });
      if (!pick) { skip('nothing_due'); continue; }

      if (!(await alreadySent(supabase, userId, day, 'in_app'))) {
        if (!dryRun) {
          const wrote = await recordComebackNudge(supabase, {
            userId, day, offerKey: pick.offerKey, channel: 'in_app',
          });
          if (wrote && notify) {
            await notify(supabase, {
              userId,
              type: 'micro_task_reminder',
              title: pick.title,
              body: pick.body,
              url: '/hub/smarter-rewards',
              tag: 'micro-task-comeback',
            });
          }
        }
        summary.sentInApp += 1;
      } else skip('in_app_today');

      const { data: smsWeek } = await supabase
        .from('micro_task_comeback_nudges')
        .select('day')
        .eq('user_id', userId)
        .eq('channel', 'sms')
        .gte('day', weekAgo)
        .limit(COMEBACK_SMS_PER_WEEK);
      if ((smsWeek || []).length >= COMEBACK_SMS_PER_WEEK) { skip('sms_week'); continue; }

      const consented = await textPermissionAt(supabase, userId);
      if (!consented) { skip('sms_no_consent'); continue; }
      const { data: profile } = await supabase.from('profiles')
        .select('phone, phone_verified')
        .eq('id', userId)
        .maybeSingle();
      if (profile?.phone_verified !== true || !profile?.phone) { skip('sms_no_phone'); continue; }
      if (dryRun) { summary.sentSms += 1; continue; }
      const wrote = await recordComebackNudge(supabase, {
        userId, day, offerKey: pick.offerKey, channel: 'sms',
      });
      if (!wrote) { skip('sms_today'); continue; }
      const sms = await sendSms(ensureSmsStopFooter(`${pick.title}. ${pick.body}`), {
        to: profile.phone, sb: supabase,
      });
      if (!sms?.ok) throw new Error(sms?.error || 'sms_failed');
      summary.sentSms += 1;
    } catch (error) {
      summary.failed += 1;
      console.error('[comeback-nudges]', error?.message || error);
    }
  }
  return { ...summary, ok: summary.failed === 0 };
}

async function loadPlayerSlice(supabase, userId) {
  const [ledger, activity] = await Promise.all([
    supabase.from('offerwall_ledger')
      .select('provider, transaction_id, kind, status, diamonds, payout_usd, created_at, raw_payload, release_at')
      .eq('user_id', userId).limit(200),
    supabase.from('offerwall_user_activity')
      .select('provider, offer_id, event, transaction_id, diamonds, title, category, repeatable, created_at')
      .eq('user_id', userId).limit(200),
  ]);
  const keys = [...new Set((activity.data || []).map((row) => {
    const provider = String(row.provider).toLowerCase();
    const id = String(row.offer_id);
    return id.startsWith(`${provider}:`) ? id : `${provider}:${id}`;
  }))].slice(0, 100);
  const catalog = keys.length
    ? await supabase.from('micro_task_offers')
      .select('id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, estimated_minutes, claimed_minutes, requirements, milestones, tracking_url, hero_image, rating, conversion, status, hidden_reason, measured_success_rate, first_seen_at, updated_at')
      // in-list: bounded by the 100-key slice above
      .in('id', keys).limit(100)
    : { data: [] };
  return {
    ledgerRows: ledger.data || [],
    activityRows: activity.data || [],
    catalogRows: catalog.data || [],
  };
}
