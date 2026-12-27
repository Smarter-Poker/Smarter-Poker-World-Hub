/**
 * Diamonds-to-chips conversion. Live rate is public.fn_ca_bridge_rate(),
 * 100 Diamonds per chip on 2026-12-27 (1 Diamond = $0.01, 1 chip = $1.00).
 *
 * Packs (item 9), any Kings Club member, once per pack id:
 *   chips_100  = 100 Diamonds -> 1 chip
 *   chips_500  = 500 Diamonds -> 5 chips
 *   chips_1000 = 1,000 Diamonds -> 10 chips
 *
 * Milestones (item 12), unlocked by lifetime credited Micro Task Diamonds,
 * once each, and only while the player still holds the Diamonds:
 *   milestone_500   at 500 earned   -> convert 500 Diamonds (5 chips)
 *   milestone_2000  at 2,000 earned -> convert 2,000 Diamonds (20 chips)
 *   milestone_5000  at 5,000 earned -> convert 5,000 Diamonds (50 chips)
 *   milestone_10000 at 10,000 earned -> convert 10,000 Diamonds (100 chips)
 *
 * fn_purchase_chips stays revoked. Conversion uses convertDiamondsToPromoChips.
 */
export const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const DOCUMENTED_BRIDGE_RATE = 100;

export const CHIP_PACKS = Object.freeze([
  Object.freeze({ id: 'chips_100', diamonds: 100, label: '1 Kings Club Promo Chip' }),
  Object.freeze({ id: 'chips_500', diamonds: 500, label: '5 Kings Club Promo Chips' }),
  Object.freeze({ id: 'chips_1000', diamonds: 1000, label: '10 Kings Club Promo Chips' }),
]);

export const CHIP_MILESTONES = Object.freeze([
  Object.freeze({ id: 'milestone_500', earned: 500, diamonds: 500 }),
  Object.freeze({ id: 'milestone_2000', earned: 2000, diamonds: 2000 }),
  Object.freeze({ id: 'milestone_5000', earned: 5000, diamonds: 5000 }),
  Object.freeze({ id: 'milestone_10000', earned: 10000, diamonds: 10000 }),
]);

export function chipsForDiamonds(diamonds, rate = DOCUMENTED_BRIDGE_RATE) {
  const amount = Math.floor(Number(diamonds) || 0);
  const live = Math.floor(Number(rate) || 0);
  if (amount < 1 || live < 1 || amount % live !== 0) return 0;
  return amount / live;
}

export function lifetimeTaskDiamonds(ledgerRows) {
  return (Array.isArray(ledgerRows) ? ledgerRows : []).reduce((sum, row) => {
    const kind = String(row?.kind || 'credit').toLowerCase();
    const status = String(row?.status || '').toLowerCase();
    if (kind !== 'credit' || status !== 'credited') return sum;
    return sum + Math.max(0, Math.floor(Number(row?.diamonds) || 0));
  }, 0);
}

export function milestoneState({ earned = 0, claimedIds = [], rate = DOCUMENTED_BRIDGE_RATE } = {}) {
  const claimed = new Set((claimedIds || []).map(String));
  return CHIP_MILESTONES.map((row) => ({
    ...row,
    chips: chipsForDiamonds(row.diamonds, rate),
    unlocked: earned >= row.earned,
    claimed: claimed.has(row.id),
  }));
}

export async function loadClaimedMilestoneIds(supabase, userId) {
  if (!userId || typeof supabase?.from !== 'function') return [];
  const { data } = await supabase
    .from('micro_task_chip_conversions')
    .select('option_id')
    .eq('user_id', userId)
    .eq('kind', 'milestone')
    .limit(20);
  return (data || []).map((row) => row.option_id);
}

export async function readLiveChipRate(supabase) {
  try {
    const { data } = await supabase.rpc('fn_ca_bridge_rate');
    if (Number(data) > 0) return Number(data);
  } catch { /* documented rate */ }
  return DOCUMENTED_BRIDGE_RATE;
}

export function packById(id) {
  return CHIP_PACKS.find((row) => row.id === id) || null;
}

export function milestoneById(id) {
  return CHIP_MILESTONES.find((row) => row.id === id) || null;
}
