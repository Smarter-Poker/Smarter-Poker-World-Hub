/**
 * Per-user offer activity. The feed hides a finished one-time offer and
 * marks a started offer Pending until a credit arrives.
 */

export function offerState(events, offer) {
  const rows = (events || []).filter((event) => (
    event.provider === offer.provider && String(event.offer_id) === String(offer.offerId)
  ));
  let started = false;
  let credited = false;
  let reversed = false;
  let diamonds = 0;
  for (const event of rows) {
    if (event.event === 'start') started = true;
    if (event.event === 'credit') {
      credited = true;
      reversed = false;
      diamonds += Number(event.diamonds) || 0;
    }
    if (event.event === 'reversal') {
      reversed = true;
      credited = false;
    }
  }
  const completed = credited && !reversed;
  const hidden = completed && !offer.repeatable && !offer.multiStep;
  return {
    pending: started && !completed,
    completed,
    reversed,
    hidden,
    diamonds,
  };
}

export function applyActivity(offers, events) {
  const visible = [];
  const pending = [];
  for (const offer of offers) {
    const state = offerState(events, offer);
    if (state.hidden) continue;
    const next = {
      ...offer,
      pending: state.pending,
      reversed: state.reversed,
      earnedDiamonds: state.diamonds,
    };
    visible.push(next);
    if (state.pending) pending.push(next);
  }
  return { visible, pending };
}

export function completedHistory(events) {
  return (events || [])
    .filter((event) => event.event === 'credit' || event.event === 'reversal')
    .map((event) => ({
      provider: event.provider,
      offerId: event.offer_id,
      title: event.title || 'Offer',
      diamonds: Number(event.diamonds) || 0,
      status: event.event === 'reversal' ? 'reversed' : 'completed',
      createdAt: event.created_at,
    }));
}

export function offerIdFromPostback(provider, query, body) {
  const fields = { ...(query || {}), ...(body && typeof body === 'object' ? body : {}) };
  const keys = ['offerId', 'offer_id', 'of_id', 'lt_campaign_id', 'campaign_id', 'oid'];
  for (const key of keys) {
    const value = fields[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  if (provider === 'rewardtym' && fields.lt_campaign_id) return String(fields.lt_campaign_id);
  return '';
}
