import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
/**
 * SOURCE BOXES API - Returns exactly 1 article per source box
 *
 * HARDENED: This endpoint guarantees 6 articles (one per source)
 * by querying the database directly for each source's latest article.
 *
 * Box 1: PokerNews
 * Box 2: MSPT
 * Box 3: CardPlayer
 * Box 4: WSOP
 * Box 5: Poker.org
 * Box 6: Pokerfuse
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
    POKER_NEWS_API_TTL_MS,
    readThroughPokerNewsCache,
} from '../../../src/lib/news/pokerNewsCache.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('news/source-boxes');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// THE 6 SOURCE BOXES - HARDCODED AND IMMUTABLE
// (must stay in sync with VALID_SOURCES in pages/hub/news.js)
const SOURCE_BOXES = [
    { box: 1, source_name: 'PokerNews', fallback_image: '/api/news/email-image?fallback=1&m=hero' },
    { box: 2, source_name: 'MSPT', fallback_image: '/api/news/email-image?fallback=1&m=hero' },
    { box: 3, source_name: 'Card Player', fallback_image: '/api/news/email-image?fallback=1&m=hero' },
    { box: 4, source_name: 'WSOP', fallback_image: '/api/news/email-image?fallback=1&m=hero' },
    { box: 5, source_name: 'Poker.org', fallback_image: '/api/news/email-image?fallback=1&m=hero' },
    { box: 6, source_name: 'Pokerfuse', fallback_image: '/api/news/email-image?fallback=1&m=hero' }
];

const SOURCE_BOX_SELECT = 'id, title, slug, excerpt, summary, image_url, category, tags, read_time, views, author_name, source_name, source_url, source_box, is_featured, published_at, updated_at';

/**
 * Resolve the latest article for a single source box.
 * Returns the article row (or an explicit empty-box placeholder).
 */
async function resolveBoxArticle(box) {
    // Try by source_box first, then by source_name
    let { data: article, error: boxError } = await getSupabase()
        .from('poker_news')
        .select(SOURCE_BOX_SELECT)
        .eq('source_box', box.box)
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (boxError) throw boxError;

    // Fallback: try by source_name if source_box didn't match
    if (!article) {
        const searchNames = box.source_name === 'Card Player' ? ['Card Player', 'CardPlayer'] : [box.source_name];
        const { data: byName, error: nameError } = await getSupabase()
            .from('poker_news')
            .select(SOURCE_BOX_SELECT)
            .in('source_name', searchNames)
            .eq('is_published', true)
            .order('published_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (nameError) throw nameError;
        article = byName;
    }

    // MSPT Cross-Source Fallback: Every 2 hours (matching cron cycle),
    // if MSPT's own article is stale, auto-populate Box 2 from any source
    // covering MSPT (e.g., PokerNews, CardPlayer). When MSPT publishes
    // new stories directly, they'll naturally be fresher and take precedence.
    if (box.box === 2 && article) {
        const articleAge = Date.now() - new Date(article.published_at).getTime();
        const twoHoursMs = 2 * 60 * 60 * 1000;
        if (articleAge > twoHoursMs) {
            let crossQuery = getSupabase()
                .from('poker_news')
                .select(SOURCE_BOX_SELECT);
            crossQuery = crossQuery.textSearch('search_vector', "'mspt'", { config: 'english' });
            const { data: crossSource, error: crossError } = await crossQuery
                .eq('is_published', true)
                .order('published_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (crossError) throw crossError;

            if (crossSource && new Date(crossSource.published_at) > new Date(article.published_at)) {
                article = crossSource;
            }
        }
    }

    // If we found an article, return it with box number
    if (article) {
        return {
            ...article,
            _boxNumber: box.box,
            _sourceName: box.source_name
        };
    }

    // NO PLACEHOLDER - just mark as empty for this box
    // The frontend should handle showing old cached content
    return {
        id: `empty-box-${box.box}`,
        _boxNumber: box.box,
        _sourceName: box.source_name,
        _isEmpty: true,
        title: `Awaiting ${box.source_name} News`,
        source_name: box.source_name,
        image_url: box.fallback_image,
        published_at: new Date().toISOString(),
        views: 0
    };
}

export default async function handler(req, res) {
  // A public read with no limit at all until 2026-12-10 (WH-E2).
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  try {
      if (req.method !== 'GET') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      try {
          // Resolve all boxes concurrently through single-flight L1 pokerNewsCache
          // (invalidated automatically via invalidatePokerNewsCache() on news mutations).
          const sb = getSupabase();
          const boxArticles = await readThroughPokerNewsCache(
              sb,
              'source-boxes:v1',
              POKER_NEWS_API_TTL_MS,
              () => Promise.all(SOURCE_BOXES.map(resolveBoxArticle))
          );

          // Primary above-the-fold data for the news hub — cache at the edge
          res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
          return res.status(200).json({
              success: true,
              data: boxArticles,
              timestamp: new Date().toISOString()
          });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          try { reportApiError(error, req); } catch (_e) { /* noop */ }
          console.warn('[Source Boxes API] Error:', error);
          return res.status(500).json({
              success: false,
              error: 'Internal server error',
              data: SOURCE_BOXES.map(box => ({
                  id: `error-box-${box.box}`,
                  _boxNumber: box.box,
                  _sourceName: box.source_name,
                  _isError: true,
                  title: `${box.source_name} - Loading...`,
                  source_name: box.source_name,
                  image_url: box.fallback_image,
                  published_at: new Date().toISOString(),
                  views: 0
              }))
          });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
