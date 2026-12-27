/**
 * Convert Diamonds to Kings Club promo chips at the live bridge rate.
 * fn_purchase_chips stays revoked. The debit is deduct_diamonds. The credit is
 * the member promo_balance. A failed credit refunds the Diamonds.
 */
import { chipsForDiamonds, KINGS_CLUB_ID } from './chipMilestones.mjs';

export async function convertDiamondsToPromoChips(supabase, {
  userId, diamonds, optionId, requestId,
}) {
  const amount = Math.floor(Number(diamonds) || 0);
  if (!userId || !requestId || amount < 1 || !optionId) {
    return { success: false, error: 'A Player, A Request And A Whole Diamond Amount Are Required' };
  }

  const { data: prior } = await supabase
    .from('micro_task_chip_conversions')
    .select('diamonds, chips, rate')
    .eq('user_id', userId)
    .eq('request_id', requestId)
    .maybeSingle();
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
    .select('user_id, promo_balance, promo_received_total, status')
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
    p_source: 'earn_diamonds',
    p_metadata: { option_id: optionId, chips, rate, request_id: requestId },
    p_reference_id: String(requestId),
    p_cooldown_seconds: 0,
  });
  if (deductError || deduct?.success === false) {
    return { success: false, error: deduct?.error || deductError?.message || 'That Diamond Deduction Did Not Go Through' };
  }

  const nextPromo = Number(member.promo_balance || 0) + chips;
  const nextReceived = Number(member.promo_received_total || 0) + chips;
  const { error: creditError } = await supabase
    .from('club_members')
    .update({ promo_balance: nextPromo, promo_received_total: nextReceived })
    .eq('club_id', KINGS_CLUB_ID)
    .eq('user_id', userId);
  if (creditError) {
    await supabase.rpc('add_diamonds_to_balance', {
      p_user_id: userId,
      p_amount: amount,
      p_type: 'chip_conversion_refund',
      p_description: 'Earn Diamonds Chip Conversion Refund',
      p_reference_id: `${requestId}:refund`,
      p_counterparty_id: null,
    });
    return { success: false, error: 'Chips Could Not Be Credited. Diamonds Were Returned.' };
  }

  const { error: receiptError } = await supabase.from('micro_task_chip_conversions').insert({
    user_id: userId,
    request_id: requestId,
    kind,
    option_id: optionId,
    diamonds: amount,
    chips,
    rate,
  });
  if (receiptError && receiptError.code !== '23505') {
    return { success: false, error: 'The Conversion Receipt Could Not Be Saved.' };
  }
  return { success: true, replayed: false, diamonds: amount, chips, rate };
}
