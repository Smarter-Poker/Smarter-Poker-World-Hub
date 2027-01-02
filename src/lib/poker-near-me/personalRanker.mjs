/** Reading a price, and whether a listing is the game a player asked for. */

export const PNM_HOME_MARKET_EVENT = 'pnm-home-market-changed';

export function parseMoneyNumber(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return NaN;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const cleaned = String(raw).replace(/[$,\s]/g, '').trim();
  if (!cleaned) return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

// Only a named variant is evidence. Neither an unlabelled event nor a
// fixed-limit game can stand in for no-limit hold'em.
export function matchesPokerVariant(value, variant) {
  if (!variant || variant === 'ALL') return true;
  const text = String(value || '').toLowerCase();
  const mixed = /\b(mix(?:ed)?|h\.?o\.?r\.?s\.?e|stud|razz|o8|badugi|8.game|dealer.?s choice)\b/.test(text);
  if (variant === 'MIXED') return mixed;
  if (mixed) return false;
  const omaha = /\b(plo[4568]?|pot[ -]?limit omaha)\b/.test(text);
  if (variant === 'PLO') return omaha;
  return variant === 'NLH' && !omaha && /\b(nlhe?|no[ -]?limit hold.?em|hold.?em no[ -]?limit)\b/.test(text);
}
