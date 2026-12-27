/**
 * The VIP card at the end of the free week: POST /api/store/vip-week-offer
 *
 * Asks the database whether a showing is due to the signed-in player now, works
 * out the price that player's checkout would charge, then records the showing.
 * The answer is an offer only when this request recorded it, so a player sees
 * each one once whatever they have open. Sends nothing to anybody.
 *
 * A price that could not be read shows nothing and uses nothing up.
 *
 * month_ended is the end of a free month from before the free week. It is there to
 * put the $1 in front of somebody who never took it, so it is recorded only when
 * checkout would sell them the $1 (now, or once their email is verified), and only
 * for a page that says it can draw it: a tab opened before it existed would spend
 * the member's one showing on nothing.
 */
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { setPrivateCommerceResponse } from '../../../src/lib/store/privateCommerceResponse';
import { resolveVipIntroOffer } from '../../../src/lib/store/vipIntroEligibility';

/** intro, verify or regular; null when it is not known. */
export function vipWeekOfferPrice(decision) {
  if (decision?.eligible === true) return 'intro';
  if (decision?.eligible !== false) return null;
  return decision.reason === 'verify_contact' ? 'verify' : 'regular';
}

export default async function handler(req, res) {
  setPrivateCommerceResponse(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (!req.headers.authorization) return res.status(401).json({ success: false, error: 'Authorization required' });
  try {
    const db = getServiceSupabase();
    const { user, error: authError } = await getServerUserWithFallback(req, db);
    if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Sign in again' });

    const due = await db.rpc('fn_vip_week_offer_due', { p_user_id: user.id });
    // PGRST202: the Club Arena migration that holds the function is not installed yet.
    if (due.error?.code === 'PGRST202') return res.status(200).json({ success: true, offer: null });
    if (due.error) throw due.error;
    const moment = due.data?.[0]?.moment;
    if (!moment) return res.status(200).json({ success: true, offer: null });

    const forMonth = moment === 'month_ended';
    if (forMonth && !(Array.isArray(req.body?.shows) && req.body.shows.includes(moment))) {
      return res.status(200).json({ success: true, offer: null });
    }

    const price = vipWeekOfferPrice(await resolveVipIntroOffer(db, user));
    if (!price || (forMonth && price === 'regular')) return res.status(200).json({ success: true, offer: null });

    const shown = await db.rpc('fn_vip_week_offer_show', { p_user_id: user.id, p_moment: moment, p_price: price });
    if (shown.error) throw shown.error;
    return res.status(200).json({ success: true, offer: shown.data || null });
  } catch (error) {
    try { reportApiError(error, req); } catch (_) { /* telemetry must not shadow the response */ }
    return res.status(503).json({ success: false, error: 'The offer could not be read' });
  }
}
