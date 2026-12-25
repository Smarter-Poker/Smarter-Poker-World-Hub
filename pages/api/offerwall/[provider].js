/**
 * Offerwall postbacks.
 * GET or POST /api/offerwall/:provider
 *
 * Each provider verifies its own signature or IP allowlist, then
 * fn_offerwall_settle credits or reverses diamonds once per transaction.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { clientIp, ipAllowed } from '../../../src/lib/offerwall/crypto.mjs';
import { getProvider, enabledProviders, stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import {
  normalizeQuery,
  publicRequestUrl,
  readRawBody,
  rapidoreachPostbackStatus,
  settleWithDatabase,
} from '../../../src/lib/offerwall/settle.mjs';
import { reportHeldConversion, reportSettlement, reportStreakBonusFailure } from '../../../src/lib/offerwall/settlementAlert.mjs';
import {
  activityDiamonds,
  activityEventFromSettle,
  offerIdFromPostback,
  recordOfferwallActivity,
} from '../../../src/lib/offerwall/activity.mjs';

import { catalogOfferIdFor } from '../../../src/lib/offerwall/listedTerms.mjs';
import { payStreakBonuses } from '../../../src/lib/offerwall/streakBonus.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

function sendProviderResult(res, provider, status, body) {
  res.status(status);
  if (provider?.successBody) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.send(body ?? provider.successBody);
  }
  return res.end();
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).send('Method not allowed');
  }

  const provider = getProvider(String(req.query.provider || ''));
  if (!provider) return res.status(404).send('Unknown provider');

  const enabled = enabledProviders(process.env).some((item) => item.id === provider.id);
  if (!enabled) return res.status(503).send('Provider is not configured');

  let rawBody = '';
  let body = null;
  if (req.method === 'POST') {
    rawBody = await readRawBody(req);
    const contentType = String(req.headers['content-type'] || '');
    if (contentType.includes('application/json')) {
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        return res.status(400).send('Invalid JSON');
      }
    } else if (contentType.includes('application/x-www-form-urlencoded')) {
      body = Object.fromEntries(new URLSearchParams(rawBody));
    }
  }

  const query = normalizeQuery({ ...req.query, ...(body && !body.data ? body : {}) });
  delete query.provider;
  const ip = clientIp(req);
  const requestUrl = publicRequestUrl(req);

  let event;
  try {
    event = provider.parse({
      query,
      body,
      rawBody,
      headers: req.headers,
      env: process.env,
      requestUrl,
      ip,
    });
  } catch (error) {
    console.warn('[offerwall] parse failed', provider.id, error?.message || error);
    return sendProviderResult(res, provider, 400, provider.failureBody || 'Invalid postback');
  }

  if (event.ipAllowlist && !ipAllowed(ip, event.ipAllowlist)) {
    return sendProviderResult(res, provider, 403, provider.failureBody || 'Forbidden');
  }
  if (!event.verified) {
    return sendProviderResult(res, provider, 403, provider.failureBody || 'Invalid signature');
  }
  if (!event.transactionId) {
    return sendProviderResult(res, provider, 400, provider.failureBody || 'Missing transaction');
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/postback'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  // A held conversion is recorded once per player and offer, and only for an
  // offer that player really opened. It never credits.
  if (event.held) {
    const heldUserId = stableOfferwallUserId(event.userId);
    const { data: opened, error: openedError } = await supabase
      .from('offerwall_user_activity')
      .select('id')
      .eq('user_id', heldUserId)
      .eq('provider', provider.id)
      .eq('offer_id', String(event.offerId || ''))
      .in('event', ['start', 'click'])
      .limit(1);
    if (openedError) return sendProviderResult(res, provider, 500, provider.failureBody || 'Temporary failure');
    if (!opened?.length) return sendProviderResult(res, provider, 403, provider.failureBody || 'Forbidden');
    event = { ...event, transactionId: `held:${event.offerId}:${heldUserId}` };
  }

  // Offerwall.GG calls back with the ad network's offer id. Everything stored
  // here uses the id the catalog and the player's start use.
  if (provider.id === 'offerwallgg' && event.offerId) {
    event = { ...event, offerId: await catalogOfferIdFor(supabase, { provider: provider.id, offerId: event.offerId }) };
  }

  const result = await settleWithDatabase(supabase, {
    ...event,
    provider: provider.id,
    raw: { query, body, ip, listedDiamonds: event.listedDiamonds },
  }, process.env);
  await reportSettlement({ ...event, provider: provider.id }, result);
  if (event.held && result?.ok && !result.duplicate) {
    await reportHeldConversion({ ...event, provider: provider.id });
  }

  if (!result.ok && result.status === 'db_error') {
    return sendProviderResult(res, provider, 500, provider.failureBody || 'Temporary failure');
  }

  const activityEvent = activityEventFromSettle(event, result);
  const activityUserId = stableOfferwallUserId(event.userId);
  if (activityEvent && activityUserId) {
    await recordOfferwallActivity(supabase, {
      userId: activityUserId,
      provider: provider.id,
      offerId: (provider.id === 'offerwallgg' && event.offerId)
        || offerIdFromPostback(provider.id, query, body, event.offerId || event.transactionId),
      event: activityEvent,
      transactionId: event.transactionId,
      diamonds: activityDiamonds(event, result),
      title: query.offer_name || query.of_name || query.campaign_name || '',
    });
  }

  // A repeat of a paid conversion is checked too, so an award that failed is
  // paid the next time the partner calls.
  if (event.kind === 'credit' && activityUserId && ['credited', 'duplicate'].includes(result.status)) {
    try {
      await payStreakBonuses(supabase, { userId: activityUserId });
    } catch (error) {
      await reportStreakBonusFailure({ provider: provider.id, transactionId: event.transactionId, userId: activityUserId }, error);
    }
  }

  // RapidoReach retries any non-200. Acknowledge only after the ledger write,
  // including a duplicate, a screened-out consolation, and a test callback
  // that must not credit.
  if (provider.id === 'rapidoreach') {
    const status = rapidoreachPostbackStatus(result);
    if (status !== 200) {
      return sendProviderResult(res, provider, status, provider.failureBody || 'Callback was not processed');
    }
  }

  // Other providers acknowledge unknown users and duplicates so they stop retrying.
  // Unknown users are not credited.
  return sendProviderResult(res, provider, 200, provider.successBody);
}
