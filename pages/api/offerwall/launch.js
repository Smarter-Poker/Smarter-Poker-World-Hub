/**
 * GET /api/offerwall/launch?provider=<id>&offerId=<id>&u=<encodedClickUrl>[&mode=json]
 *
 * First-party Earn Diamonds launch & store-install handoff endpoint:
 *   1. Authenticates the player (Bearer JWT, Supabase session cookie, or
 *      verified user UUID embedded in `u` on an allowed partner click host).
 *   2. Checks `offerwall_ledger` for chargeback abuse (`>= 3` confirmed
 *      `reversed` rows) while keeping honest players 100% uncapped. A ledger
 *      that cannot be read answers 503 `ledger_unreadable`, never "zero".
 *   3. Refuses a one-time task that a linked account of the same person already
 *      finished (samePerson.mjs). A check that cannot be read never refuses.
 *   4. Refuses a task the partner no longer lists (410 task_ended) or states is
 *      closed in the player's country (taskStanding.mjs). Not knowing never refuses.
 *   5. Walks up to 5 HTTP 301/302/303/307/308 hops (`redirect: 'manual'`,
 *      3.5s budget, forwarding client `User-Agent` and `X-Forwarded-For` for
 *      partner MMP attribution):
 *        - If any hop lands on an allowed App Store / Google Play URL,
 *          returns `{ mode: 'store', storeUrl }` (JSON mode) or 302 redirects
 *          to the store URL.
 *        - If the final hop is a web URL, inspects `X-Frame-Options` /
 *          `Content-Security-Policy` (`frame-ancestors`) and returns
 *          `{ mode: 'frame', frameUrl, frameBlocked }` in JSON mode.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { recordOfferwallActivity } from '../../../src/lib/offerwall/activity.mjs';
import {
  buildClickReceipt,
  clearSharedFeedCaches,
  detectDeviceOs,
  LAUNCH_FAILED_REASON,
  newClickId,
  quarantineOffer,
} from '../../../src/lib/offerwall/feedIntelligence.mjs';
import { clearOfferFeedCache, stampCatalogRowClickUrl } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import { clientIp } from '../../../src/lib/offerwall/crypto.mjs';
import { clickUrlCarriesUserId } from '../../../src/lib/offerwall/adapters/contract.mjs';
import { offeryRestoreUserId } from '../../../src/lib/offerwall/adapters/offery.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import {
  allowedStoreUrl,
  inspectOfferLaunch,
  isAllowedPartnerClickHost,
  isSafePublicHttpUrl,
  isSurveyLink,
  launchVerdict,
  frameStaysEmpty,
  opensInTab,
} from '../../../src/lib/offerwall/launchInspect.mjs';
import { noteLaunchFailed, noteLaunchWorked } from '../../../src/lib/offerwall/launchFailures.mjs';
import { linkedAccountFinished } from '../../../src/lib/offerwall/samePerson.mjs';
import { CLOSED_HERE, TASK_ENDED, taskStanding } from '../../../src/lib/offerwall/taskStanding.mjs';
import { rawOfferId } from '../../../src/lib/offerwall/listedTerms.mjs';
import { reportLedgerUnreadable } from '../../../src/lib/offerwall/ledgerReadAlert.mjs';
import { refuseOfferLaunch } from '../../../src/lib/offerwall/offerLaunchGate.mjs';
import { evaluateMicroTaskFraud, startBlockedResponse } from '../../../src/lib/offerwall/fraudGate.mjs';

export const CHARGEBACK_REVERSAL_LIMIT = 3;

function firstParam(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value || '').trim();
}

function wantsJsonResponse(req) {
  const mode = firstParam(req?.query?.mode).toLowerCase();
  if (mode === 'json') return true;
  const accept = String(req?.headers?.accept || '').toLowerCase();
  return accept.includes('application/json');
}

function extractAccessTokenFromCookieHeader(cookieHeader) {
  const raw = String(cookieHeader || '').trim();
  if (!raw) return '';
  const pairs = raw.split(';');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    if (
      name !== 'smarter-poker-auth'
      && !(name.startsWith('sb-') && name.includes('-auth-token'))
    ) {
      continue;
    }
    let val = pair.slice(eq + 1).trim();
    try {
      val = decodeURIComponent(val);
    } catch {
      // Keep raw value if percent decoding fails.
    }
    if (val.startsWith('base64-')) {
      try {
        val = Buffer.from(val.slice(7), 'base64').toString('utf8');
      } catch {
        continue;
      }
    }
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed.access_token === 'string' && parsed.access_token.length >= 20) {
        return parsed.access_token;
      }
      if (Array.isArray(parsed) && typeof parsed[0] === 'string' && parsed[0].length >= 20) {
        return parsed[0];
      }
    } catch {
      if (val.split('.').length === 3 && val.length >= 40) return val;
    }
  }
  return '';
}

export function extractAttributedUserUuidFromPartnerUrl(rawUrl, extraHosts = []) {
  const text = String(rawUrl || '').trim();
  if (!text) return '';
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:' || !isAllowedPartnerClickHost(parsed.hostname, extraHosts)) {
    return '';
  }

  const paramKeys = ['userId', 'user_id', 'user', 'uid', 'aff_sub4', 'ml_sub1', 'ext_user_id', 'sid'];
  for (const key of paramKeys) {
    const val = String(parsed.searchParams.get(key) || '').trim();
    if (!val) continue;
    const head = val.split('.')[0];
    const direct = stableOfferwallUserId(head);
    if (direct) return direct;
    const restored = stableOfferwallUserId(offeryRestoreUserId(head));
    if (restored) return restored;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    const direct = stableOfferwallUserId(seg);
    if (direct) return direct;
    const restored = stableOfferwallUserId(offeryRestoreUserId(seg));
    if (restored) return restored;
  }
  return '';
}

async function resolveExtraCatalogClickHosts(supabase, provider, offerId) {
  if (!supabase || typeof supabase.from !== 'function' || !provider || !offerId) return [];
  const cleanOfferId = rawOfferId(provider, offerId);
  const catalogId = `${provider}:${cleanOfferId}`;
  try {
    const { data, error } = await supabase
      .from('micro_task_offers')
      .select('tracking_url, status')
      .eq('id', catalogId)
      .maybeSingle();
    if (error || !data?.tracking_url) return [];
    const status = String(data.status || '').toLowerCase();
    if (status && !['live', 'featured', 'probation'].includes(status)) return [];
    const sampleUrl = String(data.tracking_url).replace(/\[[A-Z0-9_]+\]|\{[A-Za-z0-9_]+\}/g, 'sample');
    if (!isSafePublicHttpUrl(sampleUrl)) return [];
    const parsed = new URL(sampleUrl);
    if (parsed.protocol !== 'https:') return [];
    return [parsed.hostname.toLowerCase()];
  } catch {
    return [];
  }
}

async function authenticateLaunchCaller(req, supabase, clickUrl, extraHosts = [], { allowAttributedUrl = true } = {}) {
  const authHeader = String(req?.headers?.authorization || '').trim();
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token) return { userId: '', source: 'bearer_empty' };
    const { data, error } = await supabase.auth.getUser(token);
    const id = !error && data?.user?.id ? stableOfferwallUserId(data.user.id) : '';
    return { userId: id, source: 'bearer' };
  }

  const cookieToken = extractAccessTokenFromCookieHeader(req?.headers?.cookie);
  if (cookieToken) {
    const { data, error } = await supabase.auth.getUser(cookieToken);
    const id = !error && data?.user?.id ? stableOfferwallUserId(data.user.id) : '';
    if (id) return { userId: id, source: 'cookie' };
  }

  if (!allowAttributedUrl) {
    return { userId: '', source: 'none' };
  }

  const embeddedUid = extractAttributedUserUuidFromPartnerUrl(clickUrl, extraHosts);
  if (embeddedUid && typeof supabase?.from === 'function') {
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', embeddedUid)
      .maybeSingle();
    if (!profileErr && profile?.id && stableOfferwallUserId(profile.id) === embeddedUid) {
      return { userId: embeddedUid, source: 'attributed_url' };
    }
  }

  return { userId: '', source: 'none' };
}

/**
 * May this launch say something about the task for everybody? Only a signed-in
 * player opening the very link we built for that task: any other address on a
 * partner's host could answer 404, and hid the task from every player.
 */
async function isOurLink(supabase, { auth, provider, offerId, clickUrl }) {
  if (!['bearer', 'cookie'].includes(auth.source) || !provider || !offerId) return false;
  const id = `${provider}:${rawOfferId(provider, offerId)}`;
  const { data, error } = await supabase
    .from('micro_task_offers')
    .select('id, provider, offer_id, tracking_url')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return false;
  const ours = stampCatalogRowClickUrl(data, { userId: auth.userId, env: process.env, issuedUrl: clickUrl });
  return Boolean(ours) && new URL(ours).href === new URL(clickUrl).href;
}

// null means the ledger could not be read, which is not the same as zero.
async function countConfirmedReversals(supabase, userId) {
  const { data, error } = await supabase
    .from('offerwall_ledger')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'reversed')
    // The credit it took back is reversed too, and that is the same payment.
    .eq('kind', 'reversal')
    .limit(CHARGEBACK_REVERSAL_LIMIT);
  if (error || !Array.isArray(data)) {
    try {
      await reportLedgerUnreadable(error, 'offerwall/launch');
    } catch (alertError) {
      console.error('[offerwall/launch] ledger alert was not recorded:', alertError?.message || alertError);
    }
    return null;
  }
  return data.length;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const provider = firstParam(req.query?.provider).toLowerCase();
  const offerId = firstParam(req.query?.offerId || req.query?.offer_id);
  const clickUrl = firstParam(req.query?.u);
  const jsonMode = wantsJsonResponse(req);

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (!clickUrl) {
    return res.status(400).json({ error: 'Missing Launch Target URL' });
  }

  let parsedClickUrl = null;
  const directStore = allowedStoreUrl(clickUrl);
  if (!directStore) {
    try {
      parsedClickUrl = new URL(clickUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid Launch Target URL' });
    }
    if (parsedClickUrl.protocol !== 'https:') {
      return res.status(403).json({ error: 'Unapproved Partner Click Host' });
    }
  }

  let supabase;
  try {
    supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('offerwall/launch'),
    );
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  let extraHosts = [];
  if (!directStore && parsedClickUrl) {
    if (!isAllowedPartnerClickHost(parsedClickUrl.hostname)) {
      extraHosts = await resolveExtraCatalogClickHosts(supabase, provider, offerId);
      if (!isAllowedPartnerClickHost(parsedClickUrl.hostname, extraHosts)) {
        return res.status(403).json({ error: 'Unapproved Partner Click Host' });
      }
    }
  }

  const auth = await authenticateLaunchCaller(req, supabase, clickUrl, extraHosts, {
    allowAttributedUrl: !jsonMode,
  });
  if (!auth.userId) {
    return res.status(401).json({ error: 'Auth required' });
  }

  if (!directStore && !clickUrlCarriesUserId(clickUrl, auth.userId)) {
    return res.status(403).json({ error: 'Click URL Does Not Match Signed-In Account' });
  }

  const country = String(req.headers?.['x-vercel-ip-country'] || '').trim().toUpperCase();
  const [reversals, finishedElsewhere, standing] = await Promise.all([
    countConfirmedReversals(supabase, auth.userId),
    linkedAccountFinished(supabase, { userId: auth.userId, provider, offerId }),
    taskStanding(supabase, { provider, offerId, country, review: (row) => {
      const expected = stampCatalogRowClickUrl(row, { userId: auth.userId, env: process.env, issuedUrl: clickUrl });
      return Boolean(expected) && expected === clickUrl;
    } }),
  ]);
  if (reversals === null) {
    return res.status(503).json({
      error: 'We Could Not Check Your Offer History. Please Try Again In A Moment.',
      code: 'ledger_unreadable',
    });
  }
  if (reversals >= CHARGEBACK_REVERSAL_LIMIT) {
    const verifiedSession = auth.source === 'bearer' || auth.source === 'cookie';
    return res.status(403).json({
      error: 'Offer Launch Restricted Due To Multiple Chargeback Reversals.',
      code: 'chargeback_restricted',
      ...(verifiedSession ? { reversals } : {}),
    });
  }

  if (finishedElsewhere) {
    return res.status(403).json({
      ok: false,
      code: 'finished_on_linked_account',
      error: 'Another Account Of Yours Was Already Paid For This Task. Each Person Can Do It Once.',
    });
  }

  if (standing === 'ended') return res.status(410).json(TASK_ENDED);
  if (standing === 'closed_here') return res.status(403).json(CLOSED_HERE);

  const blocked = await refuseOfferLaunch(supabase, req, { userId: auth.userId, provider, offerId });
  if (blocked) return res.status(blocked.status).json(blocked.body);

  const fraud = await evaluateMicroTaskFraud(supabase, {
    userId: auth.userId,
    req,
    stage: 'launch',
    provider,
    offerId,
  });
  if (fraud.action === 'block_start') {
    return res.status(403).json(startBlockedResponse(fraud));
  }

  const survey = isSurveyLink({ provider, offerId });
  const inspected = survey ? { mode: 'frame', frameBlocked: true, hops: 0 } : await inspectOfferLaunch({
    clickUrl,
    clientIpAddr: clientIp(req),
    clientUserAgent: String(req.headers?.['user-agent'] || '').trim(),
    budgetMs: 3500,
    maxHops: 5,
  });

  if (inspected.mode === 'invalid') {
    return res.status(400).json({ error: inspected.error || 'Invalid Launch Target URL' });
  }

  const verdict = launchVerdict(inspected);
  const evidence = ['dead', 'failing'].includes(verdict)
    && await isOurLink(supabase, { auth, provider, offerId, clickUrl }).catch(() => false);
  if (verdict === 'dead' && provider && offerId) {
    // The page is gone: hidden from everybody until the link answers again.
    if (evidence) {
      await quarantineOffer(supabase, { provider, offerId, reason: LAUNCH_FAILED_REASON });
      clearSharedFeedCaches();
      clearOfferFeedCache();
    }
    return res.status(410).json(TASK_ENDED);
  }
  if (verdict === 'failing') {
    if (evidence) await noteLaunchFailed(supabase, { provider, offerId, userId: auth.userId });
    return res.status(503).json({
      ok: false,
      code: 'partner_not_answering',
      error: 'This Partner Is Not Answering Right Now. Please Try Again In A Few Minutes.',
    });
  }

  // Click id attribution receipt: click_id and device_os ride in transaction_id, launched_at is the row time.
  const clickId = newClickId();
  const opens = inspected.mode === 'store' ? 'store' : opensInTab(inspected) ? 'tab' : 'frame';
  if (provider && offerId) {
    await Promise.all([
      recordOfferwallActivity(supabase, {
        userId: auth.userId,
        provider,
        offerId: rawOfferId(provider, offerId),
        event: 'click',
        transactionId: buildClickReceipt({ clickId, deviceOs: detectDeviceOs(req.headers?.['user-agent']), opens }),
      }),
      verdict === 'answers' && noteLaunchWorked(supabase, { provider, offerId }),
    ]);
  }

  if (inspected.mode === 'store' && inspected.storeUrl) {
    if (jsonMode) {
      return res.status(200).json({
        ok: true,
        clickId,
        mode: 'store',
        storeUrl: inspected.storeUrl,
        outboundPath: `/api/offerwall/out?u=${encodeURIComponent(inspected.storeUrl)}`,
        hops: inspected.hops || 0,
      });
    }
    res.writeHead(302, { Location: inspected.storeUrl });
    return res.end();
  }

  if (jsonMode) {
    return res.status(200).json({
      ok: true,
      clickId,
      mode: 'frame',
      frameUrl: clickUrl,
      frameBlocked: frameStaysEmpty(inspected),
      ...(opens === 'tab' ? { openIn: 'tab', tabUrl: clickUrl } : { openIn: 'frame' }),
      hops: inspected.hops || 0,
    });
  }

  const offerRef = provider && offerId
    ? `${provider}:${rawOfferId(provider, offerId)}`
    : offerId;
  const fallbackLocation = offerRef
    ? `/hub/smarter-rewards?offer=${encodeURIComponent(offerRef)}`
    : '/hub/smarter-rewards';
  res.writeHead(302, { Location: fallbackLocation });
  return res.end();
}
