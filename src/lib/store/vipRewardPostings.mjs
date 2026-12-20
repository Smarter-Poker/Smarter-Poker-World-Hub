import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

// An award records the intended amounts. Both checkout and Manage need the
// actual owner-scoped postings, including a direct legacy cashier credit.
async function read(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

export async function readVipRewardPostings(db, userId, award, kind) {
  if (!userId || award?.reversed_at !== null || !['signup', 'renewal'].includes(kind)) {
    return { kind, status: 'pending', chips: 0, diamonds: 0 };
  }
  const signup = kind === 'signup';
  const direct = signup && award.chips_detail?.chip_ledger_id;
  const operation = signup ? award.chips_detail?.op_id : award.op_id;
  const reference = signup ? award.diamonds_detail?.op_id : award.stipend_reference_id;
  const chips = signup ? VIP_SIGNUP_PROMO.chips : VIP_SIGNUP_PROMO.renewalChips;
  const diamonds = signup ? VIP_SIGNUP_PROMO.diamonds : VIP_SIGNUP_PROMO.renewalDiamonds;
  const chipClaim = signup
    ? award.chips_status === 'granted' && award.chips_detail?.success === true && award.chips_detail.amount === chips
    : award.status === 'awarded' && Number(award.chips) === chips;
  const diamondClaim = award.diamonds === diamonds && (!signup || award.diamonds_status === 'granted');
  const [postings, credits] = await Promise.all([
    chipClaim && (direct || operation) ? read(db.from('chip_ledger').select('id')
      .eq(direct ? 'id' : 'correlation_id', direct || operation)
      .eq('to_entity_id', userId).eq('to_type', 'player_wallet').eq('status', 'posted')
      .in('category', ['promo', 'promo_send']).eq('amount', chips).limit(2)) : [],
    diamondClaim && reference ? read(db.from('diamond_transactions').select('reference_id')
      .eq('user_id', userId).eq('reference_id', reference).eq('amount', diamonds)
      .eq('transaction_type', signup ? 'mint' : 'vip_stipend').limit(2)) : [],
  ]);
  return {
    kind, status: postings.length === 1 && credits.length === 1 ? 'verified' : 'pending',
    chips: postings.length === 1 ? chips : 0, diamonds: credits.length === 1 ? diamonds : 0,
  };
}
