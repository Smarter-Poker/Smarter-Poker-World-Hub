/**
 * "Problem With This Offer?" opens one Help Ticket prefilled with offer id,
 * click time, provider and player. If a missing-credit ticket is already open
 * for that offer, that ticket is returned so staff see one thread.
 */
import { openTaskHelpTicket } from './helpTicket.mjs';
import { ticketForOffer, readMissingCreditTickets, ticketAnswer } from './missingCreditTicket.mjs';
import { rawOfferId } from './listedTerms.mjs';

export async function openOfferProblemTicket(supabase, {
  userId, provider: rawProvider, offerId: rawId, clickTime, note,
}, options = {}) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  if (!userId || !provider || !offerId) {
    return { statusCode: 400, body: { ok: false, error: 'Choose The Offer You Need Help With.' } };
  }

  let startedAt = clickTime || '';
  try {
    const { data } = await supabase
      .from('offerwall_user_activity')
      .select('created_at, event')
      .eq('user_id', userId)
      .eq('provider', provider)
      // in-list: bounded 2-item raw and prefixed offer_id lookup
      .in('offer_id', [offerId, `${provider}:${offerId}`])
      // in-list: two fixed events
      .in('event', ['click', 'start'])
      .order('created_at', { ascending: true })
      .limit(1);
    if (data?.[0]?.created_at) startedAt = data[0].created_at;
  } catch {
    // The ticket still opens with the click time the page sent.
  }

  const existingMissing = ticketForOffer(await readMissingCreditTickets(supabase, userId), provider, offerId);
  if (existingMissing) {
    return {
      statusCode: 200,
      body: {
        ok: true,
        duplicate: true,
        linkedMissingCredit: true,
        offerId,
        provider,
        player: userId,
        clickTime: startedAt || 'Not Recorded',
        ...ticketAnswer(existingMissing),
      },
    };
  }

  const words = [
    String(note || '').trim() || 'The Player Reported A Problem With This Offer.',
    `Offer ID: ${offerId}`,
    `Provider: ${provider}`,
    `Player: ${userId}`,
    `Click Time: ${startedAt || 'Not Recorded'}`,
    'If Diamonds Are Missing After The Partner Confirms, Use The Missing Diamonds Claim On This Task.',
  ].join('\n');

  const result = await openTaskHelpTicket(supabase, {
    userId, provider, offerId, note: words,
  }, options);
  if (result?.body) {
    result.body = {
      ...result.body,
      linkedMissingCredit: false,
      offerId,
      provider,
      player: userId,
      clickTime: startedAt || 'Not Recorded',
    };
  }
  return result;
}
