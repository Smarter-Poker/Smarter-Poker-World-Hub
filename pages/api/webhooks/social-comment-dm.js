/**
 * GET & POST /api/webhooks/social-comment-dm
 * ============================================================================
 * Official Meta (Instagram & Facebook Graph API) Comment-Keyword -> Auto-DM Webhook
 *
 * When a viewer comments `CLOCK`, `HOME`, `CLUB`, `CHARITY`, `PLAY`, `PARTNER`,
 * or `CAMPUS` on any Smarter.Poker Instagram Reel or Facebook Post/Reel:
 *  1. GET verifies `hub.verify_token` in constant time against
 *     `META_SOCIAL_DM_VERIFY_TOKEN` (falling back strictly to `META_LEADS_VERIFY_TOKEN`).
 *  2. POST verifies `X-Hub-Signature-256` HMAC-SHA256 in constant time against
 *     `META_SOCIAL_DM_APP_SECRET` (or `META_LEADS_APP_SECRET`) - fail-closed 503/401.
 *  3. Deduplicates against `public.growth_comment_dm_receipts` (`comment_id` PK)
 *     so Meta webhook retries never send duplicate DMs.
 *  4. Records an inbound `public.growth_social_leads` entry (`inbound_comment`)
 *     with a unique `?ref=lf_...` attribution code.
 *  5. Dispatches an official Meta Private Reply DM with the tracked `/start/...`
 *     free-tool capture link when `META_SOCIAL_PAGE_ACCESS_TOKEN` is present
 *     (or logs `queued_dry_run` safely while awaiting Page token attachment).
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  verifyMetaHubSignature256,
  verifyMetaWebhookChallenge,
} from '../../../src/lib/meta/leadAdsWebhook.mjs';
import {
  VERTICAL_CONFIG,
  buildPrebuiltAssetPath,
  extractSocialCommentEvents,
  generateRefCode,
  matchCommentKeyword,
  normalizeHandle,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readRawBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export { extractSocialCommentEvents };

async function sendMetaPrivateReply({ platform, commentId, messageText, accessToken }) {
  const endpoint =
    platform === 'instagram'
      ? 'https://graph.facebook.com/v25.0/me/messages'
      : `https://graph.facebook.com/v25.0/${encodeURIComponent(commentId)}/private_replies`;

  const body =
    platform === 'instagram'
      ? {
          recipient: { comment_id: commentId },
          message: { text: messageText },
        }
      : { message: messageText };

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { ok: false, error: `HTTP ${resp.status}: ${errText.slice(0, 220)}` };
  }
  return { ok: true, error: null };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method === 'GET') {
    const verifyToken = String(
      process.env.META_SOCIAL_DM_VERIFY_TOKEN || process.env.META_LEADS_VERIFY_TOKEN || ''
    ).trim();
    const check = verifyMetaWebhookChallenge(req.query, verifyToken);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(check.challenge);
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const secret = String(
    process.env.META_SOCIAL_DM_APP_SECRET || process.env.META_LEADS_APP_SECRET || ''
  ).trim();
  if (!secret) {
    return res.status(503).json({ error: 'Social Comment DM Webhook Is Not Configured.' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return res.status(413).json({ error: 'Payload Too Large.' });
  }

  const sigCheck = verifyMetaHubSignature256(
    rawBody,
    req.headers['x-hub-signature-256'] || '',
    secret
  );
  if (!sigCheck.ok) {
    return res.status(401).json({ error: 'Invalid Meta Webhook Signature.' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON Payload.' });
  }

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable.' });
    }

    const events = extractSocialCommentEvents(payload);
    const pageAccessToken = String(process.env.META_SOCIAL_PAGE_ACCESS_TOKEN || '').trim();
    const siteOrigin = String(process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker').replace(/\/$/, '');
    const results = [];

    for (const ev of events) {
      const match = matchCommentKeyword(ev.text);
      if (!match) continue;

      // Idempotency check
      const { data: existing, error: exErr } = await adm
        .from('growth_comment_dm_receipts')
        .select('comment_id, dm_status')
        .eq('comment_id', ev.commentId)
        .maybeSingle();

      if (!exErr && existing?.comment_id) {
        results.push({ commentId: ev.commentId, status: 'duplicate_skipped' });
        continue;
      }

      const refCode = generateRefCode();
      const cfg = VERTICAL_CONFIG[match.vertical] || VERTICAL_CONFIG.home_games;
      const assetPath = buildPrebuiltAssetPath({ vertical: match.vertical, refCode });
      const dmText = `Here is your 100% free Smarter.Poker setup link (${cfg.offerHookEn}): ${siteOrigin}${assetPath}`;

      let dmStatus = 'queued_dry_run';
      let errorDetail = null;

      if (pageAccessToken) {
        const sendRes = await sendMetaPrivateReply({
          platform: ev.platform,
          commentId: ev.commentId,
          messageText: dmText,
          accessToken: pageAccessToken,
        });
        dmStatus = sendRes.ok ? 'sent' : 'failed';
        errorDetail = sendRes.error;
      }

      const { data: receiptRow, error: recErr } = await adm
        .from('growth_comment_dm_receipts')
        .insert({
          comment_id: ev.commentId,
          platform: ev.platform,
          keyword_matched: match.keyword,
          vertical: match.vertical,
          commenter_id: ev.commenterId,
          commenter_handle: ev.commenterHandle,
          media_id: ev.mediaId,
          ref_code: refCode,
          dm_status: dmStatus,
          error_detail: errorDetail,
        })
        .select('comment_id, dm_status')
        .maybeSingle();

      if (recErr || !receiptRow) {
        results.push({ commentId: ev.commentId, status: 'receipt_error' });
        continue;
      }

      const syntheticPostUrl = `https://www.${ev.platform}.com/comment/${encodeURIComponent(ev.commentId)}`;
      const { data: leadRow, error: leadErr } = await adm
        .from('growth_social_leads')
        .upsert(
          {
            ref_code: refCode,
            vertical: match.vertical,
            language: 'en',
            platform: ev.platform,
            source_kind: 'inbound_comment',
            author_handle: ev.commenterHandle,
            normalized_handle: normalizeHandle(ev.commenterHandle),
            post_url: syntheticPostUrl,
            raw_text: ev.text.slice(0, 1000),
            quote_wish: [ev.text.slice(0, 200)],
            why_fit: `Inbound ${ev.platform} keyword trigger: ${match.keyword}`,
            whale_score: cfg.baseWhaleScore,
            lead_tier: cfg.defaultTier,
            outreach_message: dmText,
            prebuilt_asset_path: assetPath,
            status: dmStatus === 'sent' ? 'messaged' : 'found',
            messaged_at: dmStatus === 'sent' ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'platform,normalized_handle,post_url' }
        )
        .select('id')
        .maybeSingle();
      if (leadErr) void leadRow;

      results.push({ commentId: ev.commentId, keyword: match.keyword, vertical: match.vertical, status: dmStatus });
    }

    return res.status(200).json({ ok: true, processed: results.length, results });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
