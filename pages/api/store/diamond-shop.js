import { createClient } from '../../../src/lib/supabaseServerClient';
import {
  requireServiceRoleKey,
  sendServiceKeyMissing,
} from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { requireEmailVerifiedFor } from '../../../src/lib/emailVerifiedGate';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return res.status(401).end();
  const unknown = () => res.status(503).json({ error: 'Unable To Verify The Shop. Try Again.' });
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const service = createClient(url, requireServiceRoleKey('store/diamond-shop'));
    const { user, error } = await getServerUserWithFallback(req, service);
    if (error || !user?.id) return res.status(401).end();
    if (req.method === 'GET') {
      const [result, wallet] = await Promise.all([
        service.rpc('fn_diamond_shop_catalog', { p_account: user.id }),
        service.from('profiles').select('diamonds').eq('id', user.id).maybeSingle(),
      ]);
      if (wallet.error || !Number.isSafeInteger(wallet.data?.diamonds)) return unknown();
      if (result.error || !Array.isArray(result.data?.features) || !Array.isArray(result.data?.passes)) return unknown();
      // Player Notes tags are free. Legacy pricing rows confer no extra access.
      const features = result.data.features.filter((row) => row.feature !== 'tag_pack');
      // PvP admission uses its own entry rules. A pass does not pay the stake.
      const passes = result.data.passes.filter((row) => row.feature_key !== 'trivia_pvp');
      return res
        .status(200)
        .json({ ...result.data, features, passes, balance: wallet.data.diamonds, account: user.id });
    }
    const { feature, requestId, expectedPrice } = req.body || {};
    if (
      typeof feature !== 'string' ||
      !/^(?:studio:(?:theme_id|face_deck_id|background_id|button_id|table_id):[a-z0-9_-]+|card_back_[a-z0-9_-]+|emoji_pack|all_in_squeeze|rabbit_hunt|time_bank_seconds|throwable)$/.test(
        feature
      ) ||
      !Number.isSafeInteger(expectedPrice) ||
      expectedPrice < 1 ||
      typeof requestId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)
    )
      return res.status(400).json({ success: false, error: 'Invalid Offer' });
    const gate = await requireEmailVerifiedFor(service, user);
    if (!gate.ok) return res.status(gate.status).json(gate.body);
    // Forward the buyer's JWT. The existing grant RPC requires a live session.
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!key) return unknown();
    const buyer = createClient(url, key, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const result = await buyer.rpc('fn_diamond_shop_buy', {
      p_account: user.id,
      p_key: feature,
      p_request: requestId,
      p_expected: expectedPrice,
    });
    if (result.error?.message === 'SHOP_PRICE_CHANGED')
      return res
        .status(409)
        .json({ success: false, error: 'Price Changed. Review The Updated Offer.' });
    if (result.error) return unknown();
    const receipt = result.data;
    if (receipt?.success === false)
      return res
        .status(409)
        .json({
          success: false,
          error: receipt.already_owned ? 'Already Owned' : receipt.error || 'Purchase Declined',
        });
    if (receipt?.success !== true || receipt.cost !== expectedPrice || receipt.granted !== true)
      return unknown();
    return res
      .status(200)
      .json({
        success: true,
        featureKey: feature,
        cost: receipt.cost,
        balance: receipt.diamonds_remaining,
      });
  } catch (error) {
    if (!sendServiceKeyMissing(res, error)) return unknown();
  }
}
