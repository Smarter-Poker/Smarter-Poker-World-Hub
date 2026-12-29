/**
 * GET /api/public/home-games/[slug]/calendar.ics
 * Subscribable RFC 5545 webcal:// calendar feed for a public Home Game group.
 * Privacy invariant: general city/state only; never exposes street address or private groups.
 * Cache invariant: private, no-store so privacy/pause changes apply immediately.
 */
import { publishedHomeSchedule } from '../../../../../src/lib/home-games/publicScheduleServer.mjs';
import { createClient } from '../../../../../src/lib/supabaseServerClient';
import { buildGroupCalendarFeed } from '../../../../../src/lib/home-games/powerPack.mjs';
import { applyRateLimit, LIMITS } from '../../../../../src/lib/apiRateLimit';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  const slug = String(req.query.slug || '').trim();
  if (!slug || slug.length > 120) return res.status(400).end();

  try {
    const sb = createClient();
    const publication = await publishedHomeSchedule(sb, slug);
    if (!publication) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).end();
    }
    const ics = buildGroupCalendarFeed(publication);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${slug.replace(/[^a-z0-9-_]/gi, '') || 'home-game'}.ics"`);
    return res.status(200).send(ics);
  } catch {
    return res.status(503).end();
  }
}
