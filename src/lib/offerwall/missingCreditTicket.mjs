/**
 * A missing-credit claim opens one Help Ticket the owner already receives.
 *
 * The ticket carries the click id, partner transaction ids, offer, provider
 * and timestamps the server recorded. The player sees the ticket reference
 * and its status. Opening a ticket never credits Diamonds.
 */

import { randomUUID } from 'node:crypto';
import { parseClickReceipt } from './feedIntelligence.mjs';
import { rawOfferId } from './listedTerms.mjs';
import {
  MISSING_CREDIT_SUBJECT,
  missingCreditReference,
  routeMissingCreditTicket,
  ticketStatusWords,
} from './providerSupport.mjs';
import { cleanMicroTaskTitle } from './ratings.mjs';

const REFERENCE_RE = /\[([^[\]]+)\]$/;
const chicagoTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function when(raw) {
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? `${chicagoTime.format(new Date(at))} Central` : 'Not Recorded';
}

function ticketKey(provider, offerId) {
  return `${provider}:${offerId}`;
}

async function openTicketFor(supabase, userId, key) {
  const { data, error } = await supabase
    .from('live_help_tickets')
    .select('id, subject, status, description, created_at, updated_at')
    .eq('user_id', userId)
    .in('status', ['open', 'in_progress'])
    .like('subject', `${MISSING_CREDIT_SUBJECT}%`)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data || []).find((row) => REFERENCE_RE.exec(String(row.subject || ''))?.[1] === key) || null;
}

export function ticketAnswer(ticket, extra = {}) {
  if (!ticket?.id) return null;
  return {
    ticket: missingCreditReference(ticket.id),
    ticketId: ticket.id,
    ticketStatus: String(ticket.status || 'open'),
    ticketStatusWords: ticketStatusWords(ticket.status),
    ...extra,
  };
}

export async function readMissingCreditTickets(supabase, userId) {
  if (!userId || typeof supabase?.from !== 'function') return [];
  try {
    const { data, error } = await supabase
      .from('live_help_tickets')
      .select('id, subject, status, created_at, updated_at')
      .eq('user_id', userId)
      .like('subject', `${MISSING_CREDIT_SUBJECT}%`)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}

export function ticketForOffer(tickets, provider, offerId) {
  const key = ticketKey(String(provider || '').trim().toLowerCase(), String(offerId || '').trim());
  return (Array.isArray(tickets) ? tickets : []).find(
    (row) => REFERENCE_RE.exec(String(row.subject || ''))?.[1] === key,
  ) || null;
}

/**
 * Write or reuse the ticket for one claim. Lookup is read-only.
 */
export async function openMissingCreditTicket(supabase, {
  userId,
  provider: rawProvider,
  offerId: rawId,
  title = '',
  activity = [],
  claimedAt = new Date().toISOString(),
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  const key = ticketKey(provider, offerId);
  const failed = { ok: false, error: 'Your Missing Credit Ticket Could Not Be Opened Right Now. Please Try Again.' };

  try {
    const existing = await openTicketFor(supabase, userId, key);
    if (existing) {
      return { ok: true, duplicate: true, ...ticketAnswer(existing) };
    }

    const rows = Array.isArray(activity) ? activity : [];
    const startRow = rows.find((row) => row?.event === 'start' || row?.event === 'click') || null;
    const receiptRow = [...rows].reverse().find((row) => parseClickReceipt(row));
    const receipt = receiptRow ? parseClickReceipt({ ...receiptRow, provider, offer_id: offerId }) : null;
    const partnerTx = [...rows].reverse().find((row) => {
      const event = String(row?.event || '');
      const tx = String(row?.transaction_id || '');
      return tx && event !== 'start' && event !== 'click' && event !== 'missing_claim' && !tx.startsWith('clk_');
    });
    const clickId = receipt?.click_id || '';
    const transactionId = String(partnerTx?.transaction_id || receiptRow?.transaction_id || startRow?.transaction_id || '');
    const routed = await routeMissingCreditTicket({
      provider,
      userId,
      offerId,
      transactionId: partnerTx?.transaction_id || '',
      env,
      fetchImpl,
    });

    const id = randomUUID();
    const taskTitle = cleanMicroTaskTitle(title || startRow?.title || 'Micro Task').slice(0, 120);
    const lookupLine = routed.lookup
      ? `Partner Lookup: ${routed.lookup.reason}`
      : 'Partner Lookup: This Partner Has No Read-Only Conversion Lookup';
    const { data, error } = await supabase
      .from('live_help_tickets')
      .insert({
        id,
        user_id: userId,
        subject: `${MISSING_CREDIT_SUBJECT} ${taskTitle} [${key}]`,
        description: [
          'The Player Finished This Task And Reported That The Diamonds Did Not Arrive.',
          'This Ticket Does Not Credit Diamonds. A Credit Still Needs A Verified Partner Postback.',
          '',
          `Task: ${taskTitle}`,
          `Partner: ${provider}`,
          `Task Reference: ${key}`,
          `Click ID: ${clickId || 'Not Recorded'}`,
          `Transaction ID: ${transactionId || 'Not Recorded'}`,
          `Started: ${startRow ? when(startRow.created_at) : 'Not Recorded'}`,
          `Claimed: ${when(claimedAt)}`,
          `Player: ${userId}`,
          `Routed To: Owner Queue`,
          `Partner Channel: ${routed.partner} (${routed.channel})`,
          lookupLine,
          routed.note,
        ].join('\n'),
        priority: 'high',
        status: 'open',
      })
      .select('id, status')
      .maybeSingle();

    if (error?.code === '23505') {
      const other = await openTicketFor(supabase, userId, key);
      return other ? { ok: true, duplicate: true, ...ticketAnswer(other) } : failed;
    }
    if (error || !data?.id) {
      console.error('[offerwall/missing-credit] ticket not written', error?.message || 'no row');
      return failed;
    }
    return {
      ok: true,
      duplicate: false,
      routedTo: routed.routedTo,
      lookup: routed.lookup,
      ...ticketAnswer({ id: data.id, status: data.status || 'open' }),
    };
  } catch (error) {
    console.error('[offerwall/missing-credit] ticket not opened', error?.message || error);
    return failed;
  }
}
