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
import { getProvider, enabledProviders } from '../../../src/lib/offerwall/providers.mjs';
import {
  normalizeQuery,
  publicRequestUrl,
  readRawBody,
  rapidoreachPostbackStatus,
  settleWithDatabase,
} from '../../../src/lib/offerwall/settle.mjs';
import { offerIdFromPostback } from '../../../src/lib/offerwall/feed/activity.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';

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

  const result = await settleWithDatabase(supabase, {
    ...event,
    provider: provider.id,
    raw: { query, body, ip },
  }, process.env);

  if (!result.ok && result.status === 'db_error') {
    return sendProviderResult(res, provider, 500, provider.failureBody || 'Temporary failure');
  }

  const activityUser = stableOfferwallUserId(event.userId);
  const offerId = offerIdFromPostback(provider.id, query, body);
  const activityEvent = event.kind === 'reversal' ? 'reversal' : event.kind === 'credit' ? 'credit' : '';
  if (activityUser && offerId && activityEvent && !event.test && result.ok !== false) {
    const { error: activityError } = await supabase.from('offerwall_user_activity').insert({
      user_id: activityUser,
      provider: provider.id,
      offer_id: offerId,
      event: activityEvent,
      transaction_id: event.transactionId,
      diamonds: Math.abs(Math.trunc(result.diamonds || event.diamonds || 0)),
      title: String(query.offer_name || query.campaign_name || query.of_name || '').slice(0, 180),
    });
    if (activityError && !/duplicate|unique/i.test(activityError.message || '')) {
      console.warn('[offerwall] activity write failed', provider.id, activityError.message);
    }
  }

  // RapidoReach retries any non-200. Acknowledge only after the ledger write,
  // including a duplicate, a screenout, and a test callback that must not credit.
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
