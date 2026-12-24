/**
 * What the pack bonus is for the person looking.
 *
 * The rules (5 percent from $25, 10 percent from $50, 10 percent for a VIP, a
 * first card purchase doubled up to a maximum) live in one place, the database row
 * smarter_private.diamond_pack_bonus_terms (Club Arena migration
 * 20261223112304). Nothing here works a bonus out: fn_diamond_pack_offers
 * answers for one account, fn_diamond_pack_freeze writes the answer on the
 * pending purchase, and card settlement credits it. The catalog's own `bonus`
 * is the same row's answer for a visitor.
 */

/**
 * The account's bonus on every pack, or null when it could not be read. Null is
 * never an error for the shopper: the visitor's numbers stand, and settlement
 * still pays what the rules give, which is never less.
 */
export async function loadDiamondPackOffers(supabase, userId) {
  if (!userId) return null;
  try {
    const { data, error } = await supabase.rpc('fn_diamond_pack_offers', { p_user_id: userId });
    if (error) throw error;
    return normalizeDiamondPackOffers(data);
  } catch (error) {
    console.warn('[Diamond Packs] Account bonus unavailable:', error?.message || error);
    return null;
  }
}

export function normalizeDiamondPackOffers(raw) {
  if (!raw || typeof raw !== 'object' || !raw.packages || typeof raw.packages !== 'object')
    return null;
  const vip =
    raw.vip === true && Number.isSafeInteger(raw.vip_percent) ? `+${raw.vip_percent}% VIP` : null;
  const packages = Object.create(null);
  for (const [id, pack] of Object.entries(raw.packages)) {
    if (
      !Number.isSafeInteger(pack?.diamonds) ||
      pack.diamonds <= 0 ||
      !Number.isSafeInteger(pack?.percent_bonus) ||
      pack.percent_bonus < 0 ||
      !Number.isSafeInteger(pack?.bonus) ||
      pack.bonus < pack.percent_bonus
    )
      return null;
    packages[id] = Object.freeze({
      diamonds: pack.diamonds,
      bonus: pack.bonus,
      percentBonus: pack.percent_bonus,
      label: pack.first_purchase === true ? 'First Pack' : pack.percent_bonus > 0 ? vip : null,
    });
  }
  return Object.freeze({ packages: Object.freeze(packages) });
}

/**
 * Packs with this account's bonus in place of the visitor's. All or nothing: if
 * one pack is missing or was repriced between the two reads, null. In a cart of
 * more than one pack each shows its percentage, because the first purchase
 * double is one amount for the whole cart; settlement adds it when it is more.
 */
export function withAccountPackBonus(
  packs,
  offers,
  { idOf = (pack) => pack.id, cart = false } = {}
) {
  if (!offers || !Array.isArray(packs)) return null;
  const mine = [];
  for (const pack of packs) {
    const offer = offers.packages[idOf(pack)];
    const bonus = cart ? offer?.percentBonus : offer?.bonus;
    if (!offer || offer.diamonds !== pack.diamonds || bonus < pack.bonus) return null;
    mine.push({ ...pack, bonus });
  }
  return mine;
}

/**
 * Freeze what a pending purchase pays. `confirmedBonus` is what the shopper was
 * shown; false means the purchase would pay less, so it must be reviewed again.
 */
export async function freezeDiamondPackBonus(supabase, purchaseId, userId, confirmedBonus) {
  const { data, error } = await supabase.rpc('fn_diamond_pack_freeze', {
    p_purchase_id: purchaseId,
    p_user_id: userId,
  });
  if (error) {
    // No quote on the row: settlement decides from the same rules.
    console.warn('[Diamond Packs] Bonus not frozen, settlement decides:', error.message);
    return true;
  }
  return data?.success === true && Number(data.bonus) >= confirmedBonus;
}
