import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
/**
 * GET /api/games/[slug]
 * Returns game data from game_registry table
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getGameById } from '../../../src/data/TRAINING_LIBRARY';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('games/[slug]');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  // A public read with no limit at all until 2026-12-10 (WH-E2).
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
      const { slug } = req.query;

      if (!slug) {
          return res.status(400).json({ error: 'Missing slug parameter' });
      }

      try {
          const { data: game, error } = await getSupabase()
              .from('game_registry')
              .select('*')
              .eq('slug', slug)
              .maybeSingle();

          if (error || !game) {
              // Try by ID as fallback. game_registry.id is a uuid, so only a
              // uuid is looked up by id: a slug such as `cash-3` reached
              // Postgres as 22P02 on every miss (2026-11-26).
              const { data: gameById } = UUID_PATTERN.test(String(slug))
                  ? await getSupabase()
                      .from('game_registry')
                      .select('*')
                      .eq('id', slug)
                      .maybeSingle()
                  : { data: null };

              if (!gameById) {
                  // 2026-07-19 AUDIT FIX (E2E defect D6): the 107 training games
                  // live in TRAINING_LIBRARY, not the game_registry table — every
                  // LevelSelector load 404'd here. Serve the library entry in the
                  // same shape LevelSelector expects.
                  const libraryGame = getGameById(slug);
                  if (libraryGame) {
                      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
                      return res.status(200).json({
                          id: libraryGame.id,
                          title: libraryGame.name,
                          slug: libraryGame.id,
                          category: libraryGame.category,
                          engine_type: libraryGame.tags?.includes('gto')
                              ? 'PIO'
                              : libraryGame.category === 'PSYCHOLOGY'
                                ? 'SCENARIO'
                                : 'PIO',
                          source: 'training_library',
                      });
                  }
                  return res.status(404).json({ error: 'Game not found', slug });
              }

              res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
              return res.status(200).json(gameById);
          }

          res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
          return res.status(200).json(game);

      } catch (err) {
          if (sendServiceKeyMissing(res, err)) return;
          console.warn('Error fetching game:', err);
          return res.status(500).json({ error: 'Internal server error' });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
