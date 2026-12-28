/**
 * GET /api/public/home-games/[slug]/calendar.ics
 * Subscribable RFC 5545 webcal:// calendar feed for a public Home Game group.
 * Privacy invariant: general city/state only; never exposes street address or private groups.
 * Cache invariant: private, no-store so privacy/pause changes apply immediately.
 */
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
      .select('id, name, city, state, is_private, is_active')
      .eq('id', page.linked_entity_id)
      .maybeSingle();

    if (groupError) return res.status(503).end();
    if (!group || group.is_private || group.is_active === false) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).end();
    }

    const { data: events, error: eventsError } = await sb
      .from('commander_home_games')
      .select('id, title, scheduled_date, start_time, status, game_type, stakes')
      .eq('group_id', group.id)
      .in('status', ['scheduled', 'confirmed'])
      .gte('scheduled_date', new Date().toISOString().slice(0, 10))
      .order('scheduled_date', { ascending: true })
      .limit(25);

    if (eventsError) return res.status(503).end();

    const ics = buildGroupCalendarFeed({
      group: { id: group.id, slug: page.slug, name: group.name || page.name, city: group.city, state: group.state },
      events: events || [],
    });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${slug.replace(/[^a-z0-9-_]/gi, '') || 'home-game'}.ics"`);
    return res.status(200).send(ics);
  } catch {
    return res.status(503).end();
  }
}
