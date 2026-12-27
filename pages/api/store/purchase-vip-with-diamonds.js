/**
 * POST /api/store/purchase-vip-with-diamonds
 *
 * RETIRED 2026-12-22. VIP IS BOUGHT WITH MONEY ONLY.
 *
 * Dan's ruling: VIP is only ever bought, and it is bought with money: $1 for
 * the first month, then $20 a month, by card. Diamonds do not buy VIP on any
 * term, for yourself or as a gift.
 *
 * This route used to debit Diamonds (2,000 monthly, 20,000 yearly, 50,000
 * lifetime) and write the membership through the database's diamond-for-VIP
 * purchase function. It was built on 2026-09-05 when "monthly, yearly or
 * lifetime" were each given a Diamond price, and the 2026-12-18 "VIP Is Only
 * Ever Bought" audit kept it because it read a Diamond debit as a purchase.
 * One membership was ever sold this way (2026-11-02, 2,000 Diamonds). That
 * member keeps the term they bought: nothing here or in the database shortens
 * or revokes it.
 *
 * The route stays, answering 410, so a browser tab or an installed Club Arena
 * bundle that still holds the old button is told why instead of meeting a
 * bare 404. It reads no body, opens no database connection and names no
 * database function. The database refuses on its own as well (Club Arena
 * migration "vip is only bought with money and four pricing leftovers are
 * closed"), so no caller can reach a grant by going around this file.
 *
 * Do not restore the handler. __tests__/vip-is-only-ever-bought.law.test.mjs
 * fails if this file reads a wallet, calls a database function or answers
 * anything but the refusal below.
 */
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';

export const VIP_DIAMOND_PURCHASE_RETIRED = Object.freeze({
  status: 410,
  code: 'VIP_IS_ONLY_BOUGHT_WITH_MONEY',
  error: 'VIP Is Not Sold For Diamonds. Subscribe By Card.',
  subscribeUrl: '/hub/vip-membership/monthly',
});

export default function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  return res.status(VIP_DIAMOND_PURCHASE_RETIRED.status).json({
    success: false,
    error: VIP_DIAMOND_PURCHASE_RETIRED.error,
    code: VIP_DIAMOND_PURCHASE_RETIRED.code,
    subscribeUrl: VIP_DIAMOND_PURCHASE_RETIRED.subscribeUrl,
  });
}
