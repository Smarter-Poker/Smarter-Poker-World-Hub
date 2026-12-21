/*
 * FIGURES IN A FINANCIAL DIGEST GET THEIR SEPARATORS (2026-10-17).
 *
 * The Weekly Revenue Digest is written by the database as one line of bare
 * numerics ("Cash Rake 1536191.30 | Minted 80201150.93 ..."). A digit run of
 * five or more, with or without its cents, is printed with thousands
 * separators and its own number of decimal places, so nothing is rounded and
 * nothing changes but the grouping. Only digest notifications get number formatting.
 */
import { formatNotificationDisplayText } from './notifications/operationalCopy.mjs';

const BARE_FIGURE = /(^|[\s(|:])(-?)(\d{5,})(\.\d+)?(?=$|[\s)|,;])/gu;

export function notificationMessageText(notification) {
  const message = notification?.message;
  if (message == null) return '';
  const text = formatNotificationDisplayText(String(message), notification?.type, notification?.data);
  // The feed already prints the current player name in bold. A receipt
  // also has the alias at join time, which can now be a different name.
  if ((notification.type === 'club_invite_joined' || notification.type === 'member_joined') &&
      notification.actor_name && notification.data?.club_id) {
    const name = String(notification.actor_name);
    // Legacy membership rows sometimes have only actor_id and the title
    // can be the alias itself. Match the complete literal prefix first.
    if (text.slice(0, name.length + 1).toLowerCase() === name.toLowerCase() + ' ' &&
        /^(Joined (?!On )|Requested To Join )/i.test(text.slice(name.length + 1))) {
      return text.slice(name.length + 1);
    }
    // An unresolved profile may leave “New Member Joined” as the bold
    // heading. Keep the historical name unless we have an actual player.
    if (name !== notification.title && (notification.data.referee_id ||
        (notification.actor_id && notification.actor_username === name))) {
      return text.replace(/^.+? (?=Joined (?!On )|Requested To Join )/i, '');
    }
  }
  if (notification?.type !== 'financial_digest') return text;
  return text.replace(BARE_FIGURE, (_m, lead, sign, whole, cents = '') => {
    const grouped = Number(whole).toLocaleString('en-US');
    return `${lead}${sign}${grouped}${cents}`;
  });
}
