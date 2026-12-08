// Batch link-preview endpoint — collapses N individual /api/link-preview
// alert on pages like /hub/social-media that render many link-cards at once.
//
// POST /api/link-preview/batch
// Body: { urls: string[] }          (max 20 per request)
// Response: { results: Record<string, LinkPreviewResult | null> }
//
// Each value is identical to what the single GET endpoint returns, or null
// if the URL is blocked/invalid. The key is the original URL string.

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { applyCors } = require('../../../src/lib/cors');
import { previewUrlShape } from '../../../src/lib/security/linkPreviewFetch.mjs';

// A cheap shape check only (scheme, credentials, port, length). The single
// endpoint this route delegates to makes the real decision on resolved
// addresses and on every redirect hop.
const MAX_BATCH = 20;

export default async function handler(req, res) {
  if (!applyCors(req, res, { methods: 'POST', headers: 'Content-Type, Authorization' })) return;
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { urls } = req.body || {};
  if (!Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ error: 'Body must be { urls: string[] }' });
  }
  if (urls.length > MAX_BATCH) {
    return res.status(400).json({ error: `Batch limited to ${MAX_BATCH} URLs` });
  }

  // Deduplicate and validate input
  const unique = [...new Set(urls.filter((u) => typeof u === 'string' && u.trim()))];

  // Base URL for internal calls (Vercel sets this automatically in production)
  const baseUrl =
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

  // Fetch all previews in parallel, delegating to the single-URL endpoint
  // so all caching, SSRF, and fallback logic is reused without duplication.
  const results = await Promise.all(
    unique.map(async (url) => {
      if (!previewUrlShape(url)) return [url, null];
      try {
        const singleRes = await fetch(
          `${baseUrl}/api/link-preview?url=${encodeURIComponent(url)}&preview=story-image-v4`,
          { headers: { 'x-internal-batch': '1' } }
        );
        if (!singleRes.ok) return [url, null];
        const data = await singleRes.json();
        return [url, data];
      } catch {
        return [url, null];
      }
    })
  );

  // CDN-cache the batch response for 24h (same policy as the single endpoint)
  res.setHeader(
    'Cache-Control',
    'public, s-maxage=86400, max-age=3600, stale-while-revalidate=86400'
  );

  return res.status(200).json({
    results: Object.fromEntries(results),
  });
}
