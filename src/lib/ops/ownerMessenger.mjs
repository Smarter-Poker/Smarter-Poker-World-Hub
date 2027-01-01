/**
 * Critical pages reach the owner in Smarter.Poker Messenger.
 *
 * Dan, 2026-12-24: "it shouldn't text me, it should get messaged to my
 * messenger on smarter.poker (kingfish)". The text route it replaces had been
 * refused by the carrier on every page since 2026-11-06 (30005) while each page
 * was still recorded as texted, because a text is "sent" once Twilio accepts it.
 *
 * A message is different: fn_send_message_once commits the message, the
 * notification and the push row in one transaction, or raises. `ok` here means
 * the message is in the owner's inbox.
 *
 * The request id is derived from the page id, so a page whose bookkeeping
 * failed after the send is replayed by the database, never sent twice.
 */
import { createHash } from 'node:crypto';

// SmarterPoker, the account the Money Integrity summary already comes from.
export const ALERT_SENDER_ID = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
// KingFish, Dan's own account.
export const ALERT_OWNER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

const MESSAGE_LIMIT = 1900; // fn_send_message_once refuses more than 2000
const PREVIEW_LIMIT = 140;
const clip = (text, limit) => {
  const chars = Array.from(text);
  return chars.length <= limit ? text : `${chars.slice(0, limit - 3).join('')}...`;
};

export function pageRequestId(pageId) {
  const h = createHash('md5').update(`critical-page-message:${pageId}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Built only from the stored page, so a retry carries the same words. */
export function pageMessage(page) {
  const title = String(page?.title || '').trim() || 'A critical condition was detected';
  const at = new Date(page?.detected_at);
  const when = Number.isNaN(at.getTime()) ? '' : at.toLocaleString('en-US', {
    timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  const tail = `${when ? `\nDetected ${when} Central.` : ''}\nThe details are in the email about this alert.`;
  return `CRITICAL ALERT\n${clip(title, MESSAGE_LIMIT - tail.length - 15)}${tail}`;
}

async function pushNow(sb, senderId, requestId, outboxIds) {
  const { deliverCommittedMessagePushes } = await import('../push/message-delivery.js');
  return deliverCommittedMessagePushes(sb, senderId, requestId, outboxIds);
}

/**
 * One message in the owner's inbox, with its notification and push, or a named
 * failure. Never throws. The same request id is never sent twice.
 */
export async function sendOwnerMessage(sb, { requestId, content, metadata, preview, label = 'owner-message' }, { deliverPush = pushNow } = {}) {
  try {
    const { data: room, error: roomError } = await sb.rpc('fn_get_or_create_conversation', {
      p_user_id: ALERT_SENDER_ID, p_other_user_id: ALERT_OWNER_ID,
    });
    if (roomError || room?.success !== true || !room.conversation_id) {
      return { ok: false, error: `messenger conversation: ${roomError?.message || room?.error || 'none returned'}`.slice(0, 300) };
    }
    const { data: sent, error } = await sb.rpc('fn_send_message_once', {
      p_conversation_id: room.conversation_id,
      p_sender_id: ALERT_SENDER_ID,
      p_request_id: requestId,
      p_content: clip(content, MESSAGE_LIMIT),
      p_message_type: 'text',
      p_metadata: metadata,
      p_notification_preview: clip(preview, PREVIEW_LIMIT),
    });
    if (error || sent?.success !== true || !sent.message_id) {
      return { ok: false, error: `messenger send: ${error?.message || sent?.error || 'no message id'}`.slice(0, 300) };
    }
    // The push row is already committed; the dispatcher sends it if this does not.
    const outboxIds = Array.isArray(sent.push_outbox_ids) ? sent.push_outbox_ids : [];
    if (sent.notifications_committed && outboxIds.length) {
      try { await deliverPush(sb, ALERT_SENDER_ID, requestId, outboxIds); } catch (err) {
        console.warn(`[${label}] push left to the dispatcher:`, err?.message || err);
      }
    }
    return { ok: true, id: sent.message_id };
  } catch (err) {
    return { ok: false, error: `messenger threw: ${String(err?.message || err)}`.slice(0, 300) };
  }
}

/** Never throws: a page that cannot be messaged is reported like a failed email. */
export function messageOwner(sb, page, options = {}) {
  return sendOwnerMessage(sb, {
    requestId: pageRequestId(page.id),
    content: pageMessage(page),
    metadata: { kind: 'critical_page', page_id: page.id, rule: page.rule || null },
    preview: `Critical alert: ${String(page.title || '').trim()}`,
    label: 'critical-pager',
  }, options);
}
