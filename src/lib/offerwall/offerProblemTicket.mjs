/**
 * "Problem With This Offer?" opens one Help Ticket that says what the player said
 * is wrong, when, and from which page. The task, its partner, how often it was
 * opened and whether a start is on record are added by helpTicket.mjs.
 *
 * A report with no reason is refused: it reaches a person who cannot act on it.
 * A not-paid report joins the missing-credit ticket already open for that offer.
 */
import { openTaskHelpTicket, when } from './helpTicket.mjs';
import { ticketForOffer, readMissingCreditTickets, ticketAnswer } from './missingCreditTicket.mjs';
import { rawOfferId } from './listedTerms.mjs';
import { OFFER_PROBLEM_NOTE_MAX, problemLabel, problemMissing, reportedFrom } from './offerProblems.mjs';

export async function openOfferProblemTicket(supabase, {
  userId, provider: rawProvider, offerId: rawId, reason, note, referer, now = Date.now(),
}, options = {}) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  if (!userId || !provider || !offerId) {
    return { statusCode: 400, body: { ok: false, error: 'Choose The Offer You Need Help With.' } };
  }
  const missing = problemMissing({ reason, note });
  if (missing) return { statusCode: 400, body: { ok: false, code: 'reason_needed', error: missing } };

  if (reason === 'not_paid') {
    const existing = ticketForOffer(await readMissingCreditTickets(supabase, userId), provider, offerId);
    if (existing && ['open', 'in_progress'].includes(String(existing.status))) {
      return { statusCode: 200, body: { ok: true, duplicate: true, linkedMissingCredit: true, ...ticketAnswer(existing) } };
    }
  }

  const said = String(note || '').trim().slice(0, OFFER_PROBLEM_NOTE_MAX);
  const words = [
    `What Went Wrong: ${problemLabel(reason)}`,
    `In The Player's Words: ${said || 'Nothing Added'}`,
  ].join('\n');
  const detail = [
    `Reported: ${when(new Date(now).toISOString())}`,
    `Reported From: ${reportedFrom(referer)}`,
  ].join('\n');
  return openTaskHelpTicket(supabase, { userId, provider, offerId, note: words, detail }, options);
}
