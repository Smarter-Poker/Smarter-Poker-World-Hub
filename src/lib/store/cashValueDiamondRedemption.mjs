/**
 * Diamonds are play-money. A request that would turn them into a retailer
 * gift card, a cash-out prize, or an external tournament buy-in is refused
 * before any wallet write. In-platform spends (time banks, cosmetics, club
 * shop grants, VIP) and user-to-user transfers are not this kind of request.
 */

const KIND_KEYS = ['kind', 'fulfillment', 'fulfillment_kind', 'product_kind', 'redemption_kind', 'redemptionKind'];

const BLOCKED_KINDS = new Set([
  'gift_card',
  'giftcard',
  'retailer_gift_card',
  'retail_gift_card',
  'cash_prize',
  'cash_out',
  'cashout',
  'cash_out_prize',
  'cashout_prize',
  'prize_cashout',
  'tournament_buyin',
  'tournament_buy_in',
  'live_buyin',
  'live_buy_in',
  'external_buyin',
  'external_buy_in',
  'live_event_buyin',
  'partner_event',
]);

function normalizeKind(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function blockedName(value) {
  const text = String(value || '');
  if (/gift\s*cards?/i.test(text)) return 'gift_card';
  if (/cash[\s-]*out\s*prizes?/i.test(text) || /cash\s*prizes?/i.test(text)) return 'cash_prize';
  if (/tournament\s*buy[\s-]*ins?/i.test(text) || /live\s*(poker\s*)?(event|tournament)\s*entr/i.test(text)) {
    return 'tournament_buyin';
  }
  return '';
}

function collectKinds(row) {
  const found = [];
  if (!row || typeof row !== 'object') return found;
  for (const key of ['category', 'item_type', 'type', 'name']) {
    if (row[key]) found.push(row[key]);
  }
  const grant = row.grant_spec;
  if (grant && typeof grant === 'object' && grant.type) found.push(grant.type);
  const meta = row.metadata;
  if (meta && typeof meta === 'object') {
    for (const key of KIND_KEYS) {
      if (meta[key]) found.push(meta[key]);
    }
  }
  return found;
}

/** Reason code when this catalog row or request is a cash-value redemption, else ''. */
export function cashValueRedemptionKind(row) {
  for (const value of collectKinds(row)) {
    const kind = normalizeKind(value);
    if (BLOCKED_KINDS.has(kind)) return kind;
    const named = blockedName(value);
    if (named) return named;
  }
  return '';
}

/** Physical merchandise is no longer sold for Diamonds. Card checkout is separate. */
export function diamondMerchPurchasesClosed() {
  return true;
}

export function diamondMerchPurchaseRefusal(accountId) {
  const body = {
    success: false,
    code: 'DIAMOND_MERCH_DISABLED',
    error: 'Diamonds Cannot Buy Physical Merchandise. They Are Play-Money With No Cash Value.',
  };
  if (accountId) body.accountId = accountId;
  return body;
}

/** API body for a refused redemption. Null when the row is an ordinary in-platform item. */
export function cashValueRedemptionRefusal(row) {
  const kind = cashValueRedemptionKind(row);
  if (!kind) return null;
  return {
    success: false,
    code: 'CASH_VALUE_REDEMPTION_DISABLED',
    error:
      'Diamonds Are Play-Money With No Cash Value. They Cannot Be Redeemed For Gift Cards, Cash Prizes, Or Tournament Buy-Ins.',
    kind,
  };
}
