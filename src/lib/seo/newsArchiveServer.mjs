/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SSR POKER NEWS ARCHIVE HELPER (/hub/news/archive & /hub/news/archive/[page])
 * ═══════════════════════════════════════════════════════════════════════════════
 * Provides bounded, paginated, fail-closed server-side reads of published
 * `poker_news` rows so every article in /sitemap-news.xml sits within two
 * crawlable internal links of /hub/news and /sitemap.
 */

import { measuredReadMinutes, topicLabel } from '../news/storyDesk.mjs';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';

export const SITE_ORIGIN = 'https://smarter.poker';
export const NEWS_ARCHIVE_PAGE_SIZE = 50;
export const NEWS_ARCHIVE_MAX_PAGES = 200;
export const NEWS_ARCHIVE_CACHE_CONTROL = 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600';

/**
 * Parse a route page parameter strictly as a positive integer.
 * Returns null for non-numeric, zero, negative, or absurdly large values.
 */
export function parseArchivePageParam(raw, maxPages = NEWS_ARCHIVE_MAX_PAGES) {
  const str = Array.isArray(raw) ? String(raw[0] || '') : String(raw || '');
  if (!/^[1-9]\d{0,3}$/.test(str.trim())) return null;
  const n = Number(str.trim());
  if (!Number.isSafeInteger(n) || n < 1 || n > maxPages) return null;
  return n;
}

export function newsArchivePagePath(page) {
  return page <= 1 ? '/hub/news/archive' : `/hub/news/archive/${page}`;
}

/**
 * Fetch one paginated slice of published poker_news articles.
 * Returns status 200 on success, 404 for out-of-range pages, or 503 on transient DB/config error.
 */
export async function fetchNewsArchivePage({
  page = 1,
  pageSize = NEWS_ARCHIVE_PAGE_SIZE,
  supabase = null,
} = {}) {
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : null;
  if (!safePage) {
    return { status: 404, articles: [], page: 1, totalPages: 1, totalCount: 0, pageSize };
  }

  let client = supabase;
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = serviceRoleKeyOrNull('src/lib/seo/newsArchiveServer');
    if (!url || !key) {
      return { status: 503, articles: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
    }
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  try {
    const from = (safePage - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await client
      .from('poker_news')
      .select('id, title, summary, content, category, source_name, image_url, published_at, read_time, tags', {
        count: 'exact',
      })
      .eq('is_published', true)
      .order('published_at', { ascending: false })
      .range(from, to);

    if (error) {
      return { status: 503, articles: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
    }

    const totalCount = Number.isFinite(Number(count)) ? Number(count) : Array.isArray(data) ? data.length : 0;
    const totalPages = Math.max(1, Math.min(NEWS_ARCHIVE_MAX_PAGES, Math.ceil(totalCount / pageSize)));

    if (safePage > totalPages) {
      return { status: 404, articles: [], page: safePage, totalPages, totalCount, pageSize };
    }

    const articles = (Array.isArray(data) ? data : [])
      .filter((row) => row && row.id && row.title)
      .map((row) => {
        const rawExcerpt = String(row.summary || row.content || '')
          .replace(/[—–]/g, '-')
          .replace(/\s+/g, ' ')
          .trim();
        return {
          id: String(row.id),
          title: String(row.title).replace(/[—–]/g, '-').trim(),
          excerpt: rawExcerpt.length > 180 ? `${rawExcerpt.slice(0, 177)}...` : rawExcerpt,
          category: row.category ? topicLabel(String(row.category).trim()) : 'Poker News',
          source_name: row.source_name ? String(row.source_name).trim() : 'Smarter.Poker',
          image_url: row.image_url ? String(row.image_url).trim() : null,
          published_at: row.published_at || null,
          read_time: measuredReadMinutes(row),
        };
      });

    return {
      status: 200,
      articles,
      page: safePage,
      totalPages,
      totalCount,
      pageSize,
    };
  } catch {
    return { status: 503, articles: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
  }
}

export function buildNewsArchiveJsonLd({ articles = [], page = 1, totalCount = 0 } = {}) {
  const path = newsArchivePagePath(page);
  const url = `${SITE_ORIGIN}${path}`;
  const name =
    page <= 1
      ? 'Poker News Archive | Smarter.Poker'
      : `Poker News Archive Page ${page} | Smarter.Poker`;

  const collectionNode = {
    '@type': 'CollectionPage',
    '@id': `${url}#collection`,
    name,
    url,
    description: `Browse ${totalCount.toLocaleString('en-US')} Published Poker News Stories, Tournament Recaps, And Strategy Dispatches On Smarter.Poker.`,
    inLanguage: 'en-US',
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
  };

  const itemListNode = {
    '@type': 'ItemList',
    '@id': `${url}#items`,
    numberOfItems: articles.length,
    itemListElement: articles.slice(0, 50).map((a, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: a.title,
      url: `${SITE_ORIGIN}/hub/article?id=${encodeURIComponent(a.id)}`,
    })),
  };

  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_ORIGIN}/` },
    { '@type': 'ListItem', position: 2, name: 'Poker News', item: `${SITE_ORIGIN}/hub/news` },
    { '@type': 'ListItem', position: 3, name: 'News Archive', item: `${SITE_ORIGIN}/hub/news/archive` },
  ];
  if (page > 1) {
    breadcrumbItems.push({ '@type': 'ListItem', position: 4, name: `Page ${page}`, item: url });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      collectionNode,
      itemListNode,
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  };
}
