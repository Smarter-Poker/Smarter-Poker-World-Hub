/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SSR POKER VIDEO ARCHIVE HELPER (/hub/video-library/archive & /[page])
 * ═══════════════════════════════════════════════════════════════════════════════
 * Uses the exact same public catalog and curation rules as /sitemap-videos.xml
 * so every video watch page in /sitemap-videos.xml has a direct crawlable
 * internal link within two clicks of /hub/video-library and /sitemap.
 */

import { VIDEO_LIBRARY_POKER_TYPES, isCuratedFeedVideo, mixedContentFilter } from '../videoLibraryCuration.mjs';
import { VIDEO_ROW_FIELDS, normaliseVideoRow, watchPath } from '../videoLibraryWatch.mjs';

export const SITE_ORIGIN = 'https://smarter.poker';
export const VIDEO_ARCHIVE_PAGE_SIZE = 60;
export const VIDEO_ARCHIVE_MAX_PAGES = 200;
export const VIDEO_ARCHIVE_CACHE_CONTROL = 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600';
const CATALOG_FETCH_PAGE_SIZE = 1000;
const CATALOG_MAX_ROWS = 12000;

export function videoArchivePagePath(page) {
  return page <= 1 ? '/hub/video-library/archive' : `/hub/video-library/archive/${page}`;
}

export async function fetchVideoArchivePage({
  page = 1,
  pageSize = VIDEO_ARCHIVE_PAGE_SIZE,
  supabase = null,
} = {}) {
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : null;
  if (!safePage) {
    return { status: 404, videos: [], page: 1, totalPages: 1, totalCount: 0, pageSize };
  }

  let client = supabase;
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      return { status: 503, videos: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
    }
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  try {
    const [{ BLOCKED_VIDEO_LIBRARY_IDS, isVideoLibraryVideoAllowed }, { getVideoChannel }] =
      await Promise.all([
        import('../videoLibraryAvailability.js'),
        import('../videoLibraryCards.js'),
      ]);
    const rawRows = [];
    for (let from = 0; from < CATALOG_MAX_ROWS; from += CATALOG_FETCH_PAGE_SIZE) {
      const { data, error } = await client
        .from('video_library_public_catalog')
        .select(VIDEO_ROW_FIELDS)
        // in-list: bounded static constant list of 2 curated poker types
        .in('type', VIDEO_LIBRARY_POKER_TYPES)
        // in-list: bounded static constant blocklist from videoLibraryAvailability
        .not('youtube_video_id', 'in', `(${BLOCKED_VIDEO_LIBRARY_IDS.join(',')})`)
        .or(mixedContentFilter())
        .order('published_at', { ascending: false })
        .range(from, from + CATALOG_FETCH_PAGE_SIZE - 1);

      if (error) {
        return { status: 503, videos: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
      }
      const batch = Array.isArray(data) ? data : [];
      rawRows.push(...batch);
      if (batch.length < CATALOG_FETCH_PAGE_SIZE) break;
    }

    const curated = rawRows
      .map(normaliseVideoRow)
      .filter((video) => isVideoLibraryVideoAllowed(video) && isCuratedFeedVideo(video));

    const totalCount = curated.length;
    if (totalCount === 0) {
      return { status: 503, videos: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
    }

    const totalPages = Math.max(1, Math.min(VIDEO_ARCHIVE_MAX_PAGES, Math.ceil(totalCount / pageSize)));
    if (safePage > totalPages) {
      return { status: 404, videos: [], page: safePage, totalPages, totalCount, pageSize };
    }

    const start = (safePage - 1) * pageSize;
    const slice = curated.slice(start, start + pageSize).map((v) => {
      const channel = getVideoChannel(v);
      const vid = String(v.youtube_video_id || v.id || '');
      return {
        id: vid,
        title: String(v.title || '').replace(/[—–]/g, '-').trim(),
        href: watchPath(v),
        thumbnail: vid ? `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/mqdefault.jpg` : null,
        channelName: channel?.name || v.source_name || 'Poker Video',
        type: v.type || 'tournament',
        published_at: v.published_at || null,
        views: Number(v.views_count || v.views || 0) || 0,
      };
    });

    return {
      status: 200,
      videos: slice,
      page: safePage,
      totalPages,
      totalCount,
      pageSize,
    };
  } catch {
    return { status: 503, videos: [], page: safePage, totalPages: 1, totalCount: 0, pageSize };
  }
}

export function buildVideoArchiveJsonLd({ videos = [], page = 1, totalCount = 0 } = {}) {
  const path = videoArchivePagePath(page);
  const url = `${SITE_ORIGIN}${path}`;
  const name =
    page <= 1
      ? 'Poker Video Library Archive | Smarter.Poker'
      : `Poker Video Library Archive Page ${page} | Smarter.Poker`;

  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_ORIGIN}/` },
    { '@type': 'ListItem', position: 2, name: 'Video Library', item: `${SITE_ORIGIN}/hub/video-library` },
    { '@type': 'ListItem', position: 3, name: 'Video Archive', item: `${SITE_ORIGIN}/hub/video-library/archive` },
  ];
  if (page > 1) {
    breadcrumbItems.push({ '@type': 'ListItem', position: 4, name: `Page ${page}`, item: url });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#collection`,
        name,
        url,
        description: `Browse ${totalCount.toLocaleString('en-US')} Curated Poker Tournament And High-Stakes Cash Game Videos On Smarter.Poker.`,
        inLanguage: 'en-US',
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      },
      {
        '@type': 'ItemList',
        '@id': `${url}#items`,
        numberOfItems: videos.length,
        itemListElement: videos.slice(0, 60).map((v, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: v.title,
          url: `${SITE_ORIGIN}${v.href}`,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ],
  };
}
