/**
 * POST /api/analytics/invite-funnel
 *
 * Public, rate-limited, strictly zero-PII ad-creative funnel telemetry endpoint
 * for club invite links (e.g. /i/ZG9YGMZ -> /auth/signup -> Step 2 -> Club Join).
 * Records anonymous funnel counts grouped by invite_code, step, provider, and
 * utm_campaign / utm_content so /admin/signup-health can rank ad creatives by
 * finished accounts and joined players rather than empty clickers.
 */
import { createHash } from 'node:crypto';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { isInviteCode, normalizeInviteCode } from '../../../src/lib/clubInvite';
import {
  getMetaServiceSupabase,
  readMetaCookiesFromRequest,
} from '../../../src/lib/meta/capiServer.mjs';
import { encodeFunnelBrowserSessionHash } from '../../../src/lib/acquisition/metaLeadPipelineSummary.mjs';
import { isProductionRuntime } from '../../../src/lib/isProductionRuntime.mjs';

const ALLOWED_STEPS = new Set([
  'click',
  'view_step1',
  'oauth_tap',
  'step2_reached',
  'signup_completed',
  'club_joined',
  'first_hand',
  'oauth_blocked_iab',
  'oauth_cancelled',
  'oauth_error',
  'email_error',
  'step2_error',
  'route_b_match',
  'route_b_miss',
  'typo_autofix',
]);

const ALLOWED_PROVIDERS = new Set(['google', 'facebook', 'email', 'apple', 'other']);

const SYNTHETIC_UA_RE = /(headlesschrome|playwright|puppeteer|phantomjs|selenium|webdriver|curl\/|wget\/|python-requests|python-urllib|node-fetch|undici|facebookexternalhit|facebot|meta-externalagent|slackbot|discordbot|whatsapp|telegrambot|twitterbot|linkedinbot|bingbot|googlebot|duckduckbot|bytespider|ahrefsbot|semrushbot|uptime|datadog|pingdom|statuscake)/i;

export function isSyntheticFunnelUserAgent(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent.trim() : '';
  if (!ua) return false;
  return SYNTHETIC_UA_RE.test(ua);
}

function cleanTag(raw, max = 120) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^A-Za-z0-9._:@/-]/g, '').slice(0, max);
  return cleaned || null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  // A beacon the page never waits on, counted by address: a room signing up from
  // one invite is sampled past the cap, never refused (RATELIMIT-SAMPLED-1).
  if (!applyRateLimit(req, res, { ...LIMITS.write, sampled: true })) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const code = normalizeInviteCode(body.inviteCode);
  const step = typeof body.step === 'string' ? body.step.trim() : '';
  if (!code || !isInviteCode(code) || !ALLOWED_STEPS.has(step)) {
    return res.status(400).json({ ok: false, error: 'Invalid invite funnel payload.' });
  }

  const rawProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
  const provider = ALLOWED_PROVIDERS.has(rawProvider) ? rawProvider : null;
  const { attr } = readMetaCookiesFromRequest(req);
  const utmSource = cleanTag(body.utmSource, 64) || cleanTag(attr?.utmSource, 64);
  const utmMedium = cleanTag(body.utmMedium, 64) || cleanTag(attr?.utmMedium, 64);
  const utmCampaign = cleanTag(body.utmCampaign, 120) || cleanTag(attr?.utmCampaign, 120);
  const utmContent = cleanTag(body.utmContent, 120) || cleanTag(attr?.utmContent, 120);
  const rawSession = typeof body.sessionKey === 'string' ? body.sessionKey.trim().slice(0, 80) : '';
  const rawHash = rawSession
    ? createHash('sha256').update(rawSession).digest('hex').slice(0, 24)
    : null;
  const sessionHash = encodeFunnelBrowserSessionHash(req.headers['user-agent'], rawHash);

  // Filter out headless test harnesses, link-preview scrapers, and synthetic
  // probes so conversion rates reflect real human visitors only.
  if (isSyntheticFunnelUserAgent(req.headers['user-agent'])) {
    return res.status(200).json({ ok: true, recorded: false });
  }

  // Only the production site keeps funnel events. CI builds and preview
  // deployments hold the same database key, so their browser tests were being
  // counted as invite clicks. They get the answer a server with no database
  // already gives.
  const supabase = isProductionRuntime(process.env) ? getMetaServiceSupabase() : null;
  if (!supabase) {
    return res.status(200).json({ ok: true, recorded: false });
  }

  try {
    const { error } = await supabase.from('club_invite_funnel_events').insert({
      invite_code: code,
      step,
      provider,
      utm_source: utmSource,
      utm_medium: utmMedium,
      utm_campaign: utmCampaign,
      utm_content: utmContent,
      session_hash: sessionHash,
    });
    if (error) return res.status(200).json({ ok: true, recorded: false });
    return res.status(200).json({ ok: true, recorded: true });
  } catch {
    return res.status(200).json({ ok: true, recorded: false });
  }
}
