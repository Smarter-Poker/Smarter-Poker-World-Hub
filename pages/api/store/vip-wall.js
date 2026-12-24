/**
 * The VIP wall: GET /api/store/vip-wall
 *
 * Everyone gets the rows (src/data/vipWall.js, live rows only) with the prices
 * the database charges today. A signed-in player also gets their own month:
 * what they used, what they spent on things the card covers, and their free first
 * week if they have one. Membership and the week are the one entitlement answer
 * (readVipEntitlement); nothing here works either out.
 * Membership itself stays with /api/store/vip-membership-status.
 */
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { readVipEntitlement } from '../../../src/lib/gates/serverFeatureGate';
import { readPassCosts } from '../../../src/lib/gates/premiumPassPrices';
import { VIP_WALL_ALL_ACCESS_KEYS, VIP_WALL_PASS_KEYS, visibleVipWall } from '../../../src/data/vipWall';
import { readCoveredSpend, readVipNextCharge, readVipWallPrices, readVipWallTrial, readVipWallUsage } from '../../../src/lib/store/vipWallUsage.mjs';

export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  try {
    const db = getServiceSupabase();
    let userId = null;
    if (req.headers.authorization) {
      const { user, error } = await getServerUserWithFallback(req, db);
      if (error || !user?.id) return res.status(401).json({ success: false, error: 'Sign in again' });
      userId = user.id;
    }
    const [usePrices, passCosts, usage, coveredSpend, entitlement, nextCharge] = await Promise.all([
      readVipWallPrices(db),
      readPassCosts(db, [...VIP_WALL_PASS_KEYS, ...VIP_WALL_ALL_ACCESS_KEYS]),
      userId ? readVipWallUsage(db, userId) : null,
      userId ? readCoveredSpend(db, userId) : null,
      userId ? readVipEntitlement(db, userId) : null,
      userId ? readVipNextCharge(db, userId) : null,
    ]);
    // Either read can fail without the other; what was not read is left out.
    const prices = usePrices || passCosts ? { ...usePrices, ...passCosts } : null;
    const trial = await readVipWallTrial(db, userId, entitlement, prices);
    return res.status(200).json({
      success: true,
      groups: visibleVipWall({ prices }),
      prices,
      usage,
      coveredSpend,
      nextCharge,
      /* The free first week, running or just over. Null while its switch is off,
         for a member, and when the entitlement could not be read. */
      trial,
      // The days left are counted from the server's clock, not the visitor's.
      asOf: new Date().toISOString(),
    });
  } catch (error) {
    try { reportApiError(error, req); } catch (_) { /* telemetry must not shadow the response */ }
    return res.status(503).json({ success: false, error: 'The VIP list could not be read' });
  }
}
