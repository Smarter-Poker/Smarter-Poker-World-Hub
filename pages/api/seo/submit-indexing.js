/**
 * POST /api/seo/submit-indexing
 * ═══════════════════════════════════════════════════════════════════════════
 * Automated Edge Webhook for Real-Time Search Engine Indexing
 *
 * Receives publish/update signals for poker series, tournament schedules,
 * venues, and public pages. Submits URLs directly to:
 * 1. IndexNow (Bing, Copilot, ChatGPT Search, Yandex, Seznam, Naver)
 * 2. Google Indexing API (URL_UPDATED / URL_DELETED)
 *
 * Security:
 *   Guarded by a Bearer secret: INDEXING_WEBHOOK_SECRET or CRON_SECRET,
 *   compared in constant time. The service-role key is not accepted as a
 *   password (it must never travel in a request to this app). A deployment
 *   (production or preview) always needs the secret; an unauthenticated call
 *   is answered only on a developer machine or in CI, and only as a dry run.
 *   Only smarter.poker URLs are submitted.
 *
 * Body payload:
 *   {
 *     urls: string[] | string,
 *     series_id?: string | number,
 *     venue_id?: string | number,
 *     action?: 'URL_UPDATED' | 'URL_DELETED',
 *     dry_run?: boolean
 *   }
 */
import { submitToIndexNow, submitToGoogleIndexing, SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';
import crypto from 'node:crypto';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';

function presentedSecretIsValid(token) {
  if (!token) return false;
  const secrets = [process.env.INDEXING_WEBHOOK_SECRET, process.env.CRON_SECRET]
    .filter((value) => typeof value === 'string' && value.length > 0);
  // Digests of equal length, so the comparison leaks neither the secret nor
  // its length. Every configured secret is compared; none short-circuits.
  const key = crypto.randomBytes(32);
  const digest = (value) => crypto.createHmac('sha256', key).update(String(value)).digest();
  const presented = digest(token);
  let ok = false;
  for (const secret of secrets) {
    if (crypto.timingSafeEqual(presented, digest(secret))) ok = true;
  }
  return ok;
}

function isDeployedRuntime() {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL_ENV) || Boolean(process.env.VERCEL);
}

function requestedDryRun(rawBody) {
  try {
    const body = typeof rawBody === 'string' ? JSON.parse(rawBody || '{}') : (rawBody || {});
    return body.dry_run === true;
  } catch {
    return false;
  }
}

/** An absolute URL is submitted only when it is on this site. */
function onSiteUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  if (!/^https?:/i.test(value)) return `${SITE_ORIGIN}${value.startsWith('/') ? '' : '/'}${value}`;
  try {
    const parsed = new URL(value);
    return parsed.origin === SITE_ORIGIN ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Authorize caller
  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const isAuthorized = presentedSecretIsValid(token);

  // Without the secret, nothing is sent anywhere: a dry run on a machine that
  // is not a deployment is the only thing answered. Until 2026-12-10 every
  // preview deployment skipped this check entirely, so anyone who could reach
  // a preview URL could spend the Google Indexing quota or send URL_DELETED.
  const dryRunRequested = requestedDryRun(req.body);
  const isLocalDryRun = !isDeployedRuntime() && dryRunRequested;

  if (!isAuthorized && !isLocalDryRun) {
    return res.status(401).json({ error: 'Unauthorized: Valid Bearer Secret Required' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const dryRun = Boolean(body.dry_run);
    const action = body.action === 'URL_DELETED' ? 'URL_DELETED' : 'URL_UPDATED';

    const rawUrls = [];
    if (body.urls) {
      if (Array.isArray(body.urls)) {
        rawUrls.push(...body.urls);
      } else if (typeof body.urls === 'string') {
        rawUrls.push(body.urls);
      }
    }

    if (body.series_id) {
      rawUrls.push(`/hub/series/${encodeURIComponent(String(body.series_id))}`);
    }

    if (body.venue_id) {
      rawUrls.push(`/hub/venues/${encodeURIComponent(String(body.venue_id))}`);
    }

    if (body.article_id) {
      rawUrls.push(`/hub/article?id=${encodeURIComponent(String(body.article_id))}`);
      rawUrls.push('/hub/news');
      rawUrls.push('/hub/news/archive');
    }

    if (body.video_id) {
      const vid = encodeURIComponent(String(body.video_id));
      const slug = body.video_slug ? `/${encodeURIComponent(String(body.video_slug))}` : '';
      rawUrls.push(`/hub/video-library/watch/${vid}${slug}`);
      rawUrls.push('/hub/video-library');
      rawUrls.push('/hub/video-library/archive');
    }

    // Direct event and tournament schedule triggers
    if (body.event_type) {
      const et = String(body.event_type).toLowerCase();
      if (et === 'daily' || et === 'daily-tournaments') {
        rawUrls.push('/hub/daily-tournaments');
      } else if (et === 'weekend' || et === 'this-weekend') {
        rawUrls.push('/hub/tournaments/this-weekend');
      } else if (et === 'calendar' || et === 'events-calendar') {
        rawUrls.push('/hub/events-calendar');
      } else if (et === 'news') {
        rawUrls.push('/hub/news', '/hub/news/archive');
      } else if (et === 'videos') {
        rawUrls.push('/hub/video-library', '/hub/video-library/archive');
      } else if (et === 'archive') {
        rawUrls.push('/hub/news/archive', '/hub/video-library/archive');
      }
    }

    if (body.tournament_updated) {
      rawUrls.push('/hub/daily-tournaments');
      rawUrls.push('/hub/tournaments/this-weekend');
    }

    // Deduplicate and normalize
    const targetUrls = rawUrls
      .map(onSiteUrl)
      .filter(Boolean)
      .filter((u, idx, arr) => arr.indexOf(u) === idx);

    if (targetUrls.length === 0) {
      return res.status(400).json({
        error: 'No valid URLs, series_id, venue_id, or event_type provided for indexing submission',
      });
    }

    // Submit to IndexNow
    const indexNowResult = await submitToIndexNow(targetUrls, { dryRun });

    // Submit to Google Indexing
    const googleResults = [];
    for (const u of targetUrls) {
      const gRes = await submitToGoogleIndexing(u, { type: action, dryRun });
      googleResults.push(gRes);
    }

    return res.status(200).json({
      success: true,
      dry_run: dryRun,
      submitted_count: targetUrls.length,
      urls: targetUrls,
      index_now: indexNowResult,
      google_indexing: googleResults,
    });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({
      error: 'Failed to process indexing webhook',
      detail: err?.message || String(err),
    });
  }
}
