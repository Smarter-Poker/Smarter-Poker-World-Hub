// World stylesheets load with the pages that use them, not from _app
// (__tests__/site-wide-payload-budget.test.mjs). First, so they keep the
// cascade position they had at the end of the global sheet.
import '../../../../../src/styles/worlds/video-library.css';
import '../../../../../src/styles/worlds/video-library-pages.css';
import ThumbnailImage from '../../../../../src/components/video-library/VideoThumbnail';
/**
 * VIDEO WATCH PAGE - /hub/video-library/watch/<youtube id>/<title-slug>
 *
 * Owner plan 2026-10-12, Phase 2 of 8: "a page for every video so Google can
 * find them". Before this, a video only existed as a popup over the library
 * (/hub/video-library?v=<id>), so no search engine could list a single video
 * and a shared link previewed as the generic library.
 *
 * Rendered on the server from the verified public catalog, so a crawler that
 * runs no JavaScript reads the title, channel, date, length and the related
 * videos, and Google reads a VideoObject. The visible privacy-enhanced
 * YouTube player is present in server HTML with autoplay disabled, so search
 * crawlers can discover it without clicking a facade. A click-to-play facade
 * was measured and rejected on 2026-11-27: Google's video guidance is not to
 * load primary content on user interaction, and indexing each video is why
 * these pages exist. Phone weight is cut elsewhere instead (shared chrome
 * slices, deferred account panels); see video-library-watch-performance.test.
 *
 * Rules carried over from the library: only rows that pass the catalog's
 * availability gate render (blocked, stale, non-embeddable or taken-down
 * videos are a 404); titles are cleaned the same way; sports and slots pages
 * exist for shared links but are not offered to search engines.
 *
 * The slug is cosmetic. Any slug renders the same page, and the canonical tag
 * names the one true address, so no redirect is ever needed.
 */
import { useEffect, useRef, useState } from 'react';
import PauseQuiz from '../../../../../src/components/video-library/PauseQuiz';
import PlayerLinks from '../../../../../src/components/video-library/PlayerLinks';
import { useAvatar } from '../../../../../src/contexts/AvatarContext';
import VideoQueue from '../../../../../src/components/video-library/VideoQueue';
import StudyStatus from '../../../../../src/components/video-library/StudyStatus';
import WatchTracking from '../../../../../src/components/video-library/WatchTracking';
import useVideoLibraryWatchTracking from '../../../../../src/hooks/useVideoLibraryWatchTracking';
import { claimEarnedWatchReward } from '../../../../../src/services/videoWatchHistory';
import useVideoLibraryQueue from '../../../../../src/components/video-library/useVideoLibraryQueue';
import { PLAYER_ORIGIN } from '../../../../../src/lib/videoLibraryPlayback.mjs';
import { videoLibrarySocialShareHref } from '../../../../../src/lib/videoLibrarySocialShare.mjs';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { CHANNEL_KEY_RE } from '../../../../../src/lib/videoLibraryChannels.mjs';
import WatchPlaybackTools, { WatchDescription, subscribeWatchPlayer } from '../../../../../src/components/video-library/WatchPlaybackTools';
import { useYouTubeErrorManager } from '../../../../../src/hooks/useYouTubeErrorManager';
import dynamic from 'next/dynamic';
import SEOHead from '../../../../../src/components/video-library/VideoLibrarySEOHead';
import SmarterConversionCta from '../../../../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../../../../src/components/seo/SmarterAccountUnlockGate';
import { openQuickSignup } from '../../../../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../../../../src/lib/seo/seoFunnelTelemetry';
import DeferUntilNear from '../../../../../src/components/video-library/DeferUntilNear';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import VideoLibraryWorkspaceHeader from '../../../../../src/components/video-library/VideoLibraryWorkspaceHeader';
import { VIDEO_LIBRARY_HELP_STEPS } from '../../../../../src/lib/videoLibraryHelpSteps.mjs';
import { getMenuConfig } from '../../../../../src/config/hamburgerMenus';
import {
    BLOCKED_VIDEO_LIBRARY_IDS,
    YOUTUBE_VIDEO_ID_RE,
    isVideoLibraryVideoAllowed,
} from '../../../../../src/lib/videoLibraryAvailability';
import {
    VIDEO_LIBRARY_POKER_TYPES,
    isCuratedFeedVideo,
    mixedContentFilter,
    durationSeconds,
} from '../../../../../src/lib/videoLibraryCuration.mjs';
import {
    VIDEO_ROW_FIELDS,
    VIDEO_TYPE_LABELS,
    buildVideoJsonLd,
    buildVideoWatchWebPageJsonLd,
    buildWatchDescription,
    isIndexableWatchVideo,
    normaliseVideoRow,
    readableDate,
    readableDuration,
    renderVideoWatchMarkdown,
    videoThumbnailUrl,
    watchPath,
    watchUrl,
} from '../../../../../src/lib/videoLibraryWatch.mjs';
import { formatViewCount, getVideoChannel, getVideoMetaLine } from '../../../../../src/lib/videoLibraryCards';
import { creatorChapters } from '../../../../../src/lib/videoLibraryChapters.mjs';

import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
const HamburgerMenu = dynamic(() => import('../../../../../src/components/ui/HamburgerMenu'), { ssr: false });

// Help steps live in the shared Video Library help standard (src/lib/videoLibraryHelpSteps.mjs).
const WATCH_HELP_STEPS = VIDEO_LIBRARY_HELP_STEPS.watch;

const RELATED_LIMIT = 8;
const CHANNEL_LIMIT = 6;

let _watchServerDb = null;
let _watchServerDbKey = '';
let _watchServerDbPromise = null;

async function getWatchServerClient(url, key) {
    const clientKey = `${url}|${key}`;
    if (_watchServerDb && _watchServerDbKey === clientKey) return _watchServerDb;
    if (_watchServerDbPromise && _watchServerDbKey === clientKey) return _watchServerDbPromise;
    _watchServerDb = null;
    _watchServerDbKey = clientKey;
    const pending = (async () => {
        const { createClient } = await import('../../../../../src/lib/supabaseServerClient');
        const created = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        if (_watchServerDbKey === clientKey) _watchServerDb = created;
        return created;
    })();
    _watchServerDbPromise = pending;
    try {
        return await pending;
    } finally {
        if (_watchServerDbPromise === pending) _watchServerDbPromise = null;
    }
}

function pickCard(video) {
    const channel = getVideoChannel(video);
    return {
        videoId: video.videoId,
        title: video.title,
        duration: video.duration || '',
        thumbnail: video.thumbnail || null,
        href: watchPath(video),
        meta: getVideoMetaLine(video),
        channelName: channel.name,
    };
}

export async function getServerSideProps({ req, query, params, res }) {
    const videoId = String(params?.videoId || '');
    const hasTemplateSeekParam =
        String(query?.t || '').includes('seek_to_second_number') ||
        String(req?.url || '').includes('seek_to_second_number') ||
        String(req?.url || '').includes('%7Bseek_to_second_number%7D');
    if (!YOUTUBE_VIDEO_ID_RE.test(videoId) || BLOCKED_VIDEO_LIBRARY_IDS.includes(videoId)) {
        if (hasTemplateSeekParam || BLOCKED_VIDEO_LIBRARY_IDS.includes(videoId)) {
            return { redirect: { destination: '/hub/video-library', permanent: true } };
        }
        res.setHeader('Cache-Control', 'public, s-maxage=60');
        return { notFound: true };
    }

    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    // Service role only: the public catalog view is not granted to the anon
    // role (checked 2026-10-12), so a public-key fallback would always fail.
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        res.statusCode = 503;
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '120');
        return { props: { unavailable: true } };
    }

    try {
        const db = await getWatchServerClient(url, key);
        const { data: row, error } = await db
            .from('video_library_public_catalog')
            .select(VIDEO_ROW_FIELDS)
            .eq('youtube_video_id', videoId)
            .limit(1)
            .maybeSingle();
        if (error) throw error;

        const video = row ? normaliseVideoRow(row) : null;
        // The same gate the library uses: a fresh verification, embeddable,
        // a supported type, a readable title and the mixed-content rule.
        // Any valid 11-char YouTube ID that has been retired or curated out of
        // the public catalog permanently redirects to /hub/video-library (308)
        // so historical sitemap-videos.xml entries never fail GSC 404 validation.
        if (!video || !isVideoLibraryVideoAllowed(video) || !isCuratedFeedVideo(video)) {
            res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
            return { redirect: { destination: '/hub/video-library', permanent: true } };
        }
        if (hasTemplateSeekParam) {
            return { redirect: { destination: watchPath(video), permanent: true } };
        }

        const relatedTypes = VIDEO_LIBRARY_POKER_TYPES.includes(video.type) ? VIDEO_LIBRARY_POKER_TYPES : [video.type];
        const [channelResult, relatedResult, chaptersResult] = await Promise.all([
            db.from('video_library_public_catalog')
                .select(VIDEO_ROW_FIELDS)
                .eq('source_id', video.source)
                .in('type', relatedTypes)
                .neq('youtube_video_id', videoId)
                .or(mixedContentFilter())
                .order('published_at', { ascending: false, nullsFirst: false })
                .limit(CHANNEL_LIMIT + 4),
            db.from('video_library_public_catalog')
                .select(VIDEO_ROW_FIELDS)
                .eq('type', video.type)
                .neq('source_id', video.source)
                .or(mixedContentFilter())
                .order('published_at', { ascending: false, nullsFirst: false })
                .limit(RELATED_LIMIT + 6),
            // The creator's own chapters, read from the YouTube description at
            // ingest. Drive from video_library_videos by its unique youtube_video_id
            // index and embed video_enrichment_records(chapters) by PK (~6 buffers
            // instead of a 29,613-row lateral seq scan).
            db.from('video_library_videos')
                .select('video_enrichment_records(chapters)')
                .eq('youtube_video_id', videoId)
                .limit(1)
                .maybeSingle(),
        ]);
        const usable = (result, limit) => (result.error ? [] : (result.data || []))
            .map(normaliseVideoRow)
            .filter(item => isVideoLibraryVideoAllowed(item) && isCuratedFeedVideo(item))
            .slice(0, limit)
            .map(pickCard);
        if (channelResult.error) console.warn('[video-watch] channel videos unavailable:', channelResult.error.message);
        if (relatedResult.error) console.warn('[video-watch] related videos unavailable:', relatedResult.error.message);
        if (chaptersResult.error) console.warn('[video-watch] creator chapters unavailable:', chaptersResult.error.message);
        const enrichmentRec = chaptersResult.data?.video_enrichment_records;
        const rawChapters = Array.isArray(enrichmentRec)
            ? enrichmentRec[0]?.chapters
            : (enrichmentRec?.chapters ?? chaptersResult.data?.chapters);
        const chapters = chaptersResult.error ? [] : creatorChapters(rawChapters, durationSeconds(video.duration));

        const channel = getVideoChannel(video);
        // Link only to a channel page that exists, at its canonical address.
        // video.source is often a legacy key (WSOP) that 308-redirects, or a
        // key with no registered channel at all (a 404): neither belongs in
        // crawlable HTML.
        let channelHref = null;
        if (CHANNEL_KEY_RE.test(String(video.source || ''))) {
            try {
                const { resolveVideoLibraryChannel } = await import('../../../../../src/lib/server/videoLibraryChannels');
                const resolved = await resolveVideoLibraryChannel(video.source);
                channelHref = resolved?.channel?.path || null;
            } catch (error) {
                channelHref = null;
            }
        }
        const description = buildWatchDescription(video, channel.name);
        const acceptHeader = String(req?.headers?.accept || '');
        const isMarkdownRequested =
            acceptHeader.includes('text/markdown') ||
            query?.format === 'md' ||
            req?.url?.includes('format=md');
        if (isMarkdownRequested) {
            const mdContent = renderVideoWatchMarkdown(video, {
                channelName: channel.name,
                channelHref,
                description,
            });
            res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
            res.setHeader('X-Robots-Tag', 'noindex, follow');
            res.setHeader('Link', `<${watchUrl(video)}>; rel="canonical"`);
            res.setHeader('Vary', 'Accept');
            res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
            res.write(mdContent);
            res.end();
            return { props: {} };
        }
        res.setHeader('Vary', 'Accept');
        res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
        const indexable = isIndexableWatchVideo(video);
        return {
            props: {
                video: {
                    videoId: video.videoId,
                    source: video.source || null,
                    title: video.title,
                    rawTitle: video.rawTitle || video.title,
                    tags: Array.isArray(video.tags) ? video.tags : [],
                    type: video.type,
                    duration: video.duration || '',
                    views: video.views || '',
                    publishedAt: video.publishedAt || null,
                    thumbnail: video.thumbnail || null,
                    attributionUrl: video.attributionUrl || null,
                },
                channel,
                channelHref,
                description,
                canonical: watchPath(video),
                indexable,
                jsonLd: indexable
                    ? [
                        ...buildVideoJsonLd(video, { channelName: channel.name, channelHref, description }),
                        buildVideoWatchWebPageJsonLd(video),
                    ].filter(Boolean)
                    : [],
                chapters,
                channelVideos: usable(channelResult, CHANNEL_LIMIT),
                relatedVideos: usable(relatedResult, RELATED_LIMIT),
            },
        };
    } catch (error) {
        console.warn('[video-watch] catalog read failed:', error?.message || error);
        res.statusCode = 503;
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '120');
        return { props: { unavailable: true } };
    }
}

function Thumbnail({ videoId, size, vertical = false, catalogThumbnail, priority = false }) {
    return <ThumbnailImage video={{ videoId, thumbnail: catalogThumbnail }} size={size} vertical={vertical} priority={priority} />;
}

function VideoList({ title, videos }) {
    if (!videos?.length) return null;
    return (
        <section className="vl-watch-list vl-console-frame" aria-label={title}>
            <h2 className="vl-up-next-label vl-console-frame-title">{title}</h2>
            <ul>
                {videos.map(item => (
                    <li key={item.videoId}>
                        <Link href={item.href} className="vl-up-next-card">
                            <span className="vl-up-next-media">
                                <Thumbnail videoId={item.videoId} size="mqdefault" catalogThumbnail={item.thumbnail} />
                                {item.duration && <span className="vl-duration">{item.duration}</span>}
                            </span>
                            <span className="vl-up-next-copy">
                                <strong>{item.title}</strong>
                                <span>{item.meta}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function VideoWatchPage({ unavailable, video, channel, channelHref = null, description, canonical, indexable, jsonLd, chapters = [], channelVideos, relatedVideos }) {
    const router = useRouter();
    const { user } = useAvatar();
    const playbackQueue = useVideoLibraryQueue(user?.id);
    const queueIndex = playbackQueue.queue.items.findIndex(item => item.videoId === video?.videoId);
    const nextQueued = queueIndex >= 0 ? playbackQueue.queue.items[queueIndex + 1] : null;
    const nextVideo = queueIndex >= 0 ? nextQueued : (relatedVideos?.[0] || channelVideos?.[0]);
    const openQueuedVideo = item => { if (!item) return; setNavigationError(false); void router.push(`${item.href || watchPath(item)}?play=1`).then(success => { if (!success) setNavigationError(true); }).catch(() => setNavigationError(true)); };
    const iframeRef = useRef(null);
    const [miniPlayer, setMiniPlayer] = useState(false);
    const [quizMarkers, setQuizMarkers] = useState([]);
    useEffect(() => { setQuizMarkers([]); }, [video?.videoId, user?.id]);
    const [autoplayNext, setAutoplayNext] = useState(true);
    const [navigationError, setNavigationError] = useState(false);
    const attemptPlayback = router.query.play === '1';
    const rawSeekParam = Array.isArray(router.query.t) ? router.query.t[0] : router.query.t;
    const parsedSeek = Number.parseInt(String(rawSeekParam || '').replace(/s$/i, ''), 10);
    const initialSeekSeconds = Number.isFinite(parsedSeek) && parsedSeek > 0 ? parsedSeek : 0;
    useEffect(() => { setMiniPlayer(false); }, [video?.videoId]);
    // Meta Pixel ViewContent for the watched video (once per video per session).
    useEffect(() => {
        if (!video?.videoId || unavailable) return;
        import('../../../../../src/lib/meta/pixel')
            .then((m) => m.trackMetaViewContent({ id: video.videoId, kind: 'video', name: video.title }))
            .catch(() => {});
        import('../../../../../src/lib/reddit/pixel')
            .then((m) => m.trackRedditViewContent({ id: video.videoId, kind: 'video', name: video.title }))
            .catch(() => {});
    }, [video?.videoId, unavailable]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [shareState, setShareState] = useState('idle');
    const { ytError, errorInfo } = useYouTubeErrorManager({ active: Boolean(video) && !unavailable, videoId: video?.videoId, iframeRef, surface: 'VideoWatchPage', autoActionDelay: 0 });
    const tracking = useVideoLibraryWatchTracking({ iframeRef, video: { ...video, durationSeconds: durationSeconds(video?.duration) }, ownerId: user?.id, active: Boolean(video) && !unavailable && !ytError });
    // A visit after a lifecycle-flushed qualifying session asks the existing,
    // server-verified reward endpoint once; no client-side reward rule.
    useEffect(() => {
        if (tracking.status === 'ready') claimEarnedWatchReward(user?.id, video?.videoId, tracking.savedSeconds);
    }, [tracking.status, tracking.savedSeconds, user?.id, video?.videoId]);
    // Saved progress never changes the mounted iframe URL. Resume is an
    // explicit seek/play command, and only real provider PLAYING events earn time.
    const commandPlayer = (func, args = []) => iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }), PLAYER_ORIGIN);
    const resumeWatching = () => {
        if (document.hidden || !(tracking.resumeSeconds > 0)) return;
        commandPlayer('seekTo', [tracking.resumeSeconds, true]);
        commandPlayer('playVideo');
    };
    const closePlayer = () => { commandPlayer('pauseVideo'); setMiniPlayer(false); };
    // The library menu, minus its player settings (autoplay and captions
    // belong to the library's own player, not this page).
    const libraryMenu = getMenuConfig('video-library', null, {}, {});
    const menuItems = (libraryMenu.menuItems || [])
        .filter(item => item.type !== 'toggle' && !(item.type === 'section' && item.label === 'Settings'))
        .filter((item, index, items) => !(item.type === 'divider' && (index === items.length - 1 || items[index + 1]?.type === 'divider')));
    const menuConfig = { ...libraryMenu, menuItems };

    const header = (
        <div className="vl-header-area">
            <div className="vl-global-header">
                <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />
                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="left"
                    theme="dark"
                    user={null}
                    showProfile={false}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />
            </div>
        </div>
    );

    if (unavailable || !video) {
        return (
            <>
                <SEOHead title="Video Temporarily Unavailable" description="This Video Page Could Not Load Right Now. Try Again In A Minute." noindex />
                <div className="video-library-page">
                    <HubPageShell className="video-library" maxWidth={1760} header={header}>
                        <div className="vl-console-page">
                            <VideoLibraryWorkspaceHeader title="This Video Could Not Load Right Now" eyebrow="Video Library" emblem="play" />
                            <div className="vl-console-frame vl-empty-state">
                                <p>The Video Catalog Did Not Answer. Try Again In A Minute, Or Browse The Library.</p>
                                <Link href="/hub/video-library" className="vl-pill-button is-primary">Browse The Video Library</Link>
                            </div>
                        </div>
                    </HubPageShell>
                </div>
            </>
        );
    }

    const seconds = durationSeconds(video.duration);
    const views = formatViewCount(video.views);
    const published = readableDate(video.publishedAt);
    const typeLabel = VIDEO_TYPE_LABELS[video.type] || 'Poker';
    const libraryHref = `/hub/video-library?v=${encodeURIComponent(video.videoId)}`;

    const share = async () => {
        const url = watchUrl(video);
        try {
            if (typeof navigator !== 'undefined' && navigator.share) {
                await navigator.share({ title: video.title, url });
                setShareState('shared');
                return;
            }
            await navigator.clipboard.writeText(url);
            setShareState('copied');
        } catch (error) {
            if (error?.name === 'AbortError') return;
            setShareState('failed');
        }
    };

    const currentPath = watchPath(video);
    const videoTitle = String(video?.title || 'Poker Strategy Video').trim();

    const handleBridgePractice = () => {
        trackSeoFunnelEvent('seo_video_bridge_click', {
            action: 'practice',
            videoId: video.videoId,
        });
        openQuickSignup({
            unlockKey: 'video-practice',
            source: 'video-gto-bridge-practice',
            redirectPath: currentPath,
            eyebrow: 'Interactive Video To GTO Bridge',
            title: 'Practice This Strategy Spot In 107 GTO Games',
            subtitle: 'Create Your Free Smarter.Poker Account In 10 Seconds To Drill 107 Interactive GTO Games, Save Watch Progress, And Claim 500 Free Diamonds On Phone Verify.',
            benefits: [
                '100% Free Forever - Zero Credit Card Required',
                '107 Interactive GTO Training Games & Solver Drills',
                'Sync Saved Videos, Playlists & Study Streaks Across Devices',
            ],
        });
    };

    const handleBridgeBookmark = () => {
        try {
            const bookmarkEntry = {
                id: `video-bookmark-${video.videoId}`.slice(0, 80),
                kind: 'video-bookmark',
                toolSlug: 'video-bookmark',
                toolName: 'Video Study Bookmark',
                label: videoTitle,
                summaryText: videoTitle.slice(0, 320),
                path: currentPath,
                url: currentPath,
                savedAt: new Date().toISOString(),
            };
            const rawSaved = window.localStorage?.getItem('sp_saved_spots_v1');
            const parsedSaved = rawSaved ? JSON.parse(rawSaved) : [];
            const existingSaved = Array.isArray(parsedSaved) ? parsedSaved : [];
            const nextSaved = [
                bookmarkEntry,
                ...existingSaved.filter((item) => item && item.id !== bookmarkEntry.id),
            ].slice(0, 25);
            window.localStorage?.setItem('sp_saved_spots_v1', JSON.stringify(nextSaved));
        } catch (_) {
            /* ignore storage restrictions */
        }
        trackSeoFunnelEvent('seo_video_bridge_click', {
            action: 'bookmark',
            videoId: video.videoId,
        });
        openQuickSignup({
            unlockKey: 'video-bookmark',
            source: 'video-gto-bridge-bookmark',
            redirectPath: currentPath,
            eyebrow: 'Video Study Streak Sync',
            title: 'Bookmark Video & Track Study Streak Free',
            subtitle: 'Create Your Free Smarter.Poker Account In 10 Seconds To Save This Video Bookmark, Track Your Study Streak, And Claim 500 Free Diamonds On Phone Verify.',
            benefits: [
                '100% Free Forever - Zero Credit Card Required',
                'Auto-Sync Bookmarked Strategy Videos & Study Streaks',
                'Unlock 107 Interactive GTO Training Games & Pause Quizzes',
            ],
        });
    };

    return (
        <>
            <SEOHead
                title={`${video.title} | ${channel.name}`}
                description={description}
                canonical={canonical}
                ogImage={videoThumbnailUrl(video)}
                ogType="video.other"
                noindex={!indexable}
                jsonLd={jsonLd}
            >
                {indexable && (
                    <>
                        <meta key="og-video" property="og:video" content={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}`} />
                        <meta key="og-video-url" property="og:video:url" content={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}`} />
                        <meta key="og-video-secure-url" property="og:video:secure_url" content={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}`} />
                        <meta key="og-video-type" property="og:video:type" content="text/html" />
                        <meta key="og-video-width" property="og:video:width" content={seconds > 0 && seconds <= 180 ? '405' : '1280'} />
                        <meta key="og-video-height" property="og:video:height" content="720" />
                    </>
                )}
            </SEOHead>
            <div className="video-library-page">
                <HubPageShell className="video-library" maxWidth={1760} header={header}>
                    <article className="vl-watch-page vl-console-page" data-video-id={video.videoId}>
                        <nav className="vl-breadcrumbs" aria-label="Breadcrumb">
                            <Link href="/hub">World Hub</Link>
                            <span aria-hidden="true">/</span>
                            <Link href="/hub/video-library">Video Library</Link>
                            <span aria-hidden="true">/</span>
                            <span aria-current="page">{video.title}</span>
                        </nav>

                        <div className="vl-watch-page-grid">
                            <div className="vl-watch-page-main">
                                <div data-tutorial="watch-player" className={`vl-player-stage vl-watch-page-player${miniPlayer ? ' is-mini-player' : ''}${seconds > 0 && seconds <= 180 ? ' is-vertical-player' : ''}`}>
                                    <iframe
                                        key={video.videoId}
                                        ref={iframeRef}
                                        onLoad={event => subscribeWatchPlayer(event.currentTarget, attemptPlayback)}
                                        src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=0&rel=0&playsinline=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker')}`}
                                        title={video.title}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                                        referrerPolicy="strict-origin-when-cross-origin"
                                        allowFullScreen
                                    />
                                    {ytError && <div className="vl-playback-error" role="alert"><p>{errorInfo?.description}</p><button type="button" onClick={closePlayer}>Close Player</button></div>}
                                    {miniPlayer && <div className="vl-mini-controls"><button type="button" onClick={() => setMiniPlayer(false)}>Expand Player</button><button type="button" onClick={closePlayer}>Close Player</button></div>}
                                </div>
                                <WatchPlaybackTools key={`tools:${video.videoId}:${user?.id || 'anonymous'}`} iframeRef={iframeRef} active={!ytError} attemptPlayback={attemptPlayback}
                                    initialSeekSeconds={initialSeekSeconds}
                                    onMarkersChange={setQuizMarkers}
                                    chapters={chapters}
                                    duration={seconds} nextTitle={nextVideo?.title}
                                    onNext={() => openQueuedVideo(queueIndex >= 0 ? playbackQueue.advance(video.videoId) : nextVideo)}
                                    autoplay={autoplayNext} onAutoplayChange={setAutoplayNext}
                                    mini={miniPlayer} onMiniChange={setMiniPlayer} />
                                {VIDEO_LIBRARY_POKER_TYPES.includes(video.type) && <PauseQuiz key={`quiz:${video.videoId}:${user?.id || 'anonymous'}`} iframeRef={iframeRef} videoId={video.videoId} active={!ytError} markers={quizMarkers} chapters={chapters} />}
                                {tracking.status === 'ready' && tracking.resumeSeconds > 0 && <button type="button" className="vl-pill-button" onClick={resumeWatching}>Resume Saved Position</button>}
                                <WatchTracking tracking={tracking} ownerId={user?.id} returnPath={watchPath(video)} />

                                {playbackQueue.error && <p role="alert">{playbackQueue.error}</p>}
                                {navigationError && <p role="alert">The Next Video Could Not Open. Choose A Video Below To Try Again.</p>}
                                <VideoLibraryWorkspaceHeader id="vl-watch-title" title={video.title} eyebrow={typeLabel} emblem="play" helpId="watch" helpTitle="Watch Page" helpSteps={WATCH_HELP_STEPS} />
                                <section className="vl-info-copy vl-console-frame" data-tutorial="watch-title" aria-label="Video Details">
                                    <p className="vl-info-meta vl-console-watch-meta">{[views, published, readableDuration(seconds)].filter(Boolean).map(item => <span key={item}>{item}</span>)}</p>
                                    <div className="vl-info-channel">
                                        <span className="vl-avatar" aria-hidden="true">
                                            {channel.logo ? <img src={channel.logo} alt="" loading="lazy" decoding="async" /> : <span>{channel.initials}</span>}
                                        </span>
                                        {channelHref ? <Link className="vl-info-source vl-channel-link" href={channelHref}>{channel.name}</Link> : <span className="vl-info-source">{channel.name}</span>}
                                    </div>
                                    <PlayerLinks video={video} />
                                </section>

                                <div className="vl-hud" role="group" aria-label="Video Actions" data-tutorial="watch-actions">
                                    <Link href={videoLibrarySocialShareHref(video)} className="vl-hud-link">Share To Feed</Link>
                                    <button type="button" disabled={!(relatedVideos[0] || channelVideos[0])} onClick={() => playbackQueue.enqueueNext(relatedVideos[0] || channelVideos[0], video)}>Queue Next Video</button>
                                    <Link href={libraryHref} rel="nofollow" className="vl-hud-link is-primary">Save, Playlists And Training</Link>
                                    <button type="button" onClick={share}>
                                        {shareState === 'copied' ? 'Link Copied' : shareState === 'failed' ? 'Copy Failed' : 'Share'}
                                    </button>
                                    <a
                                        className="vl-hud-link"
                                        href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        Watch On YouTube
                                    </a>
                                </div>

                                <section className="vl-watch-about" aria-labelledby="vl-watch-about-title">
                                    <h2 id="vl-watch-about-title">About This Video</h2>
                                    <WatchDescription key={video.videoId} text={description} />
                                    <dl>
                                        <div><dt>Channel</dt><dd>{channelHref ? <Link href={channelHref}>{channel.name}</Link> : channel.name}</dd></div>
                                        <div><dt>Type</dt><dd><Link href={`/hub/video-library?type=${encodeURIComponent(video.type)}`} rel="nofollow">{typeLabel}</Link></dd></div>
                                        {published && <div><dt>Published</dt><dd>{published}</dd></div>}
                                        {seconds > 0 && <div><dt>Length</dt><dd>{readableDuration(seconds)}</dd></div>}
                                        {views && <div><dt>Views On YouTube</dt><dd>{views.replace(/\s*Views$/i, '')}</dd></div>}
                                    </dl>
                                </section>
                                {!user?.id && (
                                    <section
                                        data-testid="video-gto-practice-bridge"
                                        aria-labelledby="vl-gto-bridge-title"
                                        style={{
                                            marginTop: 18,
                                            padding: '18px 20px',
                                            background: '#0b1120',
                                            border: '1px solid #1e3a5f',
                                            borderRadius: 0,
                                            boxSizing: 'border-box',
                                            width: '100%',
                                            maxWidth: '100%',
                                            overflowX: 'hidden',
                                        }}
                                    >
                                        <p
                                            style={{
                                                margin: '0 0 6px',
                                                fontSize: 11,
                                                fontWeight: 700,
                                                letterSpacing: '0.12em',
                                                color: '#38bdf8',
                                            }}
                                        >
                                            INTERACTIVE VIDEO TO GTO BRIDGE
                                        </p>
                                        <h2
                                            id="vl-gto-bridge-title"
                                            style={{
                                                margin: '0 0 8px',
                                                fontSize: 20,
                                                fontWeight: 700,
                                                lineHeight: 1.25,
                                                color: '#f8fafc',
                                            }}
                                        >
                                            Practice This Strategy Spot In 107 GTO Games
                                        </h2>
                                        <p
                                            style={{
                                                margin: 0,
                                                fontSize: 14,
                                                lineHeight: 1.5,
                                                color: '#cbd5e1',
                                            }}
                                        >
                                            Turn This Hand Study Into Real Table Reps. Drill Matching Spots Across 107 Interactive GTO Games Or Bookmark This Video To Track Your Study Streak Free.
                                        </p>
                                        <div
                                            style={{
                                                display: 'flex',
                                                flexWrap: 'wrap',
                                                gap: 12,
                                                marginTop: 14,
                                                maxWidth: '100%',
                                            }}
                                        >
                                            <button
                                                type="button"
                                                data-testid="video-bridge-practice-cta"
                                                onClick={handleBridgePractice}
                                                style={{
                                                    minHeight: 44,
                                                    padding: '10px 16px',
                                                    background: '#2563eb',
                                                    color: '#ffffff',
                                                    border: '1px solid #38bdf8',
                                                    borderRadius: 0,
                                                    fontSize: 14,
                                                    fontWeight: 700,
                                                    lineHeight: 1.25,
                                                    cursor: 'pointer',
                                                    boxSizing: 'border-box',
                                                    maxWidth: '100%',
                                                }}
                                            >
                                                Practice Free In 107 GTO Games
                                            </button>
                                            <button
                                                type="button"
                                                data-testid="video-bridge-bookmark-cta"
                                                onClick={handleBridgeBookmark}
                                                style={{
                                                    minHeight: 44,
                                                    padding: '10px 16px',
                                                    background: '#0f172a',
                                                    color: '#38bdf8',
                                                    border: '1px solid #1e3a5f',
                                                    borderRadius: 0,
                                                    fontSize: 14,
                                                    fontWeight: 700,
                                                    lineHeight: 1.25,
                                                    cursor: 'pointer',
                                                    boxSizing: 'border-box',
                                                    maxWidth: '100%',
                                                }}
                                            >
                                                Bookmark Video &amp; Track Study Streak
                                            </button>
                                        </div>
                                    </section>
                                )}
                                {/* Below-the-fold account panels mount near the viewport, so
                                    their painted plates are not fetched before a phone scrolls. */}
                                <DeferUntilNear style={{ marginTop: 18 }} placeholderHeight={740}>
                                    <SmarterAccountUnlockGate
                                        variant="video-drill"
                                        context="video-library-watch"
                                        redirectPath={watchPath(video)}
                                    />
                                </DeferUntilNear>
                                <DeferUntilNear style={{ marginTop: 18 }} placeholderHeight={390}>
                                    <SmarterConversionCta
                                        compact
                                        eyebrow="Free Smarter.Poker Account"
                                        title="Save Poker Study Playlists, Track Watched Hands & Drill GTO Free"
                                        description="Join Smarter.Poker Free To Bookmark Strategy Videos, Earn Watch Rewards, And Practice 107 Interactive GTO Training Games."
                                        primaryLabel="Create Free Account"
                                        primaryHref={`/auth/signup?redirect=${encodeURIComponent(watchPath(video))}&src=video-watch`}
                                        secondaryLabel="Sign In"
                                        secondaryHref={`/auth/login?redirect=${encodeURIComponent(watchPath(video))}`}
                                    />
                                </DeferUntilNear>
                            </div>

                            <aside className="vl-watch-page-side" data-tutorial="watch-more">
                                <VideoQueue currentVideoId={video.videoId} ownerId={user?.id} onPlay={openQueuedVideo} />
                                <StudyStatus />
                                <VideoList title={`More From ${channel.name}`} videos={channelVideos} />
                                <VideoList title="Related Videos" videos={relatedVideos} />
                                <section className="vl-console-frame" aria-label="Related Free Poker Tools And Lessons" style={{ marginTop: 14, padding: 14 }}>
                                    <h3 className="vl-console-frame-title" style={{ marginTop: 0 }}>Related Free Tools &amp; Lessons</h3>
                                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8, fontSize: 13 }}>
                                        <li><Link href="/hub/poker-academy">Zero-To-Hero Free Poker Academy</Link></li>
                                        <li><Link href="/hub/poker-academy/lessons">20 Free Beginner Poker Lessons</Link></li>
                                        <li><Link href="/learn/best-poker-players-of-all-time">Best Poker Players Of All Time</Link></li>
                                        <li><Link href="/tools/poker-odds-calculator">Free Poker Odds Calculator</Link></li>
                                        <li><Link href="/poker-series/2027">2027 Poker Series Schedules</Link></li>
                                    </ul>
                                </section>
                                <Link href="/hub/video-library" className="vl-show-more">Browse The Full Video Library</Link>
                            </aside>
                        </div>
                    </article>
                </HubPageShell>
            </div>
        </>
    );
}
