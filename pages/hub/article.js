/**
 * Single Article Page
 */
import { serviceRoleKeyOrNull } from '../../src/lib/server/serviceRoleKey';
import {
    POKER_NEWS_API_TTL_MS,
    readThroughPokerNewsCache,
} from '../../src/lib/news/pokerNewsCache.mjs';
import SEOHead from '../../src/components/seo/SEOHead';
import Head from 'next/head';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Clock, Eye, Calendar, Share2, Bookmark, User, BookOpen, ExternalLink } from 'lucide-react';
import { supabase } from '../../src/lib/supabase';
import { getAccessToken, getAuthUser } from '../../src/lib/authUtils';
import { newsImageUrl } from '../../src/lib/security/imageHosts.js';
import { newsImageFallback } from '../../src/components/news/newsImageFallback';
import toast from '../../src/stores/toastStore';
import { addNewsBookmark, removeNewsBookmark, isArticleBookmarked } from '../../src/services/newsBookmarks';
import {
    addToReadLater,
    removeFromReadLater,
    isInReadLater,
    getLocalReadLaterMeta,
    saveLocalReadLaterMeta,
    toLocalReadLaterRow
} from '../../src/services/newsReadLater';

// God-Mode Stack
import PageTransition from '../../src/components/transitions/PageTransition';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import StoryConnections from '../../src/components/news/StoryConnections';
import { measuredReadMinutes, pictureCredit, topicLabel } from '../../src/lib/news/storyDesk.mjs';
import NewsletterCaptureBar from '../../src/components/news/NewsletterCaptureBar';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { buildArticleEditorialContext } from '../../src/lib/seo/articleEditorialContext.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import { hasOriginalRecap, readableSourceUrl, storyShareUrl } from '../../src/lib/news/storyLinks.mjs';
import { trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';

const ArticleReaderModal = dynamic(() => import('../../src/components/social/ArticleReaderModal'), { ssr: false });
const FALLBACK_HERO_IMAGE = '/api/news/email-image?fallback=1&m=hero';
const FALLBACK_THUMB_IMAGE = '/api/news/email-image?fallback=1&m=thumb';

function normalizeComparableText(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function buildDisplayParagraphs(article) {
    if (!article) return [];
    const normTitle = normalizeComparableText(article.title);
    const seen = new Set();
    const out = [];
    const candidates = [
        // Our own recap opens the story itself; a publisher blurb above it would repeat it.
        ...(hasOriginalRecap(article) ? [] : [article.summary || '', article.excerpt || '']),
        ...String(article.content || '').split('\n'),
    ];
    for (const raw of candidates) {
        const cleaned = String(raw || '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const norm = normalizeComparableText(cleaned);
        if (!norm || norm === normTitle || seen.has(norm)) continue;
        seen.add(norm);
        out.push(cleaned);
    }
    return out;
}

// Guest bookmarks share the same localStorage key as /hub/news so the two
// surfaces stay in sync (news.js loads this key on mount).
const GUEST_BOOKMARKS_KEY = 'news_bookmarks';

function readGuestBookmarks() {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(GUEST_BOOKMARKS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch (e) {
        console.warn('[article.js] Failed to read guest bookmarks:', e?.message || e);
        return [];
    }
}

function writeGuestBookmarks(list) {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(GUEST_BOOKMARKS_KEY, JSON.stringify(list));
    } catch (e) {
        console.warn('[article.js] Failed to persist guest bookmarks:', e?.message || e);
    }
}

// Guest "read later" queue. Mirrors the guest-bookmark fallback above and uses
// the same key/shape (a JSON array of article ids) that newsReadLater's signed-in
// path stores in `news_read_later`, so /hub/news?filter=later can read either.
const GUEST_READ_LATER_KEY = 'news_read_later';

function readGuestReadLater() {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(GUEST_READ_LATER_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch (e) {
        console.warn('[article.js] Failed to read guest read-later queue:', e?.message || e);
        return [];
    }
}

function writeGuestReadLater(list) {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(GUEST_READ_LATER_KEY, JSON.stringify(list));
    } catch (e) {
        console.warn('[article.js] Failed to persist guest read-later queue:', e?.message || e);
    }
}

// Absolute origin used for canonical/JSON-LD URLs (schema.org wants absolute
// URLs). Matches the fallback already used by handleShare below.
const SITE_ORIGIN = 'https://smarter.poker';

/**
 * Build the schema.org NewsArticle payload for the current row.
 *
 * Only fields that actually exist on the article are emitted — no placeholder
 * authors, dates or images. Returns null when there is nothing real to describe.
 */
function buildNewsArticleJsonLd(article) {
    if (!article?.id || !article?.title) return null;

    const url = `${SITE_ORIGIN}/hub/article?id=${encodeURIComponent(article.id)}`;
    const articleNode = {
        '@type': 'NewsArticle',
        '@id': `${url}#article`,
        headline: String(article.title),
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        inLanguage: 'en-US',
        speakable: {
            '@type': 'SpeakableSpecification',
            cssSelector: ['h1', '.article-content p:first-of-type'],
        },
    };

    const description = (article.summary || article.excerpt || article.content || '').replace(/\s+/g, ' ').trim();
    if (description) articleNode.description = description.slice(0, 300);
    if (article.image_url) articleNode.image = [article.image_url];
    if (article.published_at) articleNode.datePublished = article.published_at;
    if (article.updated_at) articleNode.dateModified = article.updated_at;
    if (article.category) articleNode.articleSection = String(article.category);
    if (hasOriginalRecap(article)) {
        articleNode.author = { '@type': 'Organization', name: 'Smarter.Poker' };
        if (readableSourceUrl(article)) articleNode.isBasedOn = article.source_url;
    } else if (article.source_name) {
        articleNode.author = { '@type': 'Organization', name: String(article.source_name) };
    }
    articleNode.publisher = { '@type': 'Organization', '@id': `${SITE_ORIGIN}/#organization`, name: 'Smarter.Poker', url: SITE_ORIGIN };

    const breadcrumbNode = {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_ORIGIN}/` },
            { '@type': 'ListItem', position: 2, name: 'Poker News', item: `${SITE_ORIGIN}/hub/news` },
            { '@type': 'ListItem', position: 3, name: String(article.title).slice(0, 80), item: url },
        ],
    };

    return {
        '@context': 'https://schema.org',
        '@graph': [articleNode, breadcrumbNode],
    };
}

// Escape '<' so the serialized JSON can never terminate the <script> block it
// lives in (e.g. a headline containing "</script>").
function serializeJsonLd(obj) {
    return JSON.stringify(obj).replace(/</g, '\\u003c');
}

// Bookmarks made from this page before it moved to `news_bookmarks` live in the
// legacy `article_bookmarks` table. Read it as a fallback (and migrate the row
// forward) so pre-existing bookmarks are not silently orphaned.
async function hasLegacyBookmark(userId, articleId) {
    try {
        const { data, error } = await supabase
            .from('article_bookmarks')
            .select('id')
            .eq('user_id', userId)
            .eq('article_id', articleId)
            .maybeSingle();
        if (error) return false;
        return !!data;
    } catch (e) {
        console.warn('[article.js] Legacy bookmark lookup failed:', e?.message || e);
        return false;
    }
}

async function removeLegacyBookmark(userId, articleId) {
    try {
        const { error } = await supabase
            .from('article_bookmarks')
            .delete()
            .eq('user_id', userId)
            .eq('article_id', articleId);
        if (error) console.warn('[article.js] Legacy bookmark cleanup failed:', error.message);
    } catch (e) {
        console.warn('[article.js] Legacy bookmark cleanup failed:', e?.message || e);
    }
}

const ARTICLE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Next.js gives an array for a repeated query key (?id=a&id=b); the article lookup needs one string.
function firstQueryValue(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    return typeof raw === 'string' ? raw.trim() : '';
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        // Fixed zone: the server runs in UTC, so a local date differed from the one the browser
        // rendered and React threw the whole page away and drew it again.
        timeZone: 'America/Chicago'
    });
}

const ARTICLE_DETAIL_SELECT = 'id, title, summary, content, excerpt, source_name, source_url, source_icon, image_url, image_caption, category, tags, published_at, scraped_at, updated_at, social_post_id, view_count, author_name, is_featured, is_published, read_time, views, slug, source_box, is_archived';

let _articleSsrDb = null;
let _articleSsrDbKey = '';

async function getArticleSsrClient(supabaseUrl, supabaseKey) {
    const ck = `${supabaseUrl}|${supabaseKey}`;
    if (!_articleSsrDb || _articleSsrDbKey !== ck) {
        const { createClient } = await import('../../src/lib/supabaseServerClient');
        _articleSsrDb = createClient(supabaseUrl, supabaseKey, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
        _articleSsrDbKey = ck;
    }
    return _articleSsrDb;
}

export async function getServerSideProps({ query = {}, res }) {
    const id = firstQueryValue(query.id);
    const slug = firstQueryValue(query.slug);

    if (!id && !slug) {
        res.setHeader('Cache-Control', 'public, s-maxage=60');
        return { props: { initialArticle: null, initialRelated: [] } };
    }
    if (id && !ARTICLE_UUID_RE.test(id)) {
        res.statusCode = 404;
        res.setHeader('Cache-Control', 'public, s-maxage=60');
        return { props: { initialArticle: null, initialRelated: [] } };
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = serviceRoleKeyOrNull('page:hub/article');
    if (!supabaseUrl || !supabaseKey) {
        res.statusCode = 503;
        res.setHeader('Retry-After', '300');
        res.setHeader('Cache-Control', 'no-store');
        return { props: { initialArticle: null, initialRelated: [], initialError: 'Article service temporarily unavailable' } };
    }

    try {
        const db = await getArticleSsrClient(supabaseUrl, supabaseKey);
        const cacheKey = id ? `article:id:${id}` : `article:slug:${slug}`;
        const cachedOutcome = await readThroughPokerNewsCache(
            db,
            cacheKey,
            POKER_NEWS_API_TTL_MS,
            async () => {
                let q = db.from('poker_news').select(ARTICLE_DETAIL_SELECT).eq('is_published', true);
                q = id ? q.eq('id', id) : q.eq('slug', slug);
                const { data: row, error: err } = await q
                    .order('published_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (err) {
                    return { article: null, initialRelated: [], errorMessage: err.message || 'Failed to load article' };
                }
                if (!row) {
                    return { article: null, initialRelated: [], errorMessage: null };
                }
                let relatedRows = [];
                if (row.category) {
                    const { data: rel } = await db
                        .from('poker_news')
                        .select('id, title, image_url, slug, source_url')
                        .eq('category', row.category)
                        .eq('is_published', true)
                        .neq('id', row.id)
                        .order('published_at', { ascending: false })
                        .limit(3);
                    if (Array.isArray(rel)) relatedRows = rel;
                }
                return { article: row, initialRelated: relatedRows, errorMessage: null };
            },
            { shouldCache: (outcome) => !outcome?.errorMessage }
        );

        if (cachedOutcome.errorMessage) {
            res.statusCode = 503;
            res.setHeader('Retry-After', '300');
            res.setHeader('Cache-Control', 'no-store');
            return { props: { initialArticle: null, initialRelated: [], initialError: cachedOutcome.errorMessage } };
        }
        if (!cachedOutcome.article) {
            res.statusCode = 404;
            res.setHeader('Cache-Control', 'public, s-maxage=60');
            return { props: { initialArticle: null, initialRelated: [], initialError: null } };
        }

        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
        return {
            props: {
                initialArticle: cachedOutcome.article,
                initialRelated: cachedOutcome.initialRelated,
                initialError: null,
                venueStats: await getVenueStatsProps(),
            },
        };
    } catch {
        res.statusCode = 503;
        res.setHeader('Retry-After', '300');
        res.setHeader('Cache-Control', 'no-store');
        return { props: { initialArticle: null, initialRelated: [], initialError: 'Failed to load article' } };
    }
}

function ArticlePage({ initialArticle = null, initialRelated = [], initialError = null }) {
    // This page's room-count read (its venueStats prop, venueStatsContext).
    const roomLabel = useRoomLabel();
    const router = useRouter();
    const id = firstQueryValue(router.query.id);
    const slug = firstQueryValue(router.query.slug);
    const [menuOpen, setMenuOpen] = useState(false);
    const [article, setArticle] = useState(initialArticle);
    const [loading, setLoading] = useState(!initialArticle && !initialError && Boolean(id || slug));
    const [error, setError] = useState(initialError);
    const [related, setRelated] = useState(initialRelated);
    const [isBookmarked, setIsBookmarked] = useState(false);
    const [isReadLater, setIsReadLater] = useState(false);
    const [userId, setUserId] = useState(null);
    const [readerOpen, setReaderOpen] = useState(false);
    // Every article load takes a ticket; only the newest load may touch state, so a slow response
    // for the previous story can never replace the one the reader just opened.
    const fetchSeqRef = useRef(0);

    const menuConfig = getMenuConfig('article', null, {}, {});

    useEffect(() => {
        try {
            const user = getAuthUser();
            if (user?.id) setUserId(user.id);
        } catch (e) {
            console.warn('[article.js]', e);
        }
    }, []);

    const fetchRelated = useCallback(async (category, excludeId, seq) => {
        try {
            const { data } = await supabase
                .from('poker_news')
                .select('id, title, image_url, slug, source_url')
                .eq('category', category)
                .eq('is_published', true)
                .neq('id', excludeId)
                .order('published_at', { ascending: false })
                .limit(3);
            if (data && seq === fetchSeqRef.current) setRelated(data);
        } catch (e) {
            console.warn('[article.js]', e);
        }
    }, []);

    const fetchArticle = useCallback(async () => {
        const seq = ++fetchSeqRef.current;
        setLoading(true);
        setError(null);
        // Per-story state belongs to the previous story until the new one loads; clear it so a
        // bookmark or read-later toggle can never act on another article's saved state.
        setRelated([]);
        setIsBookmarked(false);
        setIsReadLater(false);
        setReaderOpen(false);
        try {
            if ((id && !ARTICLE_UUID_RE.test(id)) || (!id && !slug)) {
                // A malformed id can never match a row; Postgres would reject it as a uuid syntax error.
                setArticle(null);
                return;
            }
            let query = supabase.from('poker_news').select(ARTICLE_DETAIL_SELECT).eq('is_published', true);

            if (id) {
                query = query.eq('id', id);
            } else {
                query = query.eq('slug', slug);
            }

            const { data, error: fetchError } = await query
                .order('published_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (seq !== fetchSeqRef.current) return;

            if (fetchError) {
                console.warn('Failed to fetch article:', fetchError.message);
                setError(fetchError.message || 'Failed to load article');
                setArticle(null);
            } else if (data) {
                setArticle(data);
                // Fetch related articles
                fetchRelated(data.category, data.id, seq);
            } else {
                setArticle(null);
            }
        } catch (e) {
            if (seq !== fetchSeqRef.current) return;
            console.warn('Failed to fetch article:', e);
            setError(e?.message || 'Failed to load article');
            setArticle(null);
        } finally {
            if (seq === fetchSeqRef.current) setLoading(false);
        }
    }, [id, slug, fetchRelated]);

    useEffect(() => {
        if (!router.isReady) return;
        if (initialArticle && ((id && initialArticle.id === id) || (!id && slug && initialArticle.slug === slug))) {
            setArticle(initialArticle);
            setRelated(initialRelated);
            setLoading(false);
            return;
        }
        if (id || slug) {
            fetchArticle();
        } else {
            // No identifying params — show the not-found state instead of an
            // infinite skeleton, and retire any lookup still in flight for a previous story.
            fetchSeqRef.current += 1;
            setArticle(null);
            setLoading(false);
        }
    }, [router.isReady, id, slug, fetchArticle, initialArticle, initialRelated]);

    // Count the view once the story is on screen, however it got there. This used to live in
    // the client fetch, which a server-rendered visit (every shared link) never runs, so almost
    // every story read "0 Views".
    const countedViewRef = useRef(null);
    useEffect(() => {
        if (!article?.id || countedViewRef.current === article.id) return;
        countedViewRef.current = article.id;
        const accessToken = getAccessToken();
        fetch('/api/news/articles', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({ id: article.id }),
            keepalive: true,
        }).catch((e) => console.warn('[article.js] View tracking failed:', e?.message || e));
    }, [article?.id]);

    // A news link opens straight to the full story (Dan, 2026-12-18): no "Read Full Story" tap.
    // Our own recap is already the full story on this page; otherwise the publisher's opens.
    // If the publisher's page cannot be served (retired story, timeout), the reader closes again
    // so the visitor lands on our summary instead of an error. Back also returns to the summary.
    const externalSourceUrl = readableSourceUrl(article);
    const opensInReader = Boolean(externalSourceUrl) && !hasOriginalRecap(article);
    useEffect(() => {
        if (!article?.id || !opensInReader) return;
        // The reader's own "About" button: they came for this page.
        if (router.query.view === 'summary') return;
        const controller = new AbortController();
        setReaderOpen(true);
        fetch(`/api/proxy?url=${encodeURIComponent(externalSourceUrl)}`, { signal: controller.signal })
            .then((res) => {
                const isPage = res.ok && /text\/html/i.test(res.headers.get('content-type') || '');
                if (!isPage) {
                    setReaderOpen(false);
                    trackSeoFunnelEvent('news_reader_failed', {
                        article_id: article.id,
                        source_host: new URL(externalSourceUrl).hostname,
                        status: res.status,
                    });
                }
                // Only the verdict is needed; the reader frame loads the page itself.
                controller.abort();
            })
            .catch(() => { /* aborted, or offline: the reader shows its own state */ });
        return () => controller.abort();
    }, [article?.id, externalSourceUrl, opensInReader, router.query.view]);

    // Load the next story's page while this one is being read, so "Next Story" opens at once.
    const nextStory = related[0] || null;
    const nextSourceUrl = readableSourceUrl(nextStory);
    useEffect(() => {
        if (!readerOpen || !nextSourceUrl) return undefined;
        const timer = setTimeout(() => {
            // The answer is kept at the edge nearest this visitor, where the next open will look.
            fetch(`/api/proxy?url=${encodeURIComponent(nextSourceUrl)}`, { priority: 'low', headers: { 'X-Reader-Prewarm': '1' } }).catch(() => {});
        }, 3000);
        return () => clearTimeout(timer);
    }, [readerOpen, nextSourceUrl]);

    const openNextStory = () => {
        if (!nextStory) return;
        // Closing the reader hands back its Back-gesture history entry. Navigate only after that
        // lands, or the pop would undo the navigation.
        let gone = false;
        const go = () => {
            if (gone) return;
            gone = true;
            setTimeout(() => { void router.push(`/hub/article?id=${nextStory.id}`); }, 0);
        };
        window.addEventListener('popstate', go, { once: true });
        setTimeout(go, 600);
        setReaderOpen(false);
    };

    useEffect(() => {
        if (!article?.id) return;
        let cancelled = false;
        const check = async () => {
            try {
                if (userId) {
                    let bookmarked = await isArticleBookmarked(userId, article.id);
                    if (!bookmarked && (await hasLegacyBookmark(userId, article.id))) {
                        bookmarked = true;
                        // One-time forward migration so /hub/news sees it too.
                        const migrated = await addNewsBookmark(userId, article.id, {
                            title: article.title,
                            url: article.source_url,
                            source: article.source_name,
                            thumbnail: article.image_url
                        });
                        if (migrated) await removeLegacyBookmark(userId, article.id);
                    }
                    if (!cancelled) setIsBookmarked(bookmarked);
                } else {
                    const list = readGuestBookmarks();
                    if (!cancelled) setIsBookmarked(list.some((x) => String(x) === String(article.id)));
                }
            } catch (e) {
                console.warn('[article.js]', e);
            }
        };
        check();
        return () => {
            cancelled = true;
        };
    }, [userId, article?.id]);

    // Read-later membership. Kept separate from the bookmark check above so a
    // failure in one never hides the other control's true state.
    useEffect(() => {
        if (!article?.id) return;
        let cancelled = false;
        const check = async () => {
            try {
                if (userId) {
                    const saved = await isInReadLater(userId, article.id);
                    if (!cancelled) setIsReadLater(saved);
                } else {
                    const list = readGuestReadLater();
                    if (!cancelled) setIsReadLater(list.some((x) => String(x) === String(article.id)));
                }
            } catch (e) {
                console.warn('[article.js]', e);
            }
        };
        check();
        return () => {
            cancelled = true;
        };
    }, [userId, article?.id]);

    const handleReadLater = async () => {
        if (!article?.id) return;
        const articleId = article.id;
        try {
            if (isReadLater) {
                if (userId) await removeFromReadLater(userId, articleId);
                writeGuestReadLater(readGuestReadLater().filter((x) => String(x) !== String(articleId)));
                saveLocalReadLaterMeta(
                    getLocalReadLaterMeta().filter((r) => String(r.article_id) !== String(articleId))
                );
                setIsReadLater(false);
                toast.success('Removed From Read Later');
            } else {
                if (userId) {
                    await addToReadLater(userId, articleId, {
                        title: article.title,
                        url: article.source_url,
                        source: article.source_name,
                        thumbnail: article.image_url
                    });
                }
                // Guest storage is for GUESTS only. Writing it while signed in
                // left one account's saved article ids and titles in the browser
                // for whoever used it next — on a shared machine the next signed
                // -out visitor would see them in Read Later. Signed-in users get
                // their list (with metadata) back from addToReadLater/getReadLater,
                // so the local copy buys nothing.
                if (!userId) {
                    const list = readGuestReadLater();
                    if (!list.some((x) => String(x) === String(articleId))) {
                        writeGuestReadLater([...list, articleId]);
                    }
                    // Cache the columns /hub/news needs to RENDER this saved story.
                    // The id array alone is not enough there: the feed is paginated,
                    // so an article saved from this page is usually not in the page
                    // of rows /hub/news has loaded, and the queue would silently drop
                    // it. Real values from the row on screen only — nothing invented.
                    saveLocalReadLaterMeta([
                        toLocalReadLaterRow(articleId, article),
                        ...getLocalReadLaterMeta().filter((r) => String(r.article_id) !== String(articleId))
                    ]);
                }
                setIsReadLater(true);
                toast.success('Saved To Read Later');
            }
        } catch {
            toast.error('Failed To Update Read Later');
        }
    };

    const handleBookmark = async () => {
        if (!article?.id) return;
        const articleId = article.id;
        try {
            if (isBookmarked) {
                if (userId) {
                    await removeNewsBookmark(userId, articleId);
                    // Clear any legacy row too, or it would resurrect on reload.
                    await removeLegacyBookmark(userId, articleId);
                } else {
                    writeGuestBookmarks(readGuestBookmarks().filter((x) => String(x) !== String(articleId)));
                }
                setIsBookmarked(false);
                toast.success('Bookmark Removed');
            } else {
                if (userId) {
                    await addNewsBookmark(userId, articleId, {
                        title: article.title,
                        url: article.source_url,
                        source: article.source_name,
                        thumbnail: article.image_url
                    });
                } else {
                    const list = readGuestBookmarks();
                    if (!list.some((x) => String(x) === String(articleId))) {
                        writeGuestBookmarks([...list, articleId]);
                    }
                }
                setIsBookmarked(true);
                toast.success('Article Bookmarked');
            }
        } catch {
            toast.error('Failed To Update Bookmark');
        }
    };

    const handleShare = async () => {
        if (!article) return;
        // Never window.location: that would pass on the tags of whatever link this visitor used.
        const url = storyShareUrl(article.id);
        if (typeof navigator !== 'undefined' && navigator.share) {
            try {
                await navigator.share({
                    title: article.title,
                    url
                });
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return; // User dismissed the share sheet
                // Fall through to clipboard fallback
            }
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(url);
                toast.success('Link Copied To Clipboard');
            } catch {
                toast.error('Could Not Copy Link');
            }
        } else {
            toast.error('Sharing Not Supported On This Device');
        }
    };

    if (loading) {
        return (
            <>
                <SEOHead
                    title="Poker News Article"
                    description="Read poker news, tournament coverage, and strategy articles on Smarter.Poker."
                    noindex={true}
                />
                <div style={{ minHeight: '100vh', background: '#0a0a12', paddingBottom: 70 }}>
                <style jsx>{`
                    @keyframes art-shimmer {
                        0% {
                            background-position: -800px 0;
                        }
                        100% {
                            background-position: 800px 0;
                        }
                    }
                    .art-skel {
                        background-image: linear-gradient(90deg, rgba(255, 255, 255, 0.04) 0%, rgba(255, 255, 255, 0.1) 50%, rgba(255, 255, 255, 0.04) 100%);
                        background-size: 800px 100%;
                        animation: art-shimmer 1.4s ease-in-out infinite;
                        border-radius: 6px;
                    }
                `}</style>
                {/* Hero image placeholder */}
                <div className="art-skel" style={{ width: '100%', height: 280 }} />
                {/* Content area */}
                <div style={{ maxWidth: 800, margin: '0 auto', padding: '32px 24px' }}>
                    {/* Category pill */}
                    <div className="art-skel" style={{ width: 80, height: 24, borderRadius: 12, marginBottom: 20 }} />
                    {/* Title */}
                    <div className="art-skel" style={{ width: '90%', height: 36, marginBottom: 12 }} />
                    <div className="art-skel" style={{ width: '70%', height: 36, marginBottom: 28 }} />
                    {/* Meta row */}
                    <div style={{ display: 'flex', gap: 20, marginBottom: 32, paddingBottom: 24, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        {[80, 100, 80, 90].map((w, i) => (
                            <div key={i} className="art-skel" style={{ width: w, height: 14 }} />
                        ))}
                    </div>
                    {/* Body lines */}
                    {[1, 0.95, 0.85, 1, 0.9, 0.75].map((w, i) => (
                        <div key={i} className="art-skel" style={{ width: `${w * 100}%`, height: 16, marginBottom: 18, animationDelay: `${i * 0.08}s` }} />
                    ))}
                </div>
            </div>
            </>
        );
    }

    if (error) {
        return (
            <>
                <SEOHead
                    title="Article Temporarily Unavailable"
                    description="This poker news article could not load right now."
                    noindex={true}
                />
                <div className="article-page error-state">
                <h1>Something Went Wrong</h1>
                <p>We Could Not Load This Article. Check Your Connection And Try Again.</p>
                <button type="button" onClick={fetchArticle}>Try Again</button>
                <Link href="/hub/news">← Back To News</Link>
                <style jsx>{`
                    .article-page.error-state {
                        min-height: 100vh;
                        background: #0a0a12;
                        color: #fff;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 16px;
                        padding: 24px;
                        text-align: center;
                    }
                    .article-page.error-state h1 {
                        font-size: 24px;
                        margin: 0;
                    }
                    .article-page.error-state p {
                        color: rgba(255, 255, 255, 0.6);
                        font-size: 14px;
                        margin: 0;
                        max-width: 420px;
                    }
                    .article-page.error-state button {
                        background: rgba(0, 212, 255, 0.12);
                        border: 1px solid rgba(0, 212, 255, 0.4);
                        color: #00d4ff;
                        border-radius: 8px;
                        padding: 10px 24px;
                        font-size: 14px;
                        font-weight: 600;
                        cursor: pointer;
                    }
                    .article-page.error-state :global(a) {
                        color: #00d4ff;
                    }
                `}</style>
            </div>
            </>
        );
    }

    if (!article) {
        return (
            <>
                <SEOHead
                    title="Article Not Found"
                    description="This poker news article is no longer available. Browse the latest poker news on Smarter.Poker."
                    noindex={true}
                />
                <div className="article-page not-found">
                <h1>Article Not Found</h1>
                <Link href="/hub/news">← Back To News</Link>
                <style jsx>{`
                    .article-page.not-found {
                        min-height: 100vh;
                        background: #0a0a12;
                        color: #fff;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 16px;
                    }
                    .article-page.not-found h1 {
                        font-size: 24px;
                        margin: 0;
                    }
                    .article-page.not-found :global(a) {
                        color: #00d4ff;
                    }
                `}</style>
            </div>
            </>
        );
    }

    const paragraphs = buildDisplayParagraphs(article);
    const primarySummary = paragraphs[0] || '';
    const articleDescription = primarySummary
        ? `${primarySummary.slice(0, 157)}${primarySummary.length > 157 ? '...' : ''}`
        : 'Read Poker Strategy Articles, News Stories, And Educational Content On Smarter.Poker.';
    const publishedDate = formatDate(article.published_at);
    const readMinutes = measuredReadMinutes(article);
    const photoCredit = pictureCredit(article);
    const newsArticleJsonLd = buildNewsArticleJsonLd(article);
    const editorialContext = buildArticleEditorialContext(article);
    const guardedHeroSrc = newsImageUrl(article.image_url, { width: 1200 }) || FALLBACK_HERO_IMAGE;

    return (
        <>
            {/* schema.org NewsArticle for this story. Emitted only once a real
                row has loaded, so search engines never index a skeleton.
                MUST stay OUTSIDE <PageTransition>: that component is loaded with
                dynamic(..., { ssr: false }), so anything inside it is absent from the
                server-rendered HTML — and JSON-LD that is not in the SSR payload is
                invisible to crawlers, which defeats the point of emitting it. */}
            <SEOHead
                title={article.title || 'Poker Article'}
                description={articleDescription}
                canonical={`/hub/article?id=${article.id}`}
                ogImage={article.image_url || undefined}
                ogType="article"
            />
            {newsArticleJsonLd && (
                <Head>
                    <script
                        type="application/ld+json"
                        key="article-jsonld"
                        dangerouslySetInnerHTML={{ __html: serializeJsonLd(newsArticleJsonLd) }}
                    />
                </Head>
            )}

        <PageTransition>

            <div className="article-page">
                {/* UniversalHeader */}
                <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />
                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="right"
                    theme="dark"
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                {/* Header — share/bookmark actions only (back button is in UniversalHeader) */}
                <header className="header">
                    <div style={{ width: 60 }} />
                    <div className="actions">
                        <button type="button" onClick={handleShare} aria-label="Share Article">
                            <Share2 size={18} />
                        </button>
                        <button
                            type="button"
                            onClick={handleReadLater}
                            aria-label={isReadLater ? 'Remove From Read Later' : 'Save To Read Later'}
                            title={isReadLater ? 'Remove From Read Later' : 'Save To Read Later'}
                            aria-pressed={isReadLater}
                            style={isReadLater ? { background: 'rgba(79,193,179,0.2)', borderColor: '#4fc1b3' } : {}}
                        >
                            <Clock size={18} color={isReadLater ? '#4fc1b3' : '#fff'} />
                        </button>
                        <button
                            type="button"
                            onClick={handleBookmark}
                            aria-label={isBookmarked ? 'Remove Bookmark' : 'Bookmark Article'}
                            aria-pressed={isBookmarked}
                            style={isBookmarked ? { background: 'rgba(96,165,250,0.2)', borderColor: '#60a5fa' } : {}}
                        >
                            <Bookmark size={18} fill={isBookmarked ? '#60a5fa' : 'none'} color={isBookmarked ? '#60a5fa' : '#fff'} />
                        </button>
                    </div>
                </header>

                {/* Hero Image routed through same-origin newsImageUrl + guaranteed Vanguard fallback */}
                <div className="hero-image">
                    <img
                        src={guardedHeroSrc}
                        alt={article.title || 'Smarter.Poker News Story'}
                        width={1200}
                        height={630}
                        loading="eager"
                        fetchpriority="high"
                        decoding="async"
                        {...newsImageFallback(FALLBACK_HERO_IMAGE)}
                    />
                </div>

                {photoCredit && (
                    <p className="photo-credit">
                        Photo: {photoCredit}.{' '}
                        <a href={`mailto:support@smarter.poker?subject=${encodeURIComponent('News Picture Removal Request')}&body=${encodeURIComponent(`Story: https://smarter.poker/hub/article?id=${article.id}\n\nI own this picture, or act for the owner, and ask you to remove it.\n\nName:\n`)}`}>
                            Own This Picture? Ask Us To Remove It
                        </a>
                    </p>
                )}

                {/* Article Content */}
                <article className="content">
                    {article.category && <div className="category">{topicLabel(article.category)}</div>}
                    <h1>{article.title}</h1>

                    <div className="meta">
                        <span><User size={14} /> {hasOriginalRecap(article) ? 'Smarter.Poker' : (article.source_name || 'Smarter.Poker')}</span>
                        {publishedDate && (
                            <span><Calendar size={14} /> {publishedDate}</span>
                        )}
                        {readMinutes && <span><Clock size={14} /> {readMinutes} Min Read</span>}
                        <span><Eye size={14} /> {(article.views || 0).toLocaleString()} Views</span>
                    </div>

                    <div className="body">
                        {paragraphs.length > 0 ? (
                            paragraphs.map((paragraph, i) => (
                                <p key={i}>{paragraph}</p>
                            ))
                        ) : (
                            <p>
                                {externalSourceUrl
                                    ? `Open The Full Dispatch Below To Read Complete Coverage From ${article.source_name || 'Our Poker News Desk'}.`
                                    : `${article.source_name || 'The Publisher'} Does Not Make This Story Available To Readers In The United States.`}
                            </p>
                        )}
                    </div>

                    {externalSourceUrl && (
                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '12px',
                                alignItems: 'center',
                                margin: '8px 0 28px 0',
                                padding: '18px 20px',
                                background: '#07131d',
                                border: '1px solid #234055',
                                borderRadius: '12px',
                            }}
                        >
                            <button
                                type="button"
                                onClick={() => setReaderOpen(true)}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    background: '#1877F2',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    padding: '12px 20px',
                                    fontSize: '14px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                }}
                            >
                                <BookOpen size={16} />
                                {opensInReader ? 'Read Full Story In Reader' : `Read The ${article.source_name || 'Original'} Report`}
                            </button>
                            <a
                                href={externalSourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '7px',
                                    background: '#0d1e2c',
                                    border: '1px solid #28475c',
                                    color: '#60a5fa',
                                    textDecoration: 'none',
                                    borderRadius: '8px',
                                    padding: '11px 18px',
                                    fontSize: '13.5px',
                                    fontWeight: 700,
                                }}
                            >
                                Open Original At {article.source_name || 'Source'}
                                <ExternalLink size={14} />
                            </a>
                        </div>
                    )}

                    <StoryConnections article={article} />

                    {editorialContext && (
                        <section
                            aria-label="Smarter.Poker Editorial Briefing"
                            style={{
                                margin: '28px 0',
                                padding: '22px 24px',
                                background: '#07131d',
                                border: '1px solid #243b53',
                                borderRadius: '6px',
                            }}
                        >
                            <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8' }}>
                                {editorialContext.deskLabel}
                            </p>
                            <h2 style={{ margin: '0 0 10px', fontSize: 20, lineHeight: 1.3, color: '#ffffff' }}>
                                {editorialContext.heading}
                            </h2>
                            <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.65, color: '#cbd5e1' }}>
                                {editorialContext.overview}
                            </p>
                            <p style={{ margin: '0 0 14px', fontSize: 12.5, lineHeight: 1.5, color: '#94a3b8' }}>
                                {editorialContext.attributionNote}
                            </p>
                            <ul style={{ margin: '0 0 18px', paddingLeft: 20, display: 'grid', gap: 8, color: '#e2e8f0', fontSize: 14, lineHeight: 1.6 }}>
                                {editorialContext.takeaways.map((point) => (
                                    <li key={point}>{point}</li>
                                ))}
                            </ul>
                            <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
                                {editorialContext.faqs.map((faq) => (
                                    <details key={faq.q} style={{ background: '#0a1926', border: '1px solid #1e3348', borderRadius: 4, padding: '12px 14px' }}>
                                        <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 600, color: '#f8fafc' }}>{faq.q}</summary>
                                        <p style={{ margin: '10px 0 0', fontSize: 13.5, lineHeight: 1.6, color: '#cbd5e1' }}>{faq.a}</p>
                                    </details>
                                ))}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                                {editorialContext.links.map((item) => (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            minHeight: 44,
                                            padding: '0 14px',
                                            background: '#0d2134',
                                            border: '1px solid #2b4c6f',
                                            borderRadius: 4,
                                            color: '#60a5fa',
                                            fontSize: 13,
                                            fontWeight: 600,
                                            textDecoration: 'none',
                                        }}
                                    >
                                        {item.label}
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}

                    <div style={{ margin: '24px 0' }}>
                        <SmarterAccountUnlockGate
                            variant="editorial-wire"
                            context="hub-article"
                            redirectPath="/hub/news"
                        />
                    </div>
                    <NewsletterCaptureBar variant="inline" pathname="/hub/article" />
                </article>

                {/* Related Articles */}
                {related.length > 0 && (
                    <section className="related">
                        <h3>Related Articles</h3>
                        <div className="related-grid">
                            {related.map(item => {
                                const relSrc = newsImageUrl(item.image_url, { width: 640 }) || FALLBACK_THUMB_IMAGE;
                                return (
                                    <Link key={item.id} href={`/hub/article?id=${item.id}`}>
                                        <div className="related-card">
                                            <img
                                                src={relSrc}
                                                alt={item.title || 'Related Poker Story'}
                                                width={480}
                                                height={300}
                                                loading="lazy"
                                                decoding="async"
                                                {...newsImageFallback(FALLBACK_THUMB_IMAGE)}
                                            />
                                            <span>{item.title}</span>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* Contextual Internal-Link Mesh */}
                <section className="related" aria-label="Explore Connected Poker Guides And Tools">
                    <h3>Explore Smarter.Poker Guides &amp; Tools</h3>
                    <div className="related-grid">
                        <Link href="/hub/poker-series">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>Live Poker Tournament Series &amp; Schedules</span>
                            </div>
                        </Link>
                        <Link href="/hub/poker-tours">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>Traveling Poker Tours &amp; Circuit Stops</span>
                            </div>
                        </Link>
                        <Link href="/hub/poker-near-me/lobby">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>Poker Near Me: {roomLabel} US Poker Rooms</span>
                            </div>
                        </Link>
                        <Link href="/poker-rooms/states">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>All 50 US States Poker Laws &amp; Tax Directory</span>
                            </div>
                        </Link>
                        <Link href="/tools/icm-calculator">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>Free Tournament ICM &amp; Final Table Deal Calculator</span>
                            </div>
                        </Link>
                        <Link href="/tools/poker-odds-calculator">
                            <div className="related-card" style={{ padding: 14 }}>
                                <span>Free Hold'em &amp; PLO Poker Odds Calculator</span>
                            </div>
                        </Link>
                    </div>
                </section>

                {readerOpen && externalSourceUrl && (
                    <ArticleReaderModal
                        url={externalSourceUrl}
                        title={article.title || 'Poker News Story'}
                        onClose={() => setReaderOpen(false)}
                        onShare={handleShare}
                        onSave={handleBookmark}
                        isSaved={isBookmarked}
                        onNext={nextStory ? openNextStory : undefined}
                        nextTitle={nextStory?.title}
                        signupHref={userId ? '' : `/auth/signup?redirect=${encodeURIComponent(`/hub/article?id=${article.id}`)}&src=news-reader`}
                    />
                )}

                <style jsx>{`
                    .article-page {
                        min-height: 100vh;
                        padding-bottom: 76px;
                        background: #000407;
                        color: #e4edf1;
                        font-family: 'Inter', -apple-system, sans-serif;
                    }

                    .header {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        padding: 16px 24px;
                        background: rgba(3, 9, 13, 0.96);
                        backdrop-filter: blur(12px);
                        border-bottom: 1px solid #345468;
                        position: sticky;
                        top: 64px;
                        z-index: 100;
                    }

                    .actions {
                        display: flex;
                        gap: 8px;
                    }

                    .actions button {
                        width: 44px;
                        height: 44px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        background: rgba(255, 255, 255, 0.05);
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        border-radius: 999px;
                        color: #fff;
                        cursor: pointer;
                        transition: all 0.2s;
                    }

                    .actions button:hover {
                        background: rgba(0, 212, 255, 0.1);
                        border-color: #00d4ff;
                    }

                    .photo-credit { max-width: 1180px; margin: 0 auto; padding: 8px 20px 0; color: #94a3b8; font-size: 13px; line-height: 1.5; }
                    .photo-credit a { display: inline-block; padding: 12px 0; color: #94a3b8; text-decoration: underline; }

                    .hero-image {
                        width: 100%;
                        max-height: 480px;
                        overflow: hidden;
                        border-bottom: 1px solid #345468;
                    }

                    .hero-image img {
                        width: 100%;
                        height: 100%;
                        object-fit: cover;
                    }

                    .content {
                        max-width: 800px;
                        margin: 0 auto;
                        padding: 40px 24px;
                    }

                    .category {
                        display: inline-block;
                        padding: 6px 12px;
                        background: #071822;
                        color: #31c2ff;
                        border: 1px solid #345468;
                        border-radius: 4px;
                        font-size: 12px;
                        font-weight: 700;
                        text-transform: uppercase;
                        margin-bottom: 16px;
                    }

                    .content h1 {
                        font-family: 'Arial Narrow', Arial, sans-serif;
                        text-transform: uppercase;
                        font-size: clamp(28px, 5vw, 42px);
                        font-weight: 700;
                        line-height: 1.2;
                        margin-bottom: 20px;
                    }

                    .meta {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 20px;
                        padding-bottom: 24px;
                        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                        margin-bottom: 32px;
                    }

                    .meta span {
                        display: flex;
                        align-items: center;
                        gap: 6px;
                        font-size: 13px;
                        color: rgba(255, 255, 255, 0.6);
                    }

                    .body p {
                        font-size: 17px;
                        line-height: 1.8;
                        color: rgba(255, 255, 255, 0.85);
                        margin-bottom: 24px;
                    }

                    .related {
                        max-width: 800px;
                        margin: 0 auto;
                        padding: 40px 24px;
                        border-top: 1px solid rgba(255, 255, 255, 0.06);
                    }

                    .related h3 {
                        font-size: 18px;
                        margin-bottom: 20px;
                    }

                    .related-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
                        gap: 16px;
                    }

                    .related-card {
                        background: #061018;
                        border: 1px solid #284758;
                        border-radius: 4px;
                        overflow: hidden;
                        cursor: pointer;
                        transition: transform 0.2s;
                    }

                    .related-card:hover {
                        transform: translateY(-4px);
                    }

                    .related-card img {
                        width: 100%;
                        aspect-ratio: 16/10;
                        object-fit: cover;
                    }

                    .related-card-placeholder {
                        width: 100%;
                        aspect-ratio: 16/10;
                        background: linear-gradient(135deg, rgba(79, 193, 179, 0.12), rgba(96, 165, 250, 0.12));
                    }

                    .related-card span {
                        display: block;
                        padding: 12px;
                        font-size: 13px;
                        font-weight: 500;
                    }

                    @media (min-width: 900px) {
                        .hero-image { width: min(1180px, calc(100% - 48px)); margin: 24px auto 0; border: 1px solid #345468; }
                        .content { padding-top: 56px; }
                    }

                    @media (max-width: 640px) {
                        .header { top: 56px; padding: 10px 14px; }
                        .content { padding: 28px 18px; }
                        .meta { gap: 12px; }
                    }
                `}</style>
            </div>
        </PageTransition>
        </>
    );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(ArticlePage);
