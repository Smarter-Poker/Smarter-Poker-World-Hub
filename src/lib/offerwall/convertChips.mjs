/**
 * Convert Diamonds to Kings Club promo chips at the live bridge rate.
 * fn_purchase_chips stays revoked. The cash wallet is never written.
 * The debit is deduct_diamonds. The credit is the member promo_balance,
 * updated only when the balance we read is still the balance on the row.
 * A failed credit refunds the Diamonds. A retry of the same request id
 * returns the receipt and moves nothing again.
 */
import { validateDiamondSpendReceipt } from '../diamonds/spendReceiptPolicy.mjs';
import { chipsForDiamonds, KINGS_CLUB_ID } from './chipMilestones.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CREDIT_TRIES = 5;

async function readReceipt(supabase, userId, requestId) {
  const { data } = await supabase
    .from('micro_task_chip_conversions')
    .select('diamonds, chips, rate')
    .eq('user_id', userId)
    .eq('request_id', requestId)
    .maybeSingle();
  return data || null;
}

async function creditPromoChips(supabase, { userId, chips }) {
  for (let attempt = 0; attempt < CREDIT_TRIES; attempt += 1) {
    const { data: member, error: readError } = await supabase
      .from('club_members')
      .select('promo_balance, promo_received_total, status')
      .eq('club_id', KINGS_CLUB_ID)
      .eq('user_id', userId)
      .maybeSingle();
    if (readError || !member) return { ok: false, error: 'Join Kings Club Before Converting Diamonds To Chips' };
    const status = String(member.status || 'active');
    if (!['active', 'approved'].includes(status)) {
      return { ok: false, error: 'Join Kings Club Before Converting Diamonds To Chips' };
    }
    const before = Number(member.promo_balance || 0);
    const received = Number(member.promo_received_total || 0);
    const { data: updated, error: creditError } = await supabase
      .from('club_members')
      .update({
        promo_balance: before + chips,
        promo_received_total: received + chips,
      })
      .eq('club_id', KINGS_CLUB_ID)
      .eq('user_id', userId)
      .eq('promo_balance', member.promo_balance)
      .select('promo_balance')
      .maybeSingle();
    if (!creditError && updated) return { ok: true };
  }
  return { ok: false, error: 'Chips Could Not Be Credited. Diamonds Were Returned.' };
}

export async function convertDiamondsToPromoChips(supabase, {
  userId, diamonds, optionId, requestId,
}) {
  const amount = Math.floor(Number(diamonds) || 0);
  const request = String(requestId || '').trim();
  if (!userId || !UUID.test(request) || amount < 1 || !optionId) {
    return { success: false, error: 'A Player, A Request And A Whole Diamond Amount Are Required' };
  }

  const prior = await readReceipt(supabase, userId, request);
  if (prior) return { success: true, replayed: true, ...prior };

  const kind = String(optionId).startsWith('milestone_') ? 'milestone' : 'pack';
  if (kind === 'milestone') {
    const { data: used } = await supabase
      .from('micro_task_chip_conversions')
      .select('id')
      .eq('user_id', userId)
      .eq('kind', 'milestone')
      .eq('option_id', optionId)
      .maybeSingle();
    if (used) return { success: false, error: 'That Conversion Was Already Used' };
  }

  const { data: member } = await supabase
    .from('club_members')
    .select('user_id, status')
    .eq('club_id', KINGS_CLUB_ID)
    .eq('user_id', userId)
    .maybeSingle();
  const status = String(member?.status || 'active');
  if (!member || !['active', 'approved'].includes(status)) {
    return { success: false, error: 'Join Kings Club Before Converting Diamonds To Chips' };
  }

  let rate = 100;
  try {
    const { data } = await supabase.rpc('fn_ca_bridge_rate');
    if (Number(data) > 0) rate = Number(data);
  } catch { /* documented rate */ }
  const chips = chipsForDiamonds(amount, rate);
  if (chips < 1) {
    return { success: false, error: `Diamonds Must Convert At ${rate} Diamonds Per Chip` };
  }

  const { data: deduct, error: deductError } = await supabase.rpc('deduct_diamonds', {
    p_user_id: userId,
    p_amount: amount,
    p_description: 'Earn Diamonds Chip Conversion',
    p_transaction_type: 'chip_conversion',
    p_source: 'chip_conversion',
    p_metadata: { option_id: optionId, chips, rate, request_id: request },
    p_reference_id: request,
    p_cooldown_seconds: 0,
  });
  const receipt = validateDiamondSpendReceipt(deduct, {
    amount,
    transactionType: 'chip_conversion',
    referenceId: request,
  });
  if (deductError || deduct?.success !== true) {
    return { success: false, error: deduct?.error || deductError?.message || 'That Diamond Deduction Did Not Go Through' };
  }
  if (!receipt.ok) {
    await supabase.rpc('add_diamonds_to_balance', {
      p_user_id: userId,
      p_amount: amount,
      p_type: 'chip_conversion_refund',
      p_description: 'Earn Diamonds Chip Conversion Refund',
      p_reference_id: `${request}:refund`,
      p_counterparty_id: null,
    });
    return { success: false, error: 'That Diamond Deduction Did Not Go Through' };
  }

  const credited = await creditPromoChips(supabase, { userId, chips });
  if (!credited.ok) {
    await supabase.rpc('add_diamonds_to_balance', {
      p_user_id: userId,
      p_amount: amount,
      p_type: 'chip_conversion_refund',
      p_description: 'Earn Diamonds Chip Conversion Refund',
      p_reference_id: `${request}:refund`,
      p_counterparty_id: null,
    });
    return { success: false, error: credited.error };
  }

  const { error: receiptError } = await supabase.from('micro_task_chip_conversions').insert({
    user_id: userId,
    request_id: request,
    kind,
    option_id: optionId,
    diamonds: amount,
    chips,
    rate,
  });
  if (receiptError && receiptError.code !== '23505') {
    const saved = await readReceipt(supabase, userId, request);
    if (!saved) return { success: true, replayed: false, diamonds: amount, chips, rate, receiptSaved: false };
  }
  return { success: true, replayed: false, diamonds: amount, chips, rate };
}
