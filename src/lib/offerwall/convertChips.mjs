/**
 * Convert Diamonds to Kings Club promo chips.
 * fn_micro_task_convert_diamonds does all of it in one transaction: the price, the
 * milestone rule, the Diamond debit, the chips (from the Midway Union promo fund,
 * through the registered promo door) and the receipt. A refusal moves nothing, and the
 * same request id pays once. This file never writes a balance.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FAILED = 'The Conversion Did Not Go Through. Your Diamonds Were Not Taken. Please Try Again.';

export async function convertDiamondsToPromoChips(db, { userId, optionId, requestId }) {
  const request = String(requestId || '').trim();
  if (!userId || !UUID.test(request) || !optionId) {
    return { success: false, error: 'A Player, A Request And An Option Are Required' };
  }
  const { data, error } = await db.rpc('fn_micro_task_convert_diamonds', {
    p_user_id: userId,
    p_option_id: String(optionId),
    p_request_id: request,
  });
  if (error) {
    console.error('[offerwall/convert] conversion failed:', error.code, error.message);
    return { success: false, error: FAILED };
  }
  if (data?.success !== true) return { success: false, error: data?.error || FAILED };
  return {
    success: true,
    replayed: data.replayed === true,
    diamonds: Number(data.diamonds),
    chips: Number(data.chips),
    rate: Number(data.rate),
  };
}
