/**
 * VIDEO SITEMAP - /sitemap-videos.xml
 *
 * Owner plan 2026-10-12, Phase 2 of 8. Lists every poker video watch page
 * (/hub/video-library/watch/<id>/<slug>) with Google's video sitemap fields,
 * so search engines find each video without crawling the library app.
 * robots.txt names this file next to /sitemap.xml.
 *
 * Built from the same verified public catalog and the same curation rules as
 * the library feed: cash games and tournaments only, mixed-content channels
 * only for poker titles, unreadable titles and test streams left out. A page
 * this file lists is a page that renders (pages/hub/video-library/watch).
 *
 * lastmod is the video's publication date, real change evidence, never the
 * time the file was generated (AEO phase 1 rule in pages/sitemap.xml.js).
 */
import { BLOCKED_VIDEO_LIBRARY_IDS, isVideoLibraryVideoAllowed } from '../src/lib/videoLibraryAvailability';
import { RETIRED_VIDEO_WATCH_IDS } from '../src/config/retiredVideoWatchRedirects';
import { VIDEO_LIBRARY_POKER_TYPES, isCuratedFeedVideo, mixedContentFilter } from '../src/lib/videoLibraryCuration.mjs';
import { createClient } from '../src/lib/supabaseServerClient';

const RETIRED_VIDEO_WATCH_ID_SET = new Set(RETIRED_VIDEO_WATCH_IDS);
import { VIDEO_ROW_FIELDS, normaliseVideoRow, videoSitemapEntry } from '../src/lib/videoLibraryWatch.mjs';
import { getVideoChannel } from '../src/lib/videoLibraryCards';
import { sendSitemapXmlResponse, escapeXml } from '../src/lib/seo/sitemapBuilders.mjs';
import { listAllAcademyClips } from '../src/content/academy/videoSchema.js';
import { listProductVideoSitemapEntries } from '../src/lib/seo/productVideoSchema.mjs';
import { registerVideoLibraryCatalogCacheInvalidator } from '../src/lib/videoLibraryCatalogCache.mjs';

function buildAcademyFirstPartyVideoEntries(origin = 'https://smarter.poker') {
    const clips = listAllAcademyClips(origin);
    const byLoc = new Map();
    for (const clip of clips) {
        if (!byLoc.has(clip.loc)) byLoc.set(clip.loc, []);
        byLoc.get(clip.loc).push(clip);
    }
    const entries = [];
    for (const [loc, locClips] of byLoc.entries()) {
        const videoBlocks = locClips.map(clip => `    <video:video>
      <video:thumbnail_loc>${escapeXml(clip.thumbnailLoc)}</video:thumbnail_loc>
      <video:title>${escapeXml(clip.title)}</video:title>
      <video:description>${escapeXml(clip.description)}</video:description>
      <video:content_loc>${escapeXml(clip.contentLoc)}</video:content_loc>
      <video:duration>${clip.seconds}</video:duration>
      <video:publication_date>${escapeXml(clip.uploadDate)}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:requires_subscription>no</video:requires_subscription>
      <video:live>no</video:live>
      <video:uploader info="${escapeXml(origin)}">Smarter.Poker Academy</video:uploader>
    </video:video>`).join('\n');
        entries.push(`  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>2026-12-07</lastmod>
${videoBlocks}
  </url>`);
    }
    return entries.join('\n');
}

/** The product demo videos, each at its one watch page. */
function buildProductVideoEntries(origin = 'https://smarter.poker') {
    return listProductVideoSitemapEntries(origin).map(item => `  <url>
    <loc>${escapeXml(item.loc)}</loc>
    <lastmod>${item.lastmod}</lastmod>
    <video:video>
      <video:thumbnail_loc>${escapeXml(item.thumbnailLoc)}</video:thumbnail_loc>
      <video:title>${escapeXml(item.title)}</video:title>
      <video:description>${escapeXml(item.description)}</video:description>
      <video:content_loc>${escapeXml(item.contentLoc)}</video:content_loc>
      <video:duration>${item.seconds}</video:duration>
      <video:publication_date>${escapeXml(item.uploadDate)}</video:publication_date>
      <video:family_friendly>yes</video:family_friendly>
      <video:requires_subscription>no</video:requires_subscription>
      <video:live>no</video:live>
      <video:uploader info="${escapeXml(origin)}">Smarter.Poker</video:uploader>
    </video:video>
  </url>`).join('\n');
}

const PAGE_SIZE = 1000;
// Google accepts 50,000 entries per sitemap file; stop well before it.
const MAX_ENTRIES = 40000;

let _sitemapServerDb = null;
let _sitemapServerDbKey = '';

function getSitemapServerClient(url, key) {
    const clientKey = `${url}|${key}`;
    if (!_sitemapServerDb || _sitemapServerDbKey !== clientKey) {
        _sitemapServerDb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        _sitemapServerDbKey = clientKey;
    }
    return _sitemapServerDb;
}

async function fetchPokerVideos() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    // Service role only: the public catalog view is not granted to the anon
    // role (checked 2026-10-12), so a public-key fallback would always fail.
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('catalog configuration unavailable');
    const db = getSitemapServerClient(url, key);
    const rows = [];
    for (let from = 0; from < MAX_ENTRIES; from += PAGE_SIZE) {
        const { data, error } = await db
            .from('video_library_public_catalog')
            .select(VIDEO_ROW_FIELDS)
            .in('type', VIDEO_LIBRARY_POKER_TYPES)
            // in-list: bounded by the frozen BLOCKED_VIDEO_LIBRARY_IDS constant
            .not('youtube_video_id', 'in', `(${BLOCKED_VIDEO_LIBRARY_IDS.join(',')})`)
            .or(mixedContentFilter())
            .order('youtube_video_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error(error.message);
        const page = Array.isArray(data) ? data : [];
        rows.push(...page);
        if (page.length < PAGE_SIZE) break;
    }
    const seen = new Set();
    return rows
        .map(normaliseVideoRow)
        .filter(video => {
            if (!video?.videoId || seen.has(video.videoId) || RETIRED_VIDEO_WATCH_ID_SET.has(video.videoId)) return false;
            if (!isVideoLibraryVideoAllowed(video) || !isCuratedFeedVideo(video)) return false;
            seen.add(video.videoId);
            return true;
        });
}

function buildVideoSitemapXml(videos) {
    const academyEntries = buildAcademyFirstPartyVideoEntries('https://smarter.poker');
    const catalogEntries = videos.map(video => videoSitemapEntry(video, getVideoChannel(video).name)).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${buildProductVideoEntries()}
${academyEntries}
${catalogEntries}
</urlset>`;
}

const VIDEO_SITEMAP_CACHE_TTL_MS = 60_000;
let _videoSitemapCachedXml = null;
let _videoSitemapExpiresAt = 0;
let _videoSitemapInFlight = null;
let _videoSitemapGeneration = 0;

export function invalidateVideoSitemapCache() {
    _videoSitemapGeneration += 1;
    _videoSitemapCachedXml = null;
    _videoSitemapExpiresAt = 0;
    _videoSitemapInFlight = null;
}

registerVideoLibraryCatalogCacheInvalidator(invalidateVideoSitemapCache);

async function getVideoSitemapXmlCoalesced() {
    const now = Date.now();
    if (_videoSitemapCachedXml && _videoSitemapExpiresAt > now) {
        return _videoSitemapCachedXml;
    }
    if (_videoSitemapInFlight && _videoSitemapInFlight.generation === _videoSitemapGeneration) {
        return _videoSitemapInFlight.promise;
    }
    const startGen = _videoSitemapGeneration;
    const flight = {
        generation: startGen,
        promise: (async () => {
            const videos = await fetchPokerVideos();
            const xml = buildVideoSitemapXml(videos);
            if (_videoSitemapGeneration === startGen) {
                _videoSitemapCachedXml = xml;
                _videoSitemapExpiresAt = Date.now() + VIDEO_SITEMAP_CACHE_TTL_MS;
            }
            return xml;
        })(),
    };
    _videoSitemapInFlight = flight;
    try {
        return await flight.promise;
    } finally {
        if (_videoSitemapInFlight === flight) {
            _videoSitemapInFlight = null;
        }
    }
}

export async function getServerSideProps({ req, res }) {
    try {
        const xml = await getVideoSitemapXmlCoalesced();
        res.setHeader('Content-Type', 'text/xml');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400');
        sendSitemapXmlResponse(req, res, xml, {
            cacheControl: 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400',
        });
        return { props: {} };
    } catch (error) {
        // An empty sitemap would tell search engines every video page is gone.
        // A 503 tells them to come back.
        console.warn('[sitemap-videos] catalog read failed:', error?.message || error);
        res.statusCode = 503;
        res.setHeader('Retry-After', '600');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain');
        res.write('Video sitemap temporarily unavailable');
    }
    res.end();
    return { props: {} };
}

export default function VideoSitemap() {
    return null;
}
