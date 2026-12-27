/**
 * Says when texts stop working, by asking the provider instead of waiting for
 * a text to fail.
 *
 * On 2026-12-18 an outage drill found the Twilio account closed. The last text
 * to anyone was delivered on December 6. Nothing had said so for twelve days,
 * because only a refused text could show it, and the pages that would have sent
 * one are rare. The same account carries players' texts (floor calls, backups).
 *
 * One alert while it lasts, and one page a week. The owner is paged by email and
 * Messenger (2026-12-24), so a closed text account no longer costs a page.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const TEXT_CHANNEL_RULE = 'texts_down';
export const TEXT_CHANNEL_SOURCE = 'worldhub.text-channel';
export const TEXT_CHANNEL_ALERT = 'TextsNotWorking';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const trim = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * What the provider says about the account. Throws when it cannot tell (network,
 * 5xx, rate limit): unknown is never reported as working or as closed.
 */
export async function readTextAccount({ fetchImpl = fetch, env = process.env } = {}) {
  const sid = trim(env.TWILIO_ACCOUNT_SID);
  const token = trim(env.TWILIO_AUTH_TOKEN);
  if (!sid || !token || !trim(env.TWILIO_PHONE_NUMBER)) return { working: false, reason: 'Twilio is not configured' };
  const response = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` }, signal: AbortSignal.timeout(8000),
  });
  if ([401, 403, 404].includes(response.status)) {
    return { working: false, reason: `Twilio refuses the account (HTTP ${response.status})` };
  }
  const account = response.ok ? await response.json() : null;
  if (!account?.status) throw new Error(`text account read: http ${response.status}`);
  return account.status === 'active' ? { working: true } : { working: false, reason: `The Twilio account is ${account.status}` };
}

export async function watchTextChannel(sb, {
  nowMs = Date.now(), readAccount = readTextAccount, record = recordOperationalAlerts, findOpen = openFiringAlertIds,
} = {}) {
  const account = await readAccount();
  const base = { source: TEXT_CHANNEL_SOURCE, alertname: TEXT_CHANNEL_ALERT };
  const open = await findOpen({ ...base, field: 'scope', value: 'texts' });
  const at = new Date(nowMs).toISOString();
  if (account.working) {
    if (open.length) {
      await record([{ ...base, event_key: `${TEXT_CHANNEL_ALERT}:resolved:${open.join(',')}`, status: 'resolved', severity: 'info',
        payload: { scope: 'texts', resolves_event_ids: open, resolved_at: at, summary: 'Texts are working again' } }]);
    }
    return { working: true, resolved: open.length };
  }
  const title = 'Texts to players are not working. Reactivate the Twilio account';
  const { error } = await sb.from('sp_critical_pages').upsert({
    dedupe_key: `${TEXT_CHANNEL_RULE}:${Math.floor(nowMs / WEEK)}`, rule: TEXT_CHANNEL_RULE, title,
    detail: { reason: account.reason, sent_by: 'email and Messenger, once a week until it is fixed' },
  }, { onConflict: 'dedupe_key', ignoreDuplicates: true });
  if (error) throw new Error(`page write: ${error.message}`);
  if (!open.length) {
    await record([{ ...base, event_key: `${TEXT_CHANNEL_ALERT}:${at}`, status: 'firing', severity: 'critical',
      payload: { scope: 'texts', reason: account.reason, detected_at: at, summary: `${title}. ${account.reason}` } }]);
  }
  return { working: false, reason: account.reason };
}
