/**
 * News Hub API - Get News Articles
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { normalizeEditorialTitle } from '../../../src/lib/newsletter/editorialCleaners.mjs';
import { followsFilter } from '../../../src/lib/news/storyDesk.mjs';
import { isEchoingOrEmptyBlurb } from '../../../src/lib/newsletter/weeklyWireEngine.mjs';
import {
    POKER_NEWS_API_TTL_MS,
    readThroughPokerNewsCache,
    invalidatePokerNewsCache,
} from '../../../src/lib/news/pokerNewsCache.mjs';

export { invalidatePokerNewsCache };

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('news/articles');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Clamp an arbitrary query value to an integer within [min, max]
function clampInt(value, fallback, min, max) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(Math.max(n, min), max);
}

// Pagination contract: ?limit= (1..100, default 24) & ?offset= (>= 0).
// MAX_OFFSET is a sanity ceiling so a hand-typed ?offset=999999999 can't ask
// Postgres to walk the whole table; it is far above any real page count.
const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 100;
const MAX_OFFSET = 100000;

// Explicit column projections matching poker_news live schema (never fetches search_vector;
// only fetches full article `content` when callers explicitly pass ?includeContent=1).
const ARTICLE_LIST_SELECT = 'id, title, slug, excerpt, summary, image_url, category, tags, read_time, views, author_name, source_name, source_url, source_box, is_featured, published_at, updated_at';
const ARTICLE_WITH_CONTENT_SELECT = `${ARTICLE_LIST_SELECT}, content`;

// Shape check only (8-4-4-4-12 hex). Deliberately NOT version/variant-strict:
// the goal is to keep placeholder ids ('empty-box-1', '1'..'8', 'mspt1') and
// injection attempts out of the RPC, not to assert a particular UUID version —
// a non-v4 id in poker_news would otherwise freeze view counting silently.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PostgREST answers 416 / PGRST103 ("Requested range not satisfiable") when an
// EXACT COUNT is requested and the range starts past the end of the result set.
// Without count:'exact' the same request used to come back as an empty 200, so
// this is only reachable since pagination was added — see the GET handler.
function isRangeNotSatisfiable(error) {
    if (!error) return false;
    if (String(error.code || '') === 'PGRST103') return true;
    return /range not satisfiable/i.test(String(error.message || ''));
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method === 'GET') {
          try {
              const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
              const category = safeQ(req.query.category);
              const search = safeQ(req.query.search);
              // BUG FIX: limit/offset were used as raw strings — `offset + limit - 1`
              // string-concatenated (e.g. "20" + 20 - 1 = 2019) producing 2000-row
              // pages, and `?limit=abc` produced range(0, NaN) → 500. Clamp both.
              const limit = clampInt(safeQ(req.query.limit), DEFAULT_LIMIT, 1, MAX_LIMIT);
              const offset = clampInt(safeQ(req.query.offset), 0, 0, MAX_OFFSET);
              const featured = safeQ(req.query.featured);
              // Names a reader follows, joined by "|". A list with nothing usable in
              // it must return nothing, not the whole feed.
              const following = safeQ(req.query.follow);
              const followFilter = following ? followsFilter(following.slice(0, 2000).split('|')) : '';
              const source = safeQ(req.query.source);
              // Explicit allowlist: unknown values retain the historical newest-first
              // contract. Popular is sorted in Postgres so every offset page belongs to
              // one global ranking instead of reordering only the rows a browser loaded.
              const sort = safeQ(req.query.sort) === 'popular' ? 'popular' : 'latest';

              // Same sanitizing rationale for both: keep PostgREST filter
              // metacharacters out of the value.
              // BUG #270 FIX: Sanitize search input to prevent PostgREST filter injection.
              // Characters like commas, parentheses, and dots could break/modify the filter.
              const safeSources = (source && source !== 'all')
                  ? source
                      .slice(0, 300)
                      .split(',')
                      .map(value => value.replace(/[().]/g, ' ').trim())
                      .filter(Boolean)
                      .slice(0, 12)
                  : [];
              const safeSearch = search
                  ? search.slice(0, 100).replace(/[,().]/g, ' ').trim()
                  : '';

              // Applied identically to the row query and to the count-only
              // retry below, so `total` can never describe a different set of
              // rows than `data`.
              const applyFilters = (q) => {
                  let out = q.eq('is_published', true);
                  if (category && category !== 'all') out = out.eq('category', category);
                  if (following) out = followFilter ? out.or(followFilter) : out.is('id', null);
                  if (safeSources.length === 1) out = out.eq('source_name', safeSources[0]);
                  if (safeSources.length > 1) out = out.in('source_name', safeSources);
                  if (safeSearch) {
                      // SEARCH RECALL. Measured 2026-09-20 over 3,487 published rows:
                      // `content` is populated on 58 of them (1.7%) and matched exactly
                      // ONE row for "wsop", so the old title+content OR was effectively
                      // title-only and the second ILIKE scan bought nothing.
                      //
                      // search_vector is maintained by poker_news_search_trigger and is
                      // now GIN-indexed, so websearch full-text is both cheap and adds
                      // stemming + multi-word handling ILIKE cannot do:
                      //   "main event"  400 -> 425     "high roller" 89 -> 91
                      // ILIKE stays alongside it because a leading-wildcard substring
                      // still wins on acronym-ish terms the tokenizer splits apart:
                      //   "wsop"  ILIKE 804 vs FTS 732
                      // The union is >= either branch alone for every term tested, so
                      // this can only add results, never drop one.
                      //
                      // safeSearch has already had , ( ) . stripped, which is also what
                      // keeps this or() filter list from being broken by user input.
                      out = out.or(`title.ilike.%${safeSearch}%,search_vector.wfts(english).${safeSearch}`);
                  }
                  if (featured === 'true') out = out.eq('is_featured', true);
                  return out;
              };

              // PAYLOAD: omit poker_news.search_vector always and omit poker_news.content
              // (the full scraped article body) unless the caller opts in with
              // ?includeContent=1 (see /hub/training/gto-news). Body text is still
              // searched server-side by the .or() above, so excluding it at the SQL
              // projection level eliminates DB/egress overhead without losing results.
              const rawInclude = req.query.includeContent;
              const includeContent = ['1', 'true', 'yes'].includes(
                  String((Array.isArray(rawInclude) ? rawInclude[0] : rawInclude) || '').toLowerCase()
              );
              const selectColumns = includeContent ? ARTICLE_WITH_CONTENT_SELECT : ARTICLE_LIST_SELECT;
              const sb = getSupabase();
              const cacheKey = JSON.stringify([
                  limit,
                  offset,
                  category || 'all',
                  following ? 1 : 0,
                  followFilter,
                  safeSources.join(','),
                  safeSearch,
                  featured === 'true' ? 1 : 0,
                  sort,
                  includeContent ? 1 : 0,
              ]);

              const payload = await readThroughPokerNewsCache(sb, cacheKey, POKER_NEWS_API_TTL_MS, async () => {
                  // Single-pass page-0 count: omit { count: 'exact' } when offset === 0
                  // so results shorter than `limit` never run a second count evaluation;
                  // run head-only count ONLY when offset === 0 && rows.length >= limit.
                  const baseSelect = offset === 0
                      ? sb.from('poker_news').select(selectColumns)
                      : sb.from('poker_news').select(selectColumns, { count: 'exact' });
                  let query = applyFilters(baseSelect);
                  if (sort === 'popular') {
                      query = query
                          .order('views', { ascending: false, nullsFirst: false })
                          .order('published_at', { ascending: false });
                  } else {
                      query = query.order('published_at', { ascending: false });
                  }
                  query = query.range(offset, offset + limit - 1);

                  const { data, error, count } = await query;

                  // An ?offset= past the end of the filtered set is an empty page,
                  // not a failure — and that is exactly what this route returned
                  // before count:'exact' made PostgREST start answering 416. Ask
                  // for the count on its own so `total` stays honest, and never
                  // surface a 500 for it.
                  if (error && isRangeNotSatisfiable(error)) {
                      const { count: totalOnly, error: countError } = await applyFilters(
                          sb.from('poker_news').select('id', { count: 'exact', head: true })
                      );
                      if (countError) throw countError;

                      return {
                          success: true,
                          data: [],
                          pagination: {
                              limit,
                              offset,
                              total: typeof totalOnly === 'number' ? totalOnly : 0,
                              hasMore: false,
                              sort,
                          },
                      };
                  }

                  if (error) throw error;

                  const rows = Array.isArray(data) ? data : [];
                  let exactCount = typeof count === 'number' ? count : null;
                  if (offset === 0) {
                      if (rows.length < limit) {
                          exactCount = rows.length;
                      } else if (exactCount === null) {
                          const countQuery = applyFilters(
                              sb.from('poker_news').select('id', { count: 'exact', head: true })
                          );
                          const countRes = typeof countQuery?.then === 'function'
                              ? await countQuery
                              : (typeof countQuery?.range === 'function' ? await countQuery.range(0, 0) : null);
                          if (countRes?.error) throw countRes.error;
                          if (typeof countRes?.count === 'number') exactCount = countRes.count;
                      }
                  }

                  const slimRows = rows.map((row) => {
                      if (!row || typeof row !== 'object') return row;
                      // eslint-disable-next-line no-unused-vars
                      const { search_vector, content, ...rest } = row;
                      const cleanTitle = typeof row.title === 'string' ? normalizeEditorialTitle(row.title) : row.title;
                      const cleanExcerpt = isEchoingOrEmptyBlurb(row.title, row.excerpt) ? '' : row.excerpt;
                      const cleanSummary = isEchoingOrEmptyBlurb(row.title, row.summary) ? '' : row.summary;
                      const normalized = {
                          ...rest,
                          title: cleanTitle,
                          excerpt: cleanExcerpt,
                          summary: cleanSummary,
                      };
                      return includeContent ? { ...normalized, content } : normalized;
                  });
                  const hasCount = typeof exactCount === 'number';
                  const total = hasCount ? exactCount : offset + rows.length;
                  const hasMore = hasCount
                      ? offset + rows.length < total
                      : rows.length >= limit;

                  return {
                      success: true,
                      data: slimRows,
                      pagination: { limit, offset, total, hasMore, sort },
                  };
              });

              res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
              return res.status(200).json(payload);
          } catch (error) {
              if (sendServiceKeyMissing(res, error)) return;
              try { reportApiError(error, req); } catch (_e) { /* noop */ }
              console.warn('[News Articles API] GET error:', error?.message || error);
              return res.status(500).json({ success: false, error: 'Internal server error' });
          }
      }

      // POST - Increment view count
      if (req.method === 'POST') {
          try {
              const { id } = req.body || {};
              if (!id) return res.status(400).json({ success: false, error: 'Missing article ID' });

              // Validate UUID so placeholder ids (e.g. 'empty-box-1') and junk
              // input never reach the RPC / inflate trending counts.
              if (typeof id !== 'string' || !UUID_RE.test(id)) {
                  // The client fire-and-forgets this response, so log it —
                  // otherwise an id-format drift would freeze views silently.
                  console.warn('[News Articles API] Rejected view POST for non-UUID id:', String(id).slice(0, 64));
                  return res.status(400).json({ success: false, error: 'Invalid article ID' });
              }

              const { error } = await getSupabase().rpc('increment_news_views', { news_id: id });

              if (error) throw error;

              return res.status(200).json({ success: true });
          } catch (error) {
              if (sendServiceKeyMissing(res, error)) return;
              try { reportApiError(error, req); } catch (_e) { /* noop */ }
              console.warn('[News Articles API] POST error:', error?.message || error);
              return res.status(500).json({ success: false, error: 'Internal server error' });
          }
      }

      return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
