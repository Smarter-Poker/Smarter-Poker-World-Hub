/**
 * What a player adds to an open Help Ticket reaches the owner's Messenger.
 *
 * The database messages him when a ticket is written (trigger
 * zz_bug_report_reaches_owner, AFTER INSERT) and at no other time, so words or a
 * picture added to an open ticket were saved where nobody was told to look.
 */
import { createHash } from 'node:crypto';
import { pageRequestId, sendOwnerMessage } from '../ops/ownerMessenger.mjs';

/** The player's words come first: a long addition is cut at its end, never at the reference. */
export function additionMessage({ reference, subject, player, words, picture }) {
  return [
    'Help Ticket Update',
    `Reference: ${reference}`,
    `Subject: ${subject}`,
    `Reporter: ${player ? `@${player}` : 'Unknown User'}`,
    'Open Ticket Queue: https://smarter.poker/admin?tab=players',
    '',
    words || 'No New Words.',
    ...(picture ? ['A Picture Was Added.'] : []),
  ].join('\n');
}

/** Never throws, and never changes the player's answer: the addition is already saved. */
export async function tellOwnerOfAddition(supabase, { ticket, reference, userId, words = '', picture = '' }, { send = sendOwnerMessage } = {}) {
  try {
    const { data } = await supabase.from('profiles').select('username').eq('id', userId).maybeSingle();
    const subject = String(ticket.subject || '').trim();
    // The same addition sent twice is one message.
    const what = createHash('sha256').update(`${words}\n${picture}`).digest('hex');
    const sent = await send(supabase, {
      requestId: pageRequestId(`help-ticket-addition:${ticket.id}:${what}`),
      content: additionMessage({ reference, subject, player: data?.username, words, picture: Boolean(picture) }),
      metadata: { kind: 'help_ticket_update', source_table: 'live_help_tickets', source_id: ticket.id, reference },
      preview: `Help Ticket Update: ${subject}`,
      label: 'help-ticket-update',
    });
    if (!sent.ok) console.error('[offerwall/help] owner not told of an addition', reference, sent.error);
    return sent.ok;
  } catch (error) {
    console.error('[offerwall/help] owner not told of an addition', reference, error?.message || error);
    return false;
  }
}
