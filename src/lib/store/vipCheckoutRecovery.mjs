import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_COMEBACK_OFFER } from './vipComebackOffer.mjs';
import { VIP_MONTHLY_VERSION } from './vipSignupPromo.mjs';

const id = value => typeof value === 'string' ? value : value?.id;
const tier = /^(monthly|yearly)$/;
const request = /^[a-z0-9][a-z0-9_-]{11,127}$/i;

// A discovery request is a read. Never send the hosted URL, invent an
// idempotency key or create a new charge path during recovery.
export async function recentVipCheckout({ stripe, db, userId, mode, now = Date.now() }) {
  if (!userId || !['test','live'].includes(mode)) throw Error('Missing checkout identity');
  const { data, error } = await db.from('profiles').select('stripe_customer_id')
    .eq('id', userId).maybeSingle();
  if (error) throw error;
  const customer = data?.stripe_customer_id;
  if (!customer) return null;
  const since = Math.floor(now / 1000) - 48 * 3600;
  const list = await stripe.checkout.sessions.list({ customer, created: { gte: since }, limit: 50 });
  if (!Array.isArray(list?.data) || list.has_more !== false || list.data.length > 50)
    throw Error('Incomplete recent checkout history');
  const rows = list.data.filter(s => s?.mode === 'subscription' &&
    s.metadata?.type === 'subscription' && !s.metadata.venue_id && s.metadata.user_id === userId &&
    id(s.customer) === customer && s.livemode === (mode === 'live') &&
    s.id?.startsWith('cs_' + mode + '_') && Number.isSafeInteger(s.created) && s.created >= since &&
    ['complete','open'].includes(s.status)).sort((a,b) => b.created - a.created);
  const session = rows[0];
  if (!session) return null;
  const meta = session.metadata;
  if (!tier.test(meta.vip_tier) || !request.test(meta.checkout_request_id || '') ||
      !/^[a-f0-9]{64}$/.test(meta.checkout_intent_hash || '') ||
      !/^cs_(live|test)_[A-Za-z0-9]{6,255}$/.test(session.id))
    throw Error('Unverified checkout identity');
  if (session.status === 'complete') return { state: 'receipt', sessionId: session.id };
  if (rows.filter(s => s.status === 'open').length !== 1 ||
      session.payment_status !== 'unpaid' || session.currency !== 'usd' ||
      !(session.expires_at * 1000 > now) || !Number.isSafeInteger(session.amount_total) ||
      (meta.vip_terms_version && meta.vip_terms_version !== VIP_MONTHLY_VERSION))
    throw Error('Cannot safely resume this checkout');
  const claim = await db.from('vip_subscription_checkout_claims')
    .select('state,request_id,intent_hash,session_id,expires_at').eq('user_id', userId).maybeSingle();
  if (claim.error) throw claim.error;
  const c = claim.data;
  if (c?.state !== 'open' || c.session_id !== session.id || c.request_id !== meta.checkout_request_id ||
      c.intent_hash !== meta.checkout_intent_hash || !(Date.parse(c.expires_at) > now))
    throw Error('Unverified checkout reservation');
  const monthly = meta.vip_tier === 'monthly';
  if ((meta.vip_intro_offer && (!monthly || meta.vip_intro_offer !== VIP_INTRO_OFFER.metadataValue)) ||
      (meta.vip_comeback_offer && (!monthly || meta.vip_comeback_offer !== VIP_COMEBACK_OFFER.metadataValue)) ||
      (meta.vip_intro_offer && meta.vip_comeback_offer)) throw Error('Invalid offer');
  const due = meta.vip_intro_offer ? VIP_INTRO_OFFER.firstPeriodCents :
    meta.vip_comeback_offer ? VIP_COMEBACK_OFFER.firstPeriodCents :
      monthly ? VIP_INTRO_OFFER.regularCents : 20000;
  if (due !== session.amount_total) throw Error('Price changed');
  return { state: 'open', sessionId: session.id, requestId: c.request_id,
    plan: meta.vip_tier, due, comeback: !!meta.vip_comeback_offer };
}

export function exactVipSession(session, sessionId, owner, mode) {
  return !!owner && (mode === 'live' || mode === 'test') &&
    sessionId?.startsWith('cs_' + mode + '_') && session?.id === sessionId &&
    session.livemode === (mode === 'live') && session.metadata?.user_id === owner;
}
