/**
 * GET /api/public/home-games/[slug]/og
 * Dynamic #SMARTERDESIGN 1200x630 OpenGraph SVG card for public Home Games.
 * Privacy invariant: never exposes street addresses, raw coordinates, or invite codes.
 * Cache invariant: private, no-store so privacy/pause changes apply immediately.
 */
import { publishedHomeSchedule, addPublicHomeGameSeatCounts } from '../../../../../src/lib/home-games/publicScheduleServer.mjs';
import { createClient } from '../../../../../src/lib/supabaseServerClient';
import { buildHomeGameOgSvg } from '../../../../../src/lib/home-games/powerPack.mjs';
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
    const { group, events } = publication;
    const [next] = await addPublicHomeGameSeatCounts(sb, events.slice(0, 1));
    const area = [group.city, group.state].filter(Boolean).join(', ') || 'General Area Only';
    const schedule = next ? `${next.scheduled_date} · ${(next.start_time || '19:00').slice(0, 5)} · ${next.timezone || group.timezone}` : 'Contact Host For Upcoming Dates';
    const stakes = [(next?.game_type || group.default_game_type)?.toUpperCase(), next?.stakes || group.default_stakes].filter(Boolean).join(' · ');
    const openSeats = next && !next.rsvp_closed && Number.isInteger(next.max_players) && next.max_players > 0
      ? Math.max(0, next.max_players - next.rsvp_seats)
      : null;
    const svg = buildHomeGameOgSvg({ name: group.name, area, schedule, stakes, openSeats, closed: next?.rsvp_closed });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    return res.status(200).send(svg);
  } catch {
    return res.status(503).end();
  }
}
