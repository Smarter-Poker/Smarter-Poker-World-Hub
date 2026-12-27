/**
 * Extra ways to spend Diamonds from Earn Diamonds. Prices come from the live
 * catalog and the live bridge rate. VIP is never sold here. Diamonds have no
 * cash value. Chip packs use the conversion function; Kings Club perks use the
 * existing club-shop diamond purchase; prize tournament entry opens the
 * existing trivia nightly door.
 */
import { CHIP_PACKS, chipsForDiamonds, DOCUMENTED_BRIDGE_RATE, KINGS_CLUB_ID } from './chipMilestones.mjs';

export const TRIVIA_NIGHTLY_ENTRY_PATH = '/api/trivia/nightly/enter';
export const TRIVIA_TOURNAMENTS_HREF = '/hub/trivia/tournaments';
export const CLUB_SHOP_PURCHASE_PATH = '/api/club-arena/marketplace-purchase';

export function chipPackOptions(rate = DOCUMENTED_BRIDGE_RATE) {
  return CHIP_PACKS.map((pack) => ({
    id: pack.id,
    kind: 'chips',
    label: pack.label,
    diamonds: pack.diamonds,
    chips: chipsForDiamonds(pack.diamonds, rate),
    rate,
  })).filter((row) => row.chips > 0);
}

export function perkOptions(items = []) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item && item.is_active !== false && String(item.club_id) === KINGS_CLUB_ID)
    .map((item) => ({
      id: `perk_${item.id}`,
      kind: 'perk',
      itemId: String(item.id),
      label: String(item.name || 'Kings Club Perk'),
      diamonds: Math.max(0, Math.floor(Number(item.sale_price ?? item.price) || 0)),
    }))
    .filter((row) => row.diamonds > 0)
    .slice(0, 12);
}

export function tournamentEntryOption({ entryFee = 0, enabled = false } = {}) {
  const diamonds = Math.max(0, Math.floor(Number(entryFee) || 0));
  return {
    id: 'trivia_nightly_entry',
    kind: 'tournament',
    label: 'Prize Trivia Tournament Entry',
    diamonds,
    href: TRIVIA_TOURNAMENTS_HREF,
    enterPath: TRIVIA_NIGHTLY_ENTRY_PATH,
    enabled: enabled === true && diamonds > 0,
  };
}

export async function loadSpendOptions(supabase, { rate = DOCUMENTED_BRIDGE_RATE } = {}) {
  const options = [...chipPackOptions(rate)];
  if (typeof supabase?.from === 'function') {
    try {
      const { data } = await supabase
        .from('club_shop_items')
        .select('id, club_id, name, price, sale_price, is_active')
        .eq('club_id', KINGS_CLUB_ID)
        .eq('is_active', true)
        .limit(20);
      options.push(...perkOptions(data || []));
    } catch {
      // Perks that cannot be read are omitted, never invented.
    }
  }
  options.push(tournamentEntryOption({ entryFee: 100, enabled: true }));
  return options;
}
