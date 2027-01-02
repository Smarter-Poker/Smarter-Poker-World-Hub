/**
 * The one reading of a typed number of Diamonds on a send form: digits only, 1 up
 * to what the transfer route accepts. null is "not an amount", never a guess.
 *
 * Number('1e3') and parseInt('1.5') both turn a slip into a real gift, and a gift
 * cannot be taken back. Club Arena's twin is src/utils/wholeDiamonds.ts. Every
 * form that posts to /api/store/diamond-transfer uses this; pinned by
 * __tests__/every-diamond-gift-form-reads-the-amount-one-way.law.test.mjs.
 */
const MAX_DIAMONDS = 2147483647;

export function parseWholeDiamonds(text) {
  const typed = String(text ?? '').trim();
  if (!/^\d+$/.test(typed)) return null;
  const amount = Number(typed);
  return amount >= 1 && amount <= MAX_DIAMONDS ? amount : null;
}
