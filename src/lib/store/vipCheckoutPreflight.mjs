// An attached card is only a hint. The instrument chosen inside Checkout
// is verified by the webhook and the atomic card admission rule.
const CARD_LIMIT = 20;
export async function hasUsedIntroCard(stripe, db, customer, userId) {
  if (!customer || !userId) return false;
  const cards = await stripe.paymentMethods.list({ customer, type: 'card', limit: CARD_LIMIT });
  const keys = cards.data.filter(method => method.customer === customer)
    .map(method => method.card?.fingerprint).filter(Boolean);
  if (!keys.length) return false;
  const { data, error } = await db.from('vip_intro_card_fingerprints')
    .select('first_user_id').in('fingerprint', keys.slice(0, CARD_LIMIT)).neq('first_user_id', userId).limit(1);
  if (error) throw error;
  return data.length > 0;
}

const sources = new Set(['direct','google','facebook','instagram','twitter','x','linkedin',
  'reddit','youtube','discord','tiktok','email','referral','threads','bluesky']);

// Account-editable attribution is never an admission or accounting input.
export function vipAcquisitionSource(value) {
  return sources.has(value) ? value : null;
}

export function vipAcquisitionMetadata(user) {
  const source = user?.user_metadata?.acquisition_utm_source;
  return vipAcquisitionSource(source) ? { vip_acquisition_source: source } : {};
}
