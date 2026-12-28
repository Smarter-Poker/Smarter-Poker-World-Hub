/**
 * GET /api/public/home-games/[slug]/og
 * Dynamic #SMARTERDESIGN 1200x630 OpenGraph SVG card for public Home Games.
 * Privacy invariant: never exposes street addresses, raw coordinates, or invite codes.
 * Cache invariant: private, no-store so privacy/pause changes apply immediately.
 */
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
    const { data: page, error: pageError } = await sb
      .from('social_pages')
      .select('id, name, slug, is_public, metadata, linked_entity_id')
      .eq('slug', slug)
      .eq('page_type', 'home_game')
      .maybeSingle();

    if (pageError) return res.status(503).end();
    if (!page || page.is_public === false || page.metadata?.home_listing?.paused) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).end();
    }

    const { data: group, error: groupError } = await sb
      .from('commander_home_groups')
      .select('id, name, city, state, is_private, is_active, default_game_type, default_stakes, max_players')
      .eq('id', page.linked_entity_id)
      .maybeSingle();

    if (groupError) return res.status(503).end();
    if (!group || group.is_private || group.is_active === false) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).end();
    }

    const { data: nextGames } = await sb
      .from('commander_home_games')
      .select('title, scheduled_date, start_time, max_players, rsvp_yes')
      .eq('group_id', group.id)
      .in('status', ['scheduled', 'confirmed'])
      .gte('scheduled_date', new Date().toISOString().slice(0, 10))
      .order('scheduled_date', { ascending: true })
      .limit(1);

    const next = Array.isArray(nextGames) ? nextGames[0] : null;
    const area = [group.city, group.state].filter(Boolean).join(', ') || 'General Area Only';
    const schedule = next ? `${next.scheduled_date} · ${String(next.start_time || '').slice(0, 5)}` : 'Upcoming Dates Announced Soon';
    const stakes = [group.default_game_type?.toUpperCase(), group.default_stakes].filter(Boolean).join(' · ') || 'Friendly Home Game';
    const openSeats = next && Number.isInteger(next.max_players)
      ? Math.max(0, next.max_players - (Number(next.rsvp_yes) || 0))
      : null;

    const svg = buildHomeGameOgSvg({ name: group.name || page.name, area, schedule, stakes, openSeats });
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    return res.status(200).send(svg);
  } catch {
    return res.status(503).end();
  }
}
