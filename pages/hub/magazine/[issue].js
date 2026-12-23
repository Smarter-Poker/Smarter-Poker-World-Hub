import '../../../src/components/magazine/magazine-print.css';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    FALLBACK_MAGAZINE_IMAGE,
    MagazinePageSheet,
    deckEchoesCopy,
    magazineCardLabel,
    parseLiveSpotVotePayload,
    toInternalMagazineHref,
} from '../../../src/components/magazine/MagazineSpreadRenderer.js';
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_SITE_URL,
    MAGAZINE_TOC_GROUPS,
    formatChipsOnly,
    isMagazineFallbackImageUrl,
    isValidIssuePeriod,
    magazineScreenImageUrl,
    magazineScreenImageSrcSet,
    MAGAZINE_SCREEN_IMAGE_SIZES,
    normalizeIssueManifest,
    stripMagazineDashes,
} from '../../../src/lib/magazine/magazineSchema.mjs';
import { firstThatFits } from '../../../src/lib/seo/titleFit.js';
import { optimizedImageUrl } from '../../../src/lib/images/optimizedSrcSet.mjs';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import NewsletterCaptureBar from '../../../src/components/news/NewsletterCaptureBar.js';
import MagazineReaderDesk from '../../../src/components/magazine/MagazineReaderDesk';
import {
    MAGAZINE_PAGE_VIEW_DWELL_MS,
    MAGAZINE_PAGE_VIEW_EVENT,
    estimateReadMinutes,
    formatReadTime,
    magazinePageViewProperties,
    sendMagazineEvent,
} from '../../../src/lib/magazine/magazineReaderMetrics.mjs';

// Every issue carries its own subscribe bar (Dan, 2026-12-22): the inline bar above the unlock
// gate owns the page's one subscribe slot, and the header's Subscribe Free button brings it into
// view and puts the cursor in its email box.
const MAGAZINE_ISSUE_SUBSCRIBE_ID = 'magazine-issue-subscribe';

function scrollToIssueSubscribe() {
    if (typeof document === 'undefined') return;
    const bay = document.getElementById(MAGAZINE_ISSUE_SUBSCRIBE_ID);
    if (!bay) return;
    if (typeof bay.scrollIntoView === 'function') bay.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const input = bay.querySelector('input[type="email"]');
    if (input && typeof input.focus === 'function') input.focus({ preventScroll: true });
}

// Pages already counted in this visit, as "<issue>:<view>:<page>".
const countedMagazineViews = new Set();

function countMagazinePageView(issueSlug, page, view) {
    const key = `${issueSlug}:${view}:${page?.pageNumber}`;
    if (!issueSlug || !page || countedMagazineViews.has(key)) return;
    countedMagazineViews.add(key);
    sendMagazineEvent(MAGAZINE_PAGE_VIEW_EVENT, magazinePageViewProperties({ issueSlug, page, view }));
}

const SLUG_SHAPE_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

function clampPageNumber(rawPage, maxPage = 48) {
    const parsed = parseInt(String(rawPage ?? ''), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return null;
    return Math.min(Math.max(1, parsed), Math.max(1, Number(maxPage) || 48));
}

function findSpreadIndexForPage(spreads, pageNum) {
    if (!Array.isArray(spreads) || spreads.length === 0) return 0;
    const target = Number(pageNum || 1);
    const idx = spreads.findIndex((sp) => sp.pages.some((p) => Number(p.pageNumber) === target));
    return idx >= 0 ? idx : 0;
}

function buildBookSpreads(pages, singlePageMode) {
    const list = Array.isArray(pages) ? pages : [];
    if (list.length === 0) return [];
    if (singlePageMode || list.length === 1) {
        return list.map((p) => ({
            label: `Page ${p.pageNumber}`,
            pages: [p],
        }));
    }
    const spreads = [
        {
            label: `Cover (Page ${list[0].pageNumber})`,
            pages: [list[0]],
        },
    ];
    let idx = 1;
    while (idx < list.length) {
        if (idx === list.length - 1) {
            spreads.push({
                label: `Back Cover (Page ${list[idx].pageNumber})`,
                pages: [list[idx]],
            });
            idx += 1;
        } else {
            const left = list[idx];
            const right = list[idx + 1];
            spreads.push({
                label: `Pages ${left.pageNumber}-${right.pageNumber}`,
                pages: [left, right],
            });
            idx += 2;
        }
    }
    return spreads;
}

const ISSUE_COLUMNS =
    'id, issue_number, volume_number, issue_period, slug, title, cover_headline, cover_subheadline, editor_note, cover_image_url, status, page_count, published_at, manifest_json';

/**
 * Draft issues (`review` / `accumulating`) stay private until an administrator
 * publishes them. A browser never attaches an Authorization header to a
 * document navigation, so this server render cannot prove who is asking: it
 * reads published rows only, for everyone. An admin's `?preview=1` draft is
 * loaded in the browser by `useAdminMagazinePreview`, which calls the
 * admin-gated `/api/news/magazine?includeReview=1` endpoint with the signed-in
 * bearer token (`authorizeAdminOrCron` checks `profiles.is_admin` / admin role).
 * Anyone else with `?preview=1` gets the published-only behaviour: a
 * draft-only issue is not found.
 */
export async function getServerSideProps({ params, query, res }) {
    const rawParam = String(params?.issue || '').trim();
    const lowerParam = rawParam.toLowerCase();
    const wantsPreview = query?.preview === '1' || query?.preview === 'true';
    const initialView = query?.view === 'reader' ? 'reader' : 'flipbook';

    if (!wantsPreview) {
        res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
    } else {
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    }

    const isLatest = lowerParam === 'latest' || lowerParam === 'current';
    const isNumeric = /^\d+$/.test(lowerParam);
    const isPeriod = isValidIssuePeriod(lowerParam);
    const isSlug = SLUG_SHAPE_RE.test(lowerParam);

    if (!isLatest && !isNumeric && !isPeriod && !isSlug) {
        return { notFound: true };
    }

    const rawQueryPage = Array.isArray(query?.page) ? query.page[0] : query?.page;
    const previewSelector = wantsPreview ? (isLatest ? 'latest' : lowerParam) : '';
    const previewShell = {
        props: {
            issue: null,
            previewSelector,
            initialView,
            initialPage: clampPageNumber(rawQueryPage, 48) || 1,
        },
    };

    // PREVIEW BRANCH ONLY (never merged): no service role on previews.
    if (process.env.VERCEL_ENV === 'preview') {
        const { previewIssueProps } = await import('../../../src/components/magazine/previewQuizHandsFixture.mjs');
        const previewIssue = await previewIssueProps(isLatest ? 'latest' : lowerParam);
        if (previewIssue) {
            const maxPage = previewIssue.manifest.pages?.length || 48;
            return { props: { issue: previewIssue, previewSelector, initialView, initialPage: clampPageNumber(rawQueryPage, maxPage) || 1 } };
        }
    }

    try {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        const sb = createClient();

        let queryBuilder = sb
            .from('magazine_issues')
            .select(ISSUE_COLUMNS)
            // Published only: drafts are served to verified admins by the API, never by SSR.
            .eq('status', 'published');

        if (isLatest) {
            queryBuilder = queryBuilder.order('issue_number', { ascending: false }).limit(1);
        } else if (isPeriod) {
            queryBuilder = queryBuilder.eq('issue_period', lowerParam).order('issue_number', { ascending: false }).limit(2);
        } else if (isNumeric) {
            const num = parseInt(lowerParam, 10);
            if (!Number.isFinite(num) || num <= 0) return { notFound: true };
            queryBuilder = queryBuilder.eq('issue_number', num).limit(1);
        } else {
            queryBuilder = queryBuilder.eq('slug', lowerParam).limit(1);
        }

        let { data: rows } = await queryBuilder;

        // Secondary fallback if slug differs from issue_period or vice versa
        if ((!rows || rows.length === 0) && isPeriod) {
            const alt = await sb
                .from('magazine_issues')
                .select(ISSUE_COLUMNS)
                .eq('status', 'published')
                .eq('slug', lowerParam)
                .limit(1);
            rows = alt.data || [];
        }

        // Defence in depth: a draft row never reaches the server render.
        const publishedRows = Array.isArray(rows) ? rows.filter((r) => r && r.status === 'published') : [];
        if (publishedRows.length === 0) {
            return wantsPreview ? previewShell : { notFound: true };
        }

        const chosen = publishedRows[0];
        // A player story prints only while its permission still stands.
        const { keepStillGrantedPlayerStories } = await import('../../../src/lib/magazine/playerStoryServer.mjs');
        const manifest = await keepStillGrantedPlayerStories(sb, normalizeIssueManifest(chosen.manifest_json || {}, chosen));
        const safeManifest = JSON.parse(JSON.stringify(manifest));
        const maxPage = safeManifest.pages?.length || safeManifest.pageCount || 48;
        const initialPage = clampPageNumber(rawQueryPage, maxPage) || 1;

        return {
            props: {
                issue: {
                    id: String(chosen.id || safeManifest.slug),
                    status: 'published',
                    isPreview: false,
                    publishedAt: chosen.published_at ? String(chosen.published_at) : null,
                    manifest: safeManifest,
                },
                previewSelector,
                initialView,
                initialPage,
            },
        };
    } catch (err) {
        console.warn('[magazine/[issue]] SSR error:', err?.message || err);
        return wantsPreview ? previewShell : { notFound: true };
    }
}

// READER_PURE_HELPERS_START
// Pure, JSX-free helpers. __tests__/magazine-reader-and-preview.law.test.mjs
// evaluates this block directly, so keep it free of imports and React.

// A printed page is 8.375in x 10.875in, so width / height = 0.770.
const SPREAD_PAGE_ASPECT = 0.77;
// A page is drawn wide enough to read without zooming. Two pages sit side
// by side only when each can be at least SPREAD_MIN_PAGE_WIDTH CSS px wide
// (benchmark rule 23, the width at which body type reaches a comfortable
// screen size); narrower or portrait windows get one page at a time, sized
// by width and read by scrolling down, never by scrolling sideways.
const SPREAD_MIN_PAGE_WIDTH = 600;
const SPREAD_PAGE_CAP = 700;
const SINGLE_PAGE_CAP = 760;
// The flipbook's own side padding (16px each side) plus a little air.
const SPREAD_SIDE_GUTTER = 40;
const SPREAD_ZOOM_SCALE = 1.35;

function readerShowsSpreads({ width, height }) {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isFinite(w) || w <= 0) return false;
    if (Number.isFinite(h) && h > w) return false;
    return (w - SPREAD_SIDE_GUTTER) / 2 >= SPREAD_MIN_PAGE_WIDTH;
}

function spreadMaxWidth({ pageCount, zoomed }) {
    const isTwoPage = Number(pageCount) === 2;
    const cap = (isTwoPage ? SPREAD_PAGE_CAP * 2 : SINGLE_PAGE_CAP) * (zoomed ? SPREAD_ZOOM_SCALE : 1);
    return `${Math.round(cap)}px`;
}

function contentsEntriesFromPages(pages) {
    const list = Array.isArray(pages) ? pages : [];
    const seen = new Set();
    const out = [];
    for (const page of list) {
        if (page?.kind !== 'toc_left' && page?.kind !== 'toc_right') continue;
        for (const item of Array.isArray(page?.items) ? page.items : []) {
            const pageNumber = Number(item?.pageNumber);
            const headline = String(item?.headline || item?.title || '').trim();
            if (!Number.isFinite(pageNumber) || pageNumber < 1 || !headline || seen.has(pageNumber)) continue;
            seen.add(pageNumber);
            out.push({ ...item, headline, title: item?.title || headline, pageNumber });
        }
    }
    return out.sort((a, b) => a.pageNumber - b.pageNumber);
}

function readerFiniteNumber(raw) {
    if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    const text = String(raw).trim();
    if (!/^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(text) || !/\d/.test(text)) return null;
    const num = Number(text.replace(/,/g, ''));
    return Number.isFinite(num) ? num : null;
}

function readerSafeText(raw) {
    if (raw === null || raw === undefined || typeof raw === 'object') return '';
    const text = stripMagazineDashes(String(raw));
    return /^(nan|-?infinity|undefined|null)$/i.test(text) ? '' : text;
}

function readerPrizeChips(row) {
    const num = readerFiniteNumber(
        row?.prizePoolChips ??
            row?.prizeChips ??
            row?.prize_chips ??
            row?.prize_pool ??
            row?.prizePool ??
            row?.chips ??
            row?.winnings ??
            row?.earnings ??
            row?.amount
    );
    if (num !== null && num > 0) return formatChipsOnly(num);
    const label = readerSafeText(row?.prizePoolLabel || row?.prizeLabel || row?.prize || '').replace(/\$/g, '').trim();
    if (!label) return '';
    return /chips/i.test(label) ? label : `${label} Chips`;
}

/** Rank cell, exactly as the flipbook table prints it (`rank || position`), never NaN. */
function formatReaderStandingRank(row, idx) {
    const rawRank = row?.rank ?? row?.place;
    const num = readerFiniteNumber(rawRank);
    if (num !== null && num > 0) return `#${num}`;
    const text = readerSafeText(rawRank);
    if (text && readerFiniteNumber(text) === null && !/^[-+]?\d/.test(text) && text.length <= 6) return `#${text}`;
    return `#${Number(idx) + 1}`;
}

/**
 * Value cell for a standings / money list / champions board row. It shows
 * what the flipbook table shows for that row: real points as "N Pts", a
 * money list's prize in Chips, a champions board's source text. A value that
 * is not a finite number is never printed (no "NaN Pts").
 */
function formatReaderStandingValue(row, { isKings = false, valueLabel = '' } = {}) {
    if (!row || typeof row !== 'object') return '';
    if (isKings) return readerPrizeChips(row);
    const label = readerSafeText(valueLabel) || 'Points';
    const isPointsColumn = /\b(points?|pts)\b/i.test(label);
    const isMoneyColumn = /prize|chips?|money|winnings|earnings|cash|payout/i.test(label);
    const raw = row.points ?? row.poy_points ?? row.score ?? row.value;
    const num = readerFiniteNumber(raw);
    let out = '';
    if (num !== null) {
        if (isMoneyColumn) out = num > 0 ? formatChipsOnly(num) : '';
        else if (isPointsColumn) out = `${num.toLocaleString('en-US')} Pts`;
        else out = num.toLocaleString('en-US');
    } else if (readerSafeText(raw)) {
        out = readerSafeText(raw);
    } else {
        out = readerPrizeChips(row);
    }
    return /\bNaN\b|Infinity|undefined/.test(out) ? '' : out;
}

/** Player-facing tags are Title Case ("news" -> "News"); acronyms keep their case. */
function toTitleCaseCategory(raw) {
    return readerSafeText(raw)
        .replace(/[_]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => (word === word.toLowerCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word))
        .join(' ');
}

/** Items in the page's own printed order: the flipbook prints the lead item first. */
function orderReaderItems(page) {
    const items = Array.isArray(page?.items) ? page.items.filter(Boolean) : [];
    const kind = String(page?.kind || '');
    const lead = page?.leadItemIndex;
    if (kind === 'news_rail' || kind === 'final_table_live') {
        const list = items.filter((it) => it.headline || it.title);
        if (list.length === 0) return [];
        const leadIdx = Number.isInteger(lead) && lead >= 0 && lead < list.length ? lead : 0;
        return [list[leadIdx], ...list.filter((_, i) => i !== leadIdx)];
    }
    const hasArt = page?.imageRole !== 'none' && !isMagazineFallbackImageUrl(page?.imageUrl);
    if (kind === 'video_tool_spotlight' && hasArt && Number.isInteger(lead) && lead >= 0 && lead < items.length) {
        return [items[lead], ...items.filter((_, i) => i !== lead)];
    }
    return items;
}

/** Reader articles follow the magazine page by page; the cover and contents pages are not articles. */
function sortReaderPages(pages) {
    const list = Array.isArray(pages) ? pages : [];
    return list
        .map((page, idx) => ({ page, idx }))
        .filter(({ page }) => page && page.kind !== 'front_cover' && page.kind !== 'toc_left' && page.kind !== 'toc_right')
        .sort((a, b) => {
            const pa = Number(a.page.pageNumber);
            const pb = Number(b.page.pageNumber);
            const na = Number.isFinite(pa) ? pa : Number.MAX_SAFE_INTEGER;
            const nb = Number.isFinite(pb) ? pb : Number.MAX_SAFE_INTEGER;
            return na - nb || a.idx - b.idx;
        })
        .map(({ page }) => page);
}

function readerEditionLabel(manifest) {
    const vol = Math.max(1, parseInt(String(manifest?.volumeNumber ?? 1), 10) || 1);
    const num = Math.max(1, parseInt(String(manifest?.issueNumber ?? 1), 10) || 1);
    return `Reader Edition \u2022 Vol. ${vol}, No. ${num}`;
}

function usableImageUrl(raw) {
    const url = typeof raw === 'string' ? raw.trim() : '';
    return url && !isMagazineFallbackImageUrl(url) ? url : '';
}

// Remote picture hosts the image optimizer accepts (next.config.js remotePatterns).
const THUMB_OPTIMIZABLE_REMOTE = /^https:\/\/([a-z0-9-]+\.supabase\.co|img\.youtube\.com)\//i;

/** A plain local file the optimizer accepts: no query string, not itself an optimizer URL. */
function isOptimizableLocalPath(url) {
    return url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/_next/') && !url.includes('?');
}

/**
 * A small optimized copy of a page picture for the spread thumbnail strip.
 *
 * Only sources the optimizer accepts go through /_next/image; anything else
 * answers 400 and the thumbnail paints blank (2026-12-10, /hub/magazine/2026-11).
 * Next 16 refuses a local source with a query string unless images.localPatterns
 * lists that exact search, and it refuses a source that is already an
 * /_next/image URL. So an /_next/image source is unwrapped and re-sized, and a
 * local source with a query (the signed /api/news/email-image spot pictures) is
 * shown as the page itself shows it.
 */
function magazineThumbUrl(raw) {
    const url = usableImageUrl(raw);
    if (!url) return '';
    if (url.startsWith('/_next/image?')) {
        const inner = new URLSearchParams(url.slice('/_next/image?'.length)).get('url') || '';
        if (THUMB_OPTIMIZABLE_REMOTE.test(inner) || isOptimizableLocalPath(inner)) return optimizedImageUrl(inner, 256);
        return url;
    }
    if (THUMB_OPTIMIZABLE_REMOTE.test(url) || isOptimizableLocalPath(url)) return optimizedImageUrl(url, 256);
    if (url.startsWith('/') && !url.startsWith('//')) return url;
    return '';
}

/** The page pictures a spread shows on screen (art direction 'none' shows no page picture). */
function spreadMainImageUrls(spread) {
    const out = [];
    for (const page of Array.isArray(spread?.pages) ? spread.pages : []) {
        const url = page?.imageRole === 'none' ? '' : usableImageUrl(page?.imageUrl);
        if (url && !out.includes(url)) out.push(url);
    }
    return out;
}

/** Every real picture on a spread: page pictures and item pictures, never fallback plates. */
function collectSpreadImageUrls(spread) {
    const out = spreadMainImageUrls(spread);
    for (const page of Array.isArray(spread?.pages) ? spread.pages : []) {
        for (const item of Array.isArray(page?.items) ? page.items : []) {
            const url = usableImageUrl(item?.imageUrl);
            if (url && !out.includes(url)) out.push(url);
        }
    }
    return out;
}

/** Pictures of the next spread, then the previous one, that the current spread does not already show. */
function adjacentSpreadImageUrls(spreads, index) {
    const list = Array.isArray(spreads) ? spreads : [];
    const current = new Set(collectSpreadImageUrls(list[index]));
    const out = [];
    for (const neighbour of [list[index + 1], list[index - 1]]) {
        for (const url of collectSpreadImageUrls(neighbour)) {
            if (!current.has(url) && !out.includes(url)) out.push(url);
        }
    }
    return out;
}
// READER_PURE_HELPERS_END

const SPOT_VOTE_BUS_EVENT = 'sp_magazine_spot_vote_updated';

function buildMagazineCardOgUrl(manifest, pageObj, explicitPageNumber) {
    const pageNum = Number(explicitPageNumber || pageObj?.pageNumber || 1);
    const params = new URLSearchParams();
    params.set('issue', String(manifest?.slug || manifest?.issuePeriod || '2026-11'));
    params.set('issueNum', String(manifest?.issueNumber || 1));
    params.set('vol', String(manifest?.volumeNumber || 1));
    params.set('pages', String(manifest?.pageCount || manifest?.pages?.length || 48));
    params.set('page', String(pageNum));
    if (pageObj?.department) {
        params.set('dept', stripMagazineDashes(pageObj.department));
    }
    const headline = stripMagazineDashes(pageObj?.headline || manifest?.coverHeadline || '');
    if (headline) {
        params.set('headline', headline.slice(0, 110));
    }
    const sub = stripMagazineDashes(
        pageObj?.subheadline || pageObj?.paragraphs?.[0] || manifest?.coverSubheadline || ''
    );
    if (sub) {
        params.set('sub', sub.slice(0, 160));
    }
    return `${MAGAZINE_SITE_URL}/api/og/magazine-card?${params.toString()}`;
}

function buildAudioNarrationChapters(pages, manifest) {
    const list = Array.isArray(pages) ? pages : [];
    const byRange = (start, end) =>
        list.filter((p) => Number(p?.pageNumber) >= start && Number(p?.pageNumber) <= end);

    const defs = [
        { key: 'first_hand', label: 'First Hand (Page 3)', startPage: 3, endPage: 3 },
        { key: 'cover_story', label: 'Cover Story (Pages 12-15)', startPage: 12, endPage: 15 },
        { key: 'circuit_feature', label: 'Circuit Feature (Pages 16-17)', startPage: 16, endPage: 17 },
        { key: 'ai_coach', label: 'AI Coach Column (Pages 32-33)', startPage: 32, endPage: 33 },
    ];

    const built = defs
        .map((def) => {
            const matchedPages = byRange(def.startPage, def.endPage);
            if (matchedPages.length === 0) return null;
            const first = matchedPages[0];
            const leadTitle = stripMagazineDashes(first?.headline || manifest?.coverHeadline || def.label);
            const sentences = [
                `${MAGAZINE_MASTHEAD}. ${def.label}. ${leadTitle}.`,
            ];
            for (const pg of matchedPages) {
                if (pg?.subheadline) {
                    sentences.push(stripMagazineDashes(pg.subheadline));
                }
                if (Array.isArray(pg?.paragraphs)) {
                    for (const para of pg.paragraphs) {
                        const clean = stripMagazineDashes(para);
                        if (clean) sentences.push(clean);
                    }
                }
            }
            const script = sentences.join(' ').replace(/\s+/g, ' ').trim();
            if (!script) return null;
            return {
                ...def,
                headline: leadTitle,
                script,
            };
        })
        .filter(Boolean);

    if (built.length > 0) return built;
    return [
        {
            key: 'issue_overview',
            label: 'Issue Overview (Page 1)',
            startPage: 1,
            endPage: 1,
            headline: stripMagazineDashes(manifest?.coverHeadline || MAGAZINE_MASTHEAD),
            script: `${MAGAZINE_MASTHEAD} Issue ${manifest?.issueNumber || 1}. ${stripMagazineDashes(
                manifest?.coverHeadline || ''
            )}. ${stripMagazineDashes(manifest?.coverSubheadline || '')}`,
        },
    ];
}

function ArticleReaderSectionCard({ page, onJumpFlipbookPage, readerIndex = 0, issueSlug = '' }) {
    const articleRef = useRef(null);
    const readTime = formatReadTime(estimateReadMinutes(page));

    // A reader-view article counts as read once half of it has stayed on screen for the dwell time.
    useEffect(() => {
        const el = articleRef.current;
        if (!el || !issueSlug || typeof window === 'undefined' || typeof IntersectionObserver !== 'function') {
            return undefined;
        }
        let timer = null;
        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries.some((entry) => entry.isIntersecting);
                if (visible && !timer) {
                    timer = window.setTimeout(() => {
                        countMagazinePageView(issueSlug, page, 'reader');
                        observer.disconnect();
                    }, MAGAZINE_PAGE_VIEW_DWELL_MS);
                } else if (!visible && timer) {
                    window.clearTimeout(timer);
                    timer = null;
                }
            },
            { threshold: 0.5 }
        );
        observer.observe(el);
        return () => {
            if (timer) window.clearTimeout(timer);
            observer.disconnect();
        };
    }, [issueSlug, page]);

    const [quizPick, setQuizPick] = useState({});
    const [heroImageFailed, setHeroImageFailed] = useState(false);
    const [spotPick, setSpotPick] = useState('');
    const spot = page?.spot || null;
    const spotSlug = String(spot?.slug || '').trim();
    const [liveVotes, setLiveVotes] = useState(() => parseLiveSpotVotePayload(null, spot?.communityVotes));
    const voteReqSeqRef = useRef(0);
    const voteAbortRef = useRef(null);

    useEffect(() => {
        setSpotPick('');
        setLiveVotes(parseLiveSpotVotePayload(null, spot?.communityVotes));
        if (!spotSlug || typeof window === 'undefined' || typeof fetch !== 'function') {
            return undefined;
        }
        const reqId = voteReqSeqRef.current + 1;
        voteReqSeqRef.current = reqId;
        const controller = new AbortController();

        fetch(`/api/news/spot-vote?spot=${encodeURIComponent(spotSlug)}`, {
            method: 'GET',
            signal: controller.signal,
        })
            .then((res) => (res.ok ? res.json().catch(() => null) : null))
            .then((data) => {
                if (controller.signal.aborted || voteReqSeqRef.current !== reqId) return;
                const parsed = parseLiveSpotVotePayload(data);
                if (parsed) {
                    setLiveVotes(parsed);
                }
            })
            .catch(() => {});

        const onExternalVote = (evt) => {
            const detail = evt?.detail;
            if (detail && detail.slug === spotSlug && detail.votes) {
                setLiveVotes(detail.votes);
            }
        };
        window.addEventListener(SPOT_VOTE_BUS_EVENT, onExternalVote);

        return () => {
            controller.abort();
            if (voteAbortRef.current) {
                voteAbortRef.current.abort();
                voteAbortRef.current = null;
            }
            window.removeEventListener(SPOT_VOTE_BUS_EVENT, onExternalVote);
        };
    }, [spotSlug, spot?.communityVotes]);

    const handleReaderSpotPick = useCallback(
        (optKey) => {
            const cleanKey = String(optKey || 'A').trim().toUpperCase();
            setSpotPick(cleanKey);
            if (!spotSlug || !['A', 'B', 'C'].includes(cleanKey) || typeof fetch !== 'function') return;

            if (voteAbortRef.current) {
                voteAbortRef.current.abort();
            }
            const postController = new AbortController();
            voteAbortRef.current = postController;
            const reqId = voteReqSeqRef.current + 1;
            voteReqSeqRef.current = reqId;

            fetch('/api/news/spot-vote', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ spot: spotSlug, pick: cleanKey }),
                signal: postController.signal,
            })
                .then((res) => (res.ok ? res.json().catch(() => null) : null))
                .then((data) => {
                    if (postController.signal.aborted || voteReqSeqRef.current !== reqId) return;
                    const parsed = parseLiveSpotVotePayload(data);
                    if (parsed) {
                        setLiveVotes(parsed);
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(
                                new CustomEvent(SPOT_VOTE_BUS_EVENT, {
                                    detail: { slug: spotSlug, votes: parsed },
                                })
                            );
                        }
                    }
                })
                .catch(() => {});
        },
        [spotSlug]
    );
    const rows =
        Array.isArray(page?.standings) && page.standings.length > 0
            ? page.standings
            : [];
    const isKings = page?.kind === 'kings_club_champions';
    const standingsLabels =
        page?.standingsLabels && typeof page.standingsLabels === 'object' ? page.standingsLabels : {};
    const standingsValueLabel = isKings ? 'Prize Pool' : readerSafeText(standingsLabels.value) || 'Points';
    const standingsPlayerLabel = isKings ? 'Event' : readerSafeText(standingsLabels.player) || 'Player';
    const readerItems = orderReaderItems(page);
    const isQuiz = page?.kind === 'the_test_quiz';
    const isStrategySpot =
        page?.kind === 'strategy_nlh' || page?.kind === 'strategy_icm' || page?.kind === 'strategy_plo';
    const isSetupSpotHalf =
        isStrategySpot &&
        (page?.meta?.spreadHalf === 'setup' ||
            (page?.meta?.spreadHalf !== 'verdict' && Array.isArray(page?.items) && page.items.length > 0));
    const isVerdictSpotHalf = isStrategySpot && !isSetupSpotHalf;
    // Art direction decides which pages carry a picture (imageRole 'none' prints none), so the
    // reader view shows exactly the pictures the printed page shows and never a placeholder.
    const readerPicture =
        page?.imageRole === 'none'
            ? ''
            : String((isStrategySpot ? spot?.cardImageUrl || page?.imageUrl : page?.imageUrl) || '');
    const isFallbackBanner = !readerPicture || isMagazineFallbackImageUrl(readerPicture);
    // The first few articles load their pictures at once; the rest load lazily
    // into a box that already has its 16:9 size, so nothing jumps or collapses.
    const heroImageEager = readerIndex < 3;
    const isAppScreenshot = page?.kind === 'feature_spotlight';
    const screenshotWidth = Number(page?.meta?.screenshotWidth) || 500;
    const screenshotHeight = Number(page?.meta?.screenshotHeight) || 785;
    const showHeroImage =
        !heroImageFailed &&
        !isFallbackBanner &&
        page?.kind !== 'toc_left' &&
        page?.kind !== 'toc_right' &&
        !isVerdictSpotHalf;
    const readerDeck =
        page?.subheadline && !deckEchoesCopy(page.subheadline, page?.paragraphs || []) ? page.subheadline : '';
    const spotOptions =
        Array.isArray(page?.items) && page.items.length > 0
            ? page.items
            : Array.isArray(spot?.options)
              ? spot.options
              : [];
    const showGenericItems =
        !isQuiz &&
        !isStrategySpot &&
        rows.length === 0 &&
        readerItems.length > 0 &&
        page?.kind !== 'toc_left' &&
        page?.kind !== 'toc_right';
    const sideStats = Array.isArray(page?.stats) ? page.stats.slice(0, 6) : [];
    // Hand Of The Month: the spot asks the question, and its answer stays covered until the reader asks for it.
    const handOfMonth = page?.kind === 'hand_of_the_month' && page?.meta?.hand ? page.meta.hand : null;
    const isHandAnswer = Boolean(handOfMonth) && page?.meta?.spreadHalf === 'answer';
    const [handAnswerShown, setHandAnswerShown] = useState(false);
    const hideHandAnswer = isHandAnswer && !handAnswerShown;

    return (
        <article
            ref={articleRef}
            id={`reader-page-${page.pageNumber}`}
            style={{
                scrollMarginTop: 'calc(clamp(58px, 10.2vw, 168px) + 8px)',
                background: '#0b1520',
                border: '1px solid #1b2c3d',
                borderRadius: 0,
                padding: '22px',
                marginBottom: '18px',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '8px',
                }}
            >
                <span
                    style={{
                        color: '#4fc1b3',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        letterSpacing: '1.6px',
                        textTransform: 'uppercase',
                    }}
                >
                    {`${page.department || MAGAZINE_MASTHEAD} \u2022 Page ${page.pageNumber}${readTime ? ` \u2022 ${readTime}` : ''}`}
                </span>
                <button
                    type="button"
                    onClick={() => onJumpFlipbookPage(page.pageNumber)}
                    style={{
                        background: '#102131',
                        border: '1px solid #1b2c3d',
                        color: '#60a5fa',
                        borderRadius: 0,
                        padding: '4px 12px',
                        fontSize: '12px',
                        fontWeight: 800,
                        cursor: 'pointer',
                    }}
                >
                    View In Flipbook &rarr;
                </button>
            </div>

            {page.headline && (
                <h3
                    style={{
                        margin: '0 0 6px 0',
                        fontSize: 'clamp(20px, 3vw, 25px)',
                        fontWeight: 900,
                        lineHeight: 1.22,
                        color: '#ffffff',
                        fontFamily: "Georgia, 'Times New Roman', serif",
                    }}
                >
                    {hideHandAnswer ? 'The Answer' : stripMagazineDashes(page.headline)}
                </h3>
            )}

            {page.byline && (
                <div style={{ margin: '0 0 8px 0', fontSize: '12.5px', fontWeight: 800, color: '#60a5fa' }}>
                    {stripMagazineDashes(page.byline)}
                </div>
            )}

            {hideHandAnswer && (
                <button
                    type="button"
                    onClick={() => setHandAnswerShown(true)}
                    style={{
                        display: 'block',
                        width: '100%',
                        margin: '6px 0 14px 0',
                        padding: '18px 16px',
                        background: '#102131',
                        border: '1px solid #4fc1b3',
                        borderRadius: 0,
                        color: '#ffffff',
                        fontSize: '17px',
                        fontWeight: 900,
                        cursor: 'pointer',
                    }}
                >
                    Reveal The Answer
                    <span style={{ display: 'block', marginTop: '4px', fontSize: '13px', fontWeight: 600, color: '#9fb3c8' }}>
                        Make Your Pick In The Hand Above First.
                    </span>
                </button>
            )}

            {readerDeck && !hideHandAnswer && (
                <p style={{ margin: '0 0 14px 0', fontSize: '16px', lineHeight: 1.55, color: '#9fb3c8' }}>
                    {stripMagazineDashes(readerDeck)}
                </p>
            )}

            {showHeroImage && (
                <div
                    style={
                        isAppScreenshot
                            ? {
                                  // An app screenshot keeps its phone shape, framed like a phone.
                                  width: 'min(100%, 300px)',
                                  margin: '0 auto 14px',
                                  borderRadius: '22px',
                                  overflow: 'hidden',
                                  border: '6px solid #05070a',
                                  aspectRatio: `${screenshotWidth} / ${screenshotHeight}`,
                                  background: '#05070a',
                              }
                            : {
                                  marginBottom: '14px',
                                  borderRadius: 0,
                                  overflow: 'hidden',
                                  border: '1px solid #1b2c3d',
                                  aspectRatio: '16 / 9',
                                  maxHeight: '420px',
                                  background: '#05070a',
                              }
                    }
                >
                    <img
                        src={magazineScreenImageUrl(readerPicture)}
                        srcSet={magazineScreenImageSrcSet(readerPicture)}
                        sizes={MAGAZINE_SCREEN_IMAGE_SIZES}
                        alt={stripMagazineDashes(page.headline || `Magazine Page ${page.pageNumber}`)}
                        width={1280}
                        height={720}
                        loading={heroImageEager ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={(e) => {
                            // Never a broken box: a picture that fails to load is removed (loop-guarded).
                            const el = e?.currentTarget;
                            if (el?.dataset?.fb) return;
                            if (el?.dataset) el.dataset.fb = '1';
                            setHeroImageFailed(true);
                        }}
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            background: '#05070a',
                        }}
                    />
                </div>
            )}

            {isHandAnswer && !hideHandAnswer && handOfMonth.verdict && (
                <p
                    style={{
                        margin: '0 0 14px 0',
                        padding: '12px 14px',
                        background: '#05070a',
                        border: '1px solid #4fc1b3',
                        fontSize: '16px',
                        fontWeight: 800,
                        lineHeight: 1.5,
                        color: '#ffffff',
                    }}
                >
                    {stripMagazineDashes(handOfMonth.verdict)}
                </p>
            )}

            {!hideHandAnswer && Array.isArray(page.paragraphs) && page.paragraphs.length > 0 && (
                <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
                    {page.paragraphs.map((p, idx) => (
                        <p key={idx} style={{ margin: 0, fontSize: '17px', lineHeight: 1.65, color: '#e2e8f0' }}>
                            {stripMagazineDashes(p)}
                        </p>
                    ))}
                </div>
            )}

            {page.pullQuote && (
                <blockquote
                    style={{
                        margin: '0 0 14px 0',
                        padding: '12px 16px',
                        borderLeft: '4px solid #4fc1b3',
                        background: '#05070a',
                        borderRadius: 0,
                        fontSize: '16px',
                        fontWeight: 800,
                        fontStyle: 'italic',
                        color: '#ffffff',
                    }}
                >
                    {`"${stripMagazineDashes(page.pullQuote)}"`}
                </blockquote>
            )}

            {sideStats.length > 0 && !hideHandAnswer && (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                        gap: '10px',
                        marginBottom: '14px',
                    }}
                >
                    {sideStats.map((st, idx) => (
                        <div
                            key={idx}
                            style={{
                                background: '#05070a',
                                border: '1px solid #1b2c3d',
                                borderRadius: 0,
                                padding: '10px 12px',
                            }}
                        >
                            <div style={{ fontSize: '16px', fontWeight: 900, color: '#4fc1b3', lineHeight: 1.2 }}>
                                {stripMagazineDashes(String(st?.value ?? '').replace(/\$/g, ''))}
                            </div>
                            <div style={{ fontSize: '12px', fontWeight: 800, color: '#ffffff', marginTop: '2px' }}>
                                {stripMagazineDashes(st?.label || '')}
                            </div>
                            {st?.detail && (
                                <div style={{ fontSize: '11.5px', color: '#9fb3c8', marginTop: '2px' }}>
                                    {stripMagazineDashes(st.detail)}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {spot && (
                <div
                    style={{
                        background: '#05070a',
                        border: '1px solid #1b2c3d',
                        borderRadius: 0,
                        padding: '14px',
                        marginBottom: '14px',
                    }}
                >
                    {isSetupSpotHalf ? (
                        <>
                            {spot.situation && !(page.paragraphs || []).includes(spot.situation) && (
                                <p style={{ margin: '0 0 10px 0', fontSize: '16px', lineHeight: 1.6, color: '#ffffff' }}>
                                    {stripMagazineDashes(spot.situation)}
                                </p>
                            )}
                            {spotOptions.length > 0 && (
                                <div style={{ display: 'grid', gap: '8px', marginBottom: '12px' }}>
                                    {spotOptions.map((opt, oIdx) => {
                                        const k = String(opt?.key || String.fromCharCode(65 + oIdx));
                                        const correctKey = String(spot?.correctKey || 'A');
                                        const isRight = k === correctKey;
                                        const isWrongPick = Boolean(spotPick) && spotPick === k && !isRight;
                                        const showRight = Boolean(spotPick) && isRight;
                                        const totalVotes = Number(liveVotes?.total || 0);
                                        const optVotes = Number(liveVotes?.[k] || 0);
                                        const votePct =
                                            totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : null;
                                        return (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => handleReaderSpotPick(k)}
                                                style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    gap: '10px',
                                                    textAlign: 'left',
                                                    padding: '10px 12px',
                                                    borderRadius: 0,
                                                    position: 'relative',
                                                    overflow: 'hidden',
                                                    background: showRight
                                                        ? '#102131'
                                                        : isWrongPick
                                                          ? 'rgba(248, 113, 113, 0.14)'
                                                          : '#0b1520',
                                                    color: showRight
                                                        ? '#4fc1b3'
                                                        : isWrongPick
                                                          ? '#f87171'
                                                          : '#ffffff',
                                                    border: `1px solid ${
                                                        showRight ? '#4fc1b3' : isWrongPick ? '#f87171' : '#1b2c3d'
                                                    }`,
                                                    fontSize: '14px',
                                                    fontWeight: 700,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                {votePct != null && (
                                                    <span
                                                        aria-hidden="true"
                                                        style={{
                                                            position: 'absolute',
                                                            left: 0,
                                                            top: 0,
                                                            bottom: 0,
                                                            width: `${Math.min(100, Math.max(0, votePct))}%`,
                                                            background: isRight
                                                                ? 'rgba(79, 193, 179, 0.12)'
                                                                : 'rgba(96, 165, 250, 0.1)',
                                                            pointerEvents: 'none',
                                                        }}
                                                    />
                                                )}
                                                <span style={{ position: 'relative', zIndex: 1 }}>
                                                    {`${k}. ${stripMagazineDashes(opt?.label || '')}`}
                                                </span>
                                                <span
                                                    style={{
                                                        position: 'relative',
                                                        zIndex: 1,
                                                        fontSize: '12px',
                                                        fontWeight: 800,
                                                        color: showRight
                                                            ? '#4fc1b3'
                                                            : isWrongPick
                                                              ? '#f87171'
                                                              : '#60a5fa',
                                                        flexShrink: 0,
                                                    }}
                                                >
                                                    {votePct != null ? `${votePct}% Vote` : 'Vote'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            {spotPick && spot.solverFrequency && (
                                <p style={{ margin: '0 0 10px 0', fontSize: '13.5px', fontWeight: 800, color: '#4fc1b3' }}>
                                    {`Solver Equilibrium: ${stripMagazineDashes(spot.solverFrequency)}`}
                                </p>
                            )}
                        </>
                    ) : (
                        <>
                            {spot.solverFrequency && (
                                <div style={{ margin: '0 0 8px 0', fontSize: '14.5px', fontWeight: 800, color: '#4fc1b3' }}>
                                    {stripMagazineDashes(spot.solverFrequency)}
                                </div>
                            )}
                            {spot.evSummary && !(page.paragraphs || []).includes(spot.evSummary) && (
                                <p style={{ margin: '0 0 10px 0', fontSize: '16px', lineHeight: 1.55, color: '#cbd5e1' }}>
                                    {stripMagazineDashes(spot.evSummary)}
                                </p>
                            )}
                        </>
                    )}
                    <Link
                        href={
                            spot.slug
                                ? `/hub/training/hand-lab?spot=${encodeURIComponent(spot.slug)}`
                                : toInternalMagazineHref(page.ctaUrl, '/hub/training/hand-lab')
                        }
                        style={{
                            display: 'inline-block',
                            background: '#4fc1b3',
                            color: '#05070a',
                            borderRadius: 0,
                            padding: '9px 16px',
                            fontSize: '13px',
                            fontWeight: 900,
                            textDecoration: 'none',
                        }}
                    >
                        Open Spot In GTO Hand Lab &rarr;
                    </Link>
                </div>
            )}

            {isQuiz && Array.isArray(page.items) && page.items.length > 0 && (
                <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
                    {page.items.map((q, qIdx) => {
                        const qNum = Number(q?.number || qIdx + 1);
                        const qKey = String(q?.slug || qNum);
                        const picked = quizPick[qKey] || '';
                        const correct = String(q?.answerKey || q?.correctKey || 'A');
                        return (
                            <div
                                key={qKey}
                                style={{
                                    background: '#05070a',
                                    border: '1px solid #1b2c3d',
                                    borderRadius: 0,
                                    padding: '14px',
                                }}
                            >
                                <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginBottom: '10px' }}>
                                    {`${qNum}. ${stripMagazineDashes(q?.question || q?.title || '')}`}
                                </div>
                                <div style={{ display: 'grid', gap: '8px' }}>
                                    {(q?.options || []).map((opt) => {
                                        const k = String(opt?.key || 'A');
                                        const isRight = k === correct;
                                        const isWrongPick = Boolean(picked) && picked === k && !isRight;
                                        return (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => setQuizPick((prev) => ({ ...prev, [qKey]: k }))}
                                                style={{
                                                    textAlign: 'left',
                                                    padding: '10px 12px',
                                                    borderRadius: 0,
                                                    background:
                                                        picked && isRight
                                                            ? '#102131'
                                                            : isWrongPick
                                                              ? 'rgba(248, 113, 113, 0.14)'
                                                              : '#0b1520',
                                                    color:
                                                        picked && isRight
                                                            ? '#4fc1b3'
                                                            : isWrongPick
                                                              ? '#f87171'
                                                              : '#ffffff',
                                                    border: `1px solid ${
                                                        picked && isRight
                                                            ? '#4fc1b3'
                                                            : isWrongPick
                                                              ? '#f87171'
                                                              : '#1b2c3d'
                                                    }`,
                                                    fontSize: '14px',
                                                    fontWeight: 700,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                {`${k}. ${stripMagazineDashes(opt?.label || '')}`}
                                            </button>
                                        );
                                    })}
                                </div>
                                {picked && (
                                    <div
                                        style={{
                                            marginTop: '8px',
                                            fontSize: '13.5px',
                                            color: picked === correct ? '#4fc1b3' : '#f87171',
                                        }}
                                    >
                                        {`Answer: ${correct}. ${stripMagazineDashes(q?.explanation || '')}`}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {showGenericItems && (
                <div style={{ display: 'grid', gap: '10px', marginBottom: '14px' }}>
                    {readerItems.slice(0, 8).map((item, idx) => {
                        const itemMetaLine =
                            stripMagazineDashes(
                                item?.dates || (item?.city && item?.state ? `${item.city}, ${item.state}` : '') || ''
                            ) ||
                            toTitleCaseCategory(item?.category) ||
                            stripMagazineDashes(item?.sourceName || '');
                        const rawItemUrl = item?.ctaUrl || item?.url || item?.watchPath || '';
                        const itemHref = rawItemUrl ? toInternalMagazineHref(rawItemUrl, '') : '';

                        return (
                            <div
                                key={idx}
                                style={{
                                    background: '#05070a',
                                    border: '1px solid #1b2c3d',
                                    borderRadius: 0,
                                    padding: '12px 14px',
                                }}
                            >
                                {itemMetaLine && (
                                    <div
                                        style={{
                                            fontSize: '12px',
                                            fontWeight: 800,
                                            letterSpacing: '0.4px',
                                            color: '#60a5fa',
                                            marginBottom: '4px',
                                        }}
                                    >
                                        {itemMetaLine}
                                    </div>
                                )}
                                <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff', marginBottom: '4px' }}>
                                    {stripMagazineDashes(item?.headline || item?.title || item?.name || item?.room_name || '')}
                                </div>
                                {(item?.summary || item?.excerpt || item?.tip || item?.description) && (
                                    <p style={{ margin: 0, fontSize: '16px', lineHeight: 1.55, color: '#9fb3c8' }}>
                                        {stripMagazineDashes(item?.summary || item?.excerpt || item?.tip || item?.description)}
                                    </p>
                                )}
                                {itemHref && (
                                    <div style={{ marginTop: '8px' }}>
                                        <Link
                                            href={itemHref}
                                            style={{
                                                color: '#4fc1b3',
                                                fontSize: '13px',
                                                fontWeight: 800,
                                                textDecoration: 'none',
                                            }}
                                        >
                                            {stripMagazineDashes(item?.ctaLabel || 'Open Details')} &rarr;
                                        </Link>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {rows.length > 0 && (
                <div
                    style={{
                        border: '1px solid #1b2c3d',
                        borderRadius: 0,
                        overflow: 'hidden',
                        marginBottom: '12px',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: '12px',
                            padding: '8px 14px',
                            background: '#102131',
                            borderBottom: '1px solid #1b2c3d',
                            fontSize: '12px',
                            fontWeight: 800,
                            color: '#9fb3c8',
                        }}
                    >
                        <span>{standingsPlayerLabel}</span>
                        <span>{standingsValueLabel}</span>
                    </div>
                    {rows.slice(0, 15).map((r, idx) => {
                        const rank = formatReaderStandingRank(r, idx);
                        const name = readerSafeText(
                            r?.playerName ||
                                r?.player_name ||
                                r?.username ||
                                r?.winner ||
                                r?.name ||
                                r?.eventName ||
                                r?.headline ||
                                ''
                        ) || `Contender ${rank}`;
                        const subDetail = isKings
                            ? stripMagazineDashes(
                                  r?.eventDetail ||
                                      (r?.gameType && r?.buyInLabel ? `${r.gameType} \u2022 ${r.buyInLabel}` : r?.gameType || '')
                              )
                            : '';
                        const metric = formatReaderStandingValue(r, { isKings, valueLabel: standingsValueLabel });
                        return (
                            <div
                                key={idx}
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: '12px',
                                    padding: '10px 14px',
                                    background: idx % 2 === 0 ? '#05070a' : '#0b1520',
                                    borderBottom: idx < rows.slice(0, 15).length - 1 ? '1px solid #1b2c3d' : 'none',
                                    fontSize: '14px',
                                }}
                            >
                                <div>
                                    <span style={{ color: '#ffffff', fontWeight: 700 }}>{`${rank} ${name}`}</span>
                                    {subDetail && (
                                        <div style={{ fontSize: '12px', color: '#9fb3c8', marginTop: '2px' }}>
                                            {subDetail}
                                        </div>
                                    )}
                                </div>
                                {metric ? (
                                    <strong style={{ color: isKings ? '#4fc1b3' : '#60a5fa', flexShrink: 0, textAlign: 'right' }}>
                                        {metric}
                                    </strong>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            )}

            {handOfMonth && !isHandAnswer && (
                <div
                    style={{
                        background: '#05070a',
                        border: '1px solid #1b2c3d',
                        padding: '14px',
                        marginBottom: '14px',
                    }}
                >
                    <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#4fc1b3' }}>
                        {`Your Hand: ${(Array.isArray(handOfMonth.heroCards) ? handOfMonth.heroCards : []).map(magazineCardLabel).join(' ')}`}
                    </div>
                    <p style={{ margin: '8px 0 10px 0', fontSize: '16px', fontWeight: 800, lineHeight: 1.5, color: '#ffffff' }}>
                        {stripMagazineDashes(handOfMonth.question || '')}
                    </p>
                    <ol style={{ margin: 0, paddingLeft: '20px', color: '#e2e8f0', fontSize: '15px', lineHeight: 1.6 }} type="A">
                        {(Array.isArray(handOfMonth.options) ? handOfMonth.options : []).map((opt) => (
                            <li key={opt.key}>{stripMagazineDashes(opt.label || '')}</li>
                        ))}
                    </ol>
                </div>
            )}

            {page.ctaUrl && (
                <Link
                    href={toInternalMagazineHref(page.ctaUrl, '/hub/magazine')}
                    style={{
                        color: '#60a5fa',
                        fontSize: '13.5px',
                        fontWeight: 800,
                        textDecoration: 'none',
                    }}
                >
                    {page.ctaLabel || 'Explore On Smarter.Poker'} &rarr;
                </Link>
            )}
        </article>
    );
}

/**
 * Admin-only draft preview. Asks the admin-gated magazine API with the
 * signed-in bearer token; the API answers 401 to anyone who is not an
 * administrator, and the page then keeps its published-only behaviour.
 */
function useAdminMagazinePreview(previewSelector) {
    const [state, setState] = useState(() => ({ status: previewSelector ? 'checking' : 'idle', issue: null }));

    useEffect(() => {
        if (!previewSelector || typeof window === 'undefined') {
            setState({ status: 'idle', issue: null });
            return undefined;
        }
        let cancelled = false;
        setState({ status: 'checking', issue: null });
        (async () => {
            try {
                const { authedFetch, getAccessToken } = await import('../../../src/lib/authUtils.js');
                if (!getAccessToken()) {
                    if (!cancelled) setState({ status: 'denied', issue: null });
                    return;
                }
                const res = await authedFetch(
                    `/api/news/magazine?issue=${encodeURIComponent(previewSelector)}&includeReview=1`,
                    { method: 'GET', cache: 'no-store' }
                );
                const data = res.ok ? await res.json().catch(() => null) : null;
                const row = data?.issue || null;
                if (cancelled) return;
                if (!data?.success || !row || !data?.manifest) {
                    setState({ status: 'denied', issue: null });
                    return;
                }
                const manifest = normalizeIssueManifest(data.manifest, row);
                const status = String(row.status || 'published');
                setState({
                    status: 'granted',
                    issue: {
                        id: String(row.id || manifest.slug),
                        status,
                        isPreview: status !== 'published',
                        publishedAt: row.published_at ? String(row.published_at) : null,
                        manifest,
                    },
                });
            } catch {
                if (!cancelled) setState({ status: 'denied', issue: null });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [previewSelector]);

    return state;
}

/** Downloads an admin-only draft PDF with the bearer token (a plain link carries no Authorization header). */
async function downloadAdminDraftPdf(href, filename) {
    const { authedFetch } = await import('../../../src/lib/authUtils.js');
    const res = await authedFetch(href, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return true;
}

function MagazinePreviewAccessNotice({ checking }) {
    return (
        <>
            <Head>
                <title>{`${checking ? 'Checking Preview Access' : 'Issue Not Found'} | ${MAGAZINE_MASTHEAD}`}</title>
                <meta name="robots" content="noindex,nofollow" />
            </Head>
            <div
                style={{
                    minHeight: '60vh',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '14px',
                    padding: '40px 20px',
                    background: '#05070a',
                    color: '#ffffff',
                    textAlign: 'center',
                }}
            >
                <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 900 }}>
                    {checking ? 'Checking Preview Access...' : 'Issue Not Found'}
                </h1>
                {!checking && (
                    <p style={{ margin: 0, fontSize: '14.5px', color: '#9fb3c8', maxWidth: '460px' }}>
                        This Issue Is Not Published Yet. Browse Every Published Issue In The Magazine Archive.
                    </p>
                )}
                {!checking && (
                    <Link
                        href="/hub/magazine"
                        style={{ color: '#4fc1b3', fontSize: '14px', fontWeight: 800, textDecoration: 'none' }}
                    >
                        &larr; All Issues
                    </Link>
                )}
            </div>
        </>
    );
}

export default function SmarterPokerMagazineIssueReaderPage({
    issue = null,
    previewSelector = '',
    initialView = 'flipbook',
    initialPage = 1,
}) {
    const preview = useAdminMagazinePreview(previewSelector);
    // A published issue already rendered by the server stays as is; only a real
    // draft that the API released to a verified admin replaces it.
    const draft =
        preview.status === 'granted' && preview.issue && (preview.issue.isPreview || !issue) ? preview.issue : null;
    const activeIssue = draft || issue;

    if (!activeIssue) {
        return <MagazinePreviewAccessNotice checking={preview.status === 'checking'} />;
    }
    return (
        <MagazineIssueReader
            key={`${activeIssue.id}:${activeIssue.status}`}
            issue={activeIssue}
            initialView={initialView}
            initialPage={initialPage}
        />
    );
}

function MagazineIssueReader({ issue, initialView = 'flipbook', initialPage = 1 }) {
    const router = useRouter();
    const manifest = issue?.manifest || normalizeIssueManifest({});
    const pages = manifest.pages || [];
    const maxPageCount = pages.length || manifest.pageCount || 48;
    const boundedInitialPage = clampPageNumber(initialPage, maxPageCount) || 1;

    const [viewMode, setViewMode] = useState(initialView === 'reader' ? 'reader' : 'flipbook');
    const [singlePageViewport, setSinglePageViewport] = useState(false);
    const [activePageNumber, setActivePageNumber] = useState(boundedInitialPage);
    const [spreadIndex, setSpreadIndex] = useState(() =>
        findSpreadIndexForPage(buildBookSpreads(pages, false), boundedInitialPage)
    );
    const [zoomed, setZoomed] = useState(false);
    const [tocOpen, setTocOpen] = useState(false);
    const [savedResumePage, setSavedResumePage] = useState(null);
    // The page the reader reopened on from the last visit (benchmark rule 22).
    const [resumedFromPage, setResumedFromPage] = useState(null);
    const resumeAppliedRef = useRef(false);
    const [bookmarkedPages, setBookmarkedPages] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');

    // A flipbook page counts as viewed once the reader has stayed on it for the dwell time.
    useEffect(() => {
        if (viewMode !== 'flipbook' || typeof window === 'undefined') return undefined;
        const page = pages.find((p) => Number(p?.pageNumber) === Number(activePageNumber));
        if (!page) return undefined;
        const timer = window.setTimeout(
            () => countMagazinePageView(manifest.slug, page, 'flipbook'),
            MAGAZINE_PAGE_VIEW_DWELL_MS
        );
        return () => window.clearTimeout(timer);
    }, [activePageNumber, viewMode, pages, manifest.slug]);
    const [speechSupported, setSpeechSupported] = useState(false);
    const [audioBarOpen, setAudioBarOpen] = useState(false);
    const [audioStatus, setAudioStatus] = useState('idle');
    const [audioChapterIdx, setAudioChapterIdx] = useState(0);
    const [shareCopied, setShareCopied] = useState(false);

    const activePageRef = useRef(boundedInitialPage);
    const spreadWrapRef = useRef(null);
    const turnScrollPendingRef = useRef(false);
    const preloadedImageUrlsRef = useRef(new Set());
    const preloadedImagesRef = useRef([]);
    const searchInputRef = useRef(null);
    const speechSessionRef = useRef(0);
    const copyTimerRef = useRef(null);

    const progressStorageKey = `sp_mag_progress_v1:${manifest.slug}`;
    const bookmarksStorageKey = `sp_mag_bookmarks_v1:${manifest.slug}`;

    useEffect(() => {
        activePageRef.current = activePageNumber;
        if (typeof window === 'undefined') return;
        if (activePageNumber > 1) {
            try {
                window.localStorage.setItem(progressStorageKey, String(activePageNumber));
            } catch {
                // Ignore storage quota or private mode restrictions
            }
        }
    }, [activePageNumber, progressStorageKey]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const rawProgress = window.localStorage.getItem(progressStorageKey);
            let parsed = parseInt(String(rawProgress || ''), 10);
            if (!Number.isFinite(parsed) && rawProgress && rawProgress.startsWith('{')) {
                try {
                    const obj = JSON.parse(rawProgress);
                    parsed = parseInt(String(obj?.page || ''), 10);
                } catch {
                    parsed = NaN;
                }
            }
            const clampedProgress = clampPageNumber(parsed, maxPageCount);
            setSavedResumePage(clampedProgress && clampedProgress > 1 ? clampedProgress : null);
        } catch {
            setSavedResumePage(null);
        }

        try {
            const rawBookmarks = window.localStorage.getItem(bookmarksStorageKey);
            const parsedList = rawBookmarks ? JSON.parse(rawBookmarks) : [];
            if (Array.isArray(parsedList)) {
                const cleaned = Array.from(
                    new Set(
                        parsedList
                            .map((n) => clampPageNumber(n, maxPageCount))
                            .filter((n) => Number.isFinite(n) && n >= 1)
                    )
                ).sort((a, b) => a - b);
                setBookmarkedPages(cleaned);
            } else {
                setBookmarkedPages([]);
            }
        } catch {
            setBookmarkedPages([]);
        }
    }, [progressStorageKey, bookmarksStorageKey, maxPageCount]);

    useEffect(() => {
        const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
        setSpeechSupported(supported);
        return () => {
            speechSessionRef.current += 1;
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                    window.speechSynthesis.cancel();
                } catch {
                    // Ignore speech engine teardown errors
                }
            }
            if (copyTimerRef.current) {
                clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (router?.query?.view === 'reader') {
            setViewMode('reader');
        } else if (router?.query?.view === 'flipbook') {
            setViewMode('flipbook');
        }
    }, [router?.query?.view]);

    const spreads = useMemo(() => buildBookSpreads(pages, singlePageViewport), [pages, singlePageViewport]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncViewport = () => {
            const nextSingle = !readerShowsSpreads({ width: window.innerWidth, height: window.innerHeight });
            setSinglePageViewport((prevSingle) => {
                if (prevSingle !== nextSingle) {
                    const nextSpreads = buildBookSpreads(pages, nextSingle);
                    setSpreadIndex(findSpreadIndexForPage(nextSpreads, activePageRef.current));
                }
                return nextSingle;
            });
        };
        syncViewport();
        window.addEventListener('resize', syncViewport);
        return () => window.removeEventListener('resize', syncViewport);
    }, [pages]);

    useEffect(() => {
        const rawPageQuery = Array.isArray(router?.query?.page)
            ? router.query.page[0]
            : router?.query?.page;
        const target = clampPageNumber(rawPageQuery, maxPageCount);
        if (!target) return;
        setActivePageNumber(target);
        activePageRef.current = target;
        setSpreadIndex(findSpreadIndexForPage(spreads, target));
        if (viewMode === 'reader' && typeof document !== 'undefined') {
            const el = document.getElementById(`reader-page-${target}`);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }, [router?.query?.page, maxPageCount, spreads, viewMode]);

    // Reopen on the last page read unless the link names a page.
    useEffect(() => {
        if (resumeAppliedRef.current || !router?.isReady) return;
        if (!savedResumePage || savedResumePage <= 1) return;
        resumeAppliedRef.current = true;
        if (router.query?.page) return;
        setActivePageNumber(savedResumePage);
        activePageRef.current = savedResumePage;
        setSpreadIndex(findSpreadIndexForPage(spreads, savedResumePage));
        setResumedFromPage(savedResumePage);
    }, [savedResumePage, router?.isReady, router?.query?.page, spreads]);

    const boundedSpreadIndex = Math.min(Math.max(0, spreadIndex), Math.max(0, spreads.length - 1));
    const currentSpread = spreads[boundedSpreadIndex] || { label: 'Page 1', pages: pages.slice(0, 1) };

    const goPrevSpread = useCallback(() => {
        turnScrollPendingRef.current = true;
        setSpreadIndex((prev) => {
            const next = Math.max(0, prev - 1);
            const firstPage = Number(spreads[next]?.pages?.[0]?.pageNumber || 1);
            setActivePageNumber(firstPage);
            activePageRef.current = firstPage;
            return next;
        });
    }, [spreads]);

    const goNextSpread = useCallback(() => {
        turnScrollPendingRef.current = true;
        setSpreadIndex((prev) => {
            const next = Math.min(Math.max(0, spreads.length - 1), prev + 1);
            const firstPage = Number(spreads[next]?.pages?.[0]?.pageNumber || 1);
            setActivePageNumber(firstPage);
            activePageRef.current = firstPage;
            return next;
        });
    }, [spreads]);

    // A turned spread (ArrowLeft / ArrowRight, the buttons or the scrubber)
    // scrolls into view when any part of it, controls included, is off screen.
    useEffect(() => {
        if (!turnScrollPendingRef.current) return;
        turnScrollPendingRef.current = false;
        if (viewMode !== 'flipbook' || typeof window === 'undefined') return;
        const el = spreadWrapRef.current;
        if (!el || typeof el.getBoundingClientRect !== 'function') return;
        const rect = el.getBoundingClientRect();
        const topOffset = parseFloat(window.getComputedStyle(el).scrollMarginTop) || 0;
        const fullyVisible = rect.top >= topOffset - 1 && rect.bottom <= window.innerHeight + 1;
        if (!fullyVisible && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [boundedSpreadIndex, viewMode]);

    // Once the current spread has rendered, warm the browser cache with the
    // next and previous spreads' pictures so a turn never shows empty boxes.
    useEffect(() => {
        if (viewMode !== 'flipbook' || typeof window === 'undefined' || typeof window.Image !== 'function') {
            return undefined;
        }
        // Warm the same optimized copies the pages will show, not the raw files.
        // With the same srcset and sizes, so the browser warms the very copy the page will pick.
        const raws = adjacentSpreadImageUrls(spreads, boundedSpreadIndex).filter(
            (raw) => !preloadedImageUrlsRef.current.has(magazineScreenImageUrl(raw))
        );
        if (raws.length === 0) return undefined;
        const run = () => {
            for (const raw of raws) {
                const url = magazineScreenImageUrl(raw);
                if (preloadedImageUrlsRef.current.has(url)) continue;
                preloadedImageUrlsRef.current.add(url);
                const img = new window.Image();
                img.decoding = 'async';
                const srcSet = magazineScreenImageSrcSet(raw);
                if (srcSet) {
                    img.sizes = MAGAZINE_SCREEN_IMAGE_SIZES;
                    img.srcset = srcSet;
                }
                img.src = url;
                preloadedImagesRef.current.push(img);
            }
        };
        const idleId =
            typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(run, { timeout: 700 }) : null;
        const timerId = idleId === null ? window.setTimeout(run, 150) : null;
        return () => {
            if (idleId !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [spreads, boundedSpreadIndex, viewMode]);

    const currentSpreadPreloads = useMemo(
        () =>
            spreadMainImageUrls(currentSpread)
                .slice(0, 4)
                .map((raw) => ({ href: magazineScreenImageUrl(raw), srcSet: magazineScreenImageSrcSet(raw) })),
        [currentSpread]
    );

    // Switching to Reader View keeps the reader's place: it opens on the article
    // for the page they were looking at, not at the top of the issue.
    const readerScrollTargetRef = useRef(0);
    const openReaderAtCurrentPage = useCallback(() => {
        readerScrollTargetRef.current = clampPageNumber(activePageRef.current, maxPageCount) || 1;
        setViewMode('reader');
    }, [maxPageCount]);

    useEffect(() => {
        if (viewMode !== 'reader' || !readerScrollTargetRef.current || typeof document === 'undefined') return;
        const target = readerScrollTargetRef.current;
        readerScrollTargetRef.current = 0;
        if (target <= 1) return;
        let best = null;
        for (const el of document.querySelectorAll('[id^="reader-page-"]')) {
            const n = Number(el.id.slice('reader-page-'.length));
            if (Number.isFinite(n) && n <= target && (!best || n > best.n)) best = { n, el };
        }
        if (best) best.el.scrollIntoView({ block: 'start' });
    }, [viewMode]);

    const jumpToPageNumber = useCallback(
        (pageNum) => {
            const target = clampPageNumber(pageNum, maxPageCount) || 1;
            setActivePageNumber(target);
            activePageRef.current = target;
            setSpreadIndex(findSpreadIndexForPage(spreads, target));
            setViewMode('flipbook');
            setTocOpen(false);
        },
        [spreads, maxPageCount]
    );

    const handleTocItemSelect = useCallback(
        (pageNum) => {
            const target = clampPageNumber(pageNum, maxPageCount) || 1;
            setActivePageNumber(target);
            activePageRef.current = target;
            setSpreadIndex(findSpreadIndexForPage(spreads, target));
            setTocOpen(false);
            if (viewMode === 'reader') {
                if (typeof document !== 'undefined') {
                    const el = document.getElementById(`reader-page-${target}`);
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                }
                return;
            }
            setViewMode('flipbook');
        },
        [spreads, maxPageCount, viewMode]
    );

    const toggleBookmarkCurrentPage = useCallback(() => {
        const target = clampPageNumber(activePageRef.current, maxPageCount) || 1;
        setBookmarkedPages((prev) => {
            const existsInList = prev.includes(target);
            const next = existsInList
                ? prev.filter((p) => p !== target)
                : [...prev, target].sort((a, b) => a - b);
            if (typeof window !== 'undefined') {
                try {
                    window.localStorage.setItem(bookmarksStorageKey, JSON.stringify(next));
                } catch {
                    // Ignore storage errors
                }
            }
            return next;
        });
    }, [maxPageCount, bookmarksStorageKey]);

    const audioChapters = useMemo(() => buildAudioNarrationChapters(pages, manifest), [pages, manifest]);
    const boundedAudioChapterIdx = Math.min(
        Math.max(0, audioChapterIdx),
        Math.max(0, audioChapters.length - 1)
    );
    const activeAudioChapter = audioChapters[boundedAudioChapterIdx] || audioChapters[0] || null;

    const speakChapterAtIndex = useCallback(
        (chapterIdx) => {
            if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
            const safeIdx = Math.min(Math.max(0, chapterIdx), Math.max(0, audioChapters.length - 1));
            const chapter = audioChapters[safeIdx];
            if (!chapter?.script) return;

            setAudioChapterIdx(safeIdx);
            setAudioBarOpen(true);
            const sessionId = speechSessionRef.current + 1;
            speechSessionRef.current = sessionId;

            try {
                window.speechSynthesis.cancel();
                if (typeof SpeechSynthesisUtterance === 'undefined') return;
                const utterance = new SpeechSynthesisUtterance(chapter.script);
                utterance.rate = 1.0;
                utterance.pitch = 1.0;
                utterance.onend = () => {
                    if (speechSessionRef.current !== sessionId) return;
                    if (safeIdx + 1 < audioChapters.length) {
                        speakChapterAtIndex(safeIdx + 1);
                    } else {
                        setAudioStatus('idle');
                    }
                };
                utterance.onerror = () => {
                    if (speechSessionRef.current === sessionId) {
                        setAudioStatus('idle');
                    }
                };
                window.speechSynthesis.speak(utterance);
                setAudioStatus('playing');
                if (chapter.startPage) {
                    const target = clampPageNumber(chapter.startPage, maxPageCount) || 1;
                    setActivePageNumber(target);
                    activePageRef.current = target;
                    setSpreadIndex(findSpreadIndexForPage(spreads, target));
                }
            } catch {
                setAudioStatus('idle');
            }
        },
        [audioChapters, maxPageCount, spreads]
    );

    const handleAudioPlayPause = useCallback(() => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
        setAudioBarOpen(true);
        if (audioStatus === 'playing') {
            try {
                window.speechSynthesis.pause();
                setAudioStatus('paused');
            } catch {
                // Ignore pause errors
            }
            return;
        }
        if (audioStatus === 'paused') {
            try {
                window.speechSynthesis.resume();
                setAudioStatus('playing');
                return;
            } catch {
                // Fall back to fresh chapter speak
            }
        }
        speakChapterAtIndex(boundedAudioChapterIdx);
    }, [audioStatus, boundedAudioChapterIdx, speakChapterAtIndex]);

    const handleAudioStop = useCallback(() => {
        speechSessionRef.current += 1;
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignore cancel errors
            }
        }
        setAudioStatus('idle');
    }, []);

    const handleShareCurrentPage = useCallback(async () => {
        const shareUrl = `${MAGAZINE_SITE_URL}/hub/magazine/${manifest.slug}?page=${activePageNumber}`;
        const activePg = pages.find((p) => Number(p.pageNumber) === Number(activePageNumber));
        const shareTitle = stripMagazineDashes(
            activePg?.headline
                ? `${activePg.headline} - ${MAGAZINE_MASTHEAD} Page ${activePageNumber}`
                : `${MAGAZINE_MASTHEAD} Issue #${manifest.issueNumber} (Page ${activePageNumber})`
        );

        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title: shareTitle, url: shareUrl });
                return;
            } catch {
                // Fall through to clipboard copy if user dismisses or share fails
            }
        }

        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(shareUrl);
                setShareCopied(true);
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(() => setShareCopied(false), 2400);
            } catch {
                // Ignore clipboard permission restrictions
            }
        }
    }, [manifest.slug, manifest.issueNumber, activePageNumber, pages]);

    const searchMatches = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return [];
        const tokens = q.split(/\s+/).filter(Boolean);
        if (tokens.length === 0) return [];

        const results = [];
        for (const p of pages) {
            const standingSnippets = Array.isArray(p?.standings)
                ? p.standings.map((r) =>
                      [
                          r?.playerName,
                          r?.player_name,
                          r?.username,
                          r?.winner,
                          r?.name,
                          r?.tour,
                          r?.eventDetail,
                          r?.gameType,
                      ]
                          .filter(Boolean)
                          .join(' ')
                  )
                : [];
            const itemSnippets = Array.isArray(p?.items)
                ? p.items.map((it) =>
                      [
                          it?.headline,
                          it?.title,
                          it?.name,
                          it?.room_name,
                          it?.city,
                          it?.state,
                          it?.location,
                          it?.category,
                          it?.summary,
                          it?.question,
                          it?.label,
                      ]
                          .filter(Boolean)
                          .join(' ')
                  )
                : [];
            const hay = [
                `page ${p.pageNumber}`,
                `p.${p.pageNumber}`,
                p.headline,
                p.subheadline,
                p.department,
                ...(Array.isArray(p?.paragraphs) ? p.paragraphs : []),
                ...itemSnippets,
                ...standingSnippets,
                p?.spot?.title,
                p?.spot?.situation,
                p?.spot?.category,
            ]
                .filter(Boolean)
                .join(' | ')
                .toLowerCase();

            if (!tokens.every((tok) => hay.includes(tok))) continue;

            let snippetLabel = stripMagazineDashes(p.headline || p.department || `Page ${p.pageNumber}`);
            const matchedStanding = Array.isArray(p?.standings)
                ? p.standings.find((r) => {
                      const rowName = String(
                          r?.playerName || r?.player_name || r?.username || r?.winner || r?.name || ''
                      ).toLowerCase();
                      return rowName && tokens.some((tok) => rowName.includes(tok));
                  })
                : null;
            if (matchedStanding) {
                snippetLabel = stripMagazineDashes(
                    matchedStanding.playerName ||
                        matchedStanding.player_name ||
                        matchedStanding.username ||
                        matchedStanding.winner ||
                        matchedStanding.name ||
                        snippetLabel
                );
            } else if (Array.isArray(p?.items)) {
                const matchedItem = p.items.find((it) => {
                    const label = String(
                        it?.headline || it?.title || it?.name || it?.room_name || it?.question || ''
                    ).toLowerCase();
                    return label && tokens.some((tok) => label.includes(tok));
                });
                if (matchedItem) {
                    snippetLabel = stripMagazineDashes(
                        matchedItem.headline ||
                            matchedItem.title ||
                            matchedItem.name ||
                            matchedItem.room_name ||
                            matchedItem.question ||
                            snippetLabel
                    );
                }
            }

            const trimmedLabel = snippetLabel.length > 42 ? `${snippetLabel.slice(0, 39).trim()}...` : snippetLabel;
            results.push({
                pageNumber: Number(p.pageNumber),
                label: trimmedLabel,
                department: stripMagazineDashes(p.department || MAGAZINE_MASTHEAD),
            });
        }
        return results.slice(0, 14);
    }, [pages, searchQuery]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setTocOpen(false);
                if (searchQuery) setSearchQuery('');
                return;
            }
            if (e.metaKey || e.ctrlKey || e.altKey || e.target?.isContentEditable) return;
            const tag = String(e.target?.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            if (e.key === '/') {
                e.preventDefault();
                if (searchInputRef.current) {
                    searchInputRef.current.focus();
                }
                return;
            }
            if (viewMode !== 'flipbook') return;
            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goPrevSpread();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                goNextSpread();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [viewMode, goPrevSpread, goNextSpread, searchQuery]);

    const canonicalUrl = `${MAGAZINE_SITE_URL}/hub/magazine/${manifest.slug}`;
    const fittedBaseTitle = firstThatFits([
        `Magazine Issue #${manifest.issueNumber} (${manifest.periodLabel})`,
        `Poker Magazine Issue #${manifest.issueNumber}`,
        `Magazine Issue #${manifest.issueNumber}`,
    ]);
    const pageTitle = fittedBaseTitle.includes('Smarter.Poker')
        ? fittedBaseTitle
        : `${fittedBaseTitle} | Smarter.Poker`;
    const rawPageDesc = stripMagazineDashes(`${manifest.coverHeadline}: ${manifest.coverSubheadline}`);
    const pageDesc =
        rawPageDesc.length >= 110
            ? rawPageDesc
            : stripMagazineDashes(
                  `${rawPageDesc}. Read The Full ${maxPageCount}-Page Smarter.Poker Magazine Issue #${manifest.issueNumber} (${manifest.periodLabel}) Featuring GTO Strategy Labs, Global POY Standings, And Kings Club 25450 Champions.`
              );
    const activePageObj = useMemo(
        () => pages.find((p) => Number(p.pageNumber) === Number(activePageNumber)) || pages[0] || null,
        [pages, activePageNumber]
    );
    const coverImageUrl = manifest.coverImageUrl?.startsWith('http')
        ? manifest.coverImageUrl
        : `${MAGAZINE_SITE_URL}${manifest.coverImageUrl || FALLBACK_MAGAZINE_IMAGE}`;
    const ogImageUrl =
        activePageNumber >= 2
            ? buildMagazineCardOgUrl(manifest, activePageObj, activePageNumber)
            : buildMagazineCardOgUrl(manifest, pages[0] || activePageObj, 1);
    const shareMetaUrl =
        activePageNumber >= 2 ? `${canonicalUrl}?page=${activePageNumber}` : canonicalUrl;
    const robotsDirective = issue?.isPreview ? ['noindex', 'follow'].join(',') : 'index,follow';
    const printHref = `/hub/magazine/print/${manifest.slug}${issue?.isPreview ? '?preview=1' : ''}`;
    const pdfDownloadHref = `/api/news/magazine-pdf?issue=${encodeURIComponent(manifest.slug)}&download=1${issue?.isPreview ? '&preview=1' : ''}`;
    const isDraftPreview = Boolean(issue?.isPreview);
    const handlePdfDownloadClick = useCallback(
        (e) => {
            // A draft PDF is admin-only, and a plain link carries no Authorization header.
            if (!isDraftPreview) return;
            e.preventDefault();
            downloadAdminDraftPdf(pdfDownloadHref, `Smarter-Poker-Magazine-${manifest.slug}.pdf`).catch(() => {});
        },
        [isDraftPreview, pdfDownloadHref, manifest.slug]
    );
    const isCurrentPageBookmarked = bookmarkedPages.includes(activePageNumber);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'PublicationIssue',
                '@id': `${canonicalUrl}#issue`,
                url: canonicalUrl,
                issueNumber: String(manifest.issueNumber),
                name: manifest.title,
                description: pageDesc,
                image: coverImageUrl,
                pageStart: 1,
                pageEnd: manifest.pageCount || pages.length || 48,
                ...(issue?.publishedAt ? { datePublished: issue.publishedAt } : {}),
                isPartOf: {
                    '@type': 'Periodical',
                    name: MAGAZINE_MASTHEAD,
                    url: `${MAGAZINE_SITE_URL}/hub/magazine`,
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${MAGAZINE_SITE_URL}/` },
                    { '@type': 'ListItem', position: 2, name: 'Hub', item: `${MAGAZINE_SITE_URL}/hub` },
                    { '@type': 'ListItem', position: 3, name: 'Monthly Magazine', item: `${MAGAZINE_SITE_URL}/hub/magazine` },
                    {
                        '@type': 'ListItem',
                        position: 4,
                        name: `Issue #${manifest.issueNumber} (${manifest.periodLabel})`,
                        item: canonicalUrl,
                    },
                ],
            },
        ],
    };

    const readerPages = useMemo(() => sortReaderPages(pages), [pages]);

    const tocEntries = useMemo(() => {
        // The printed contents pages are the edited source of truth, so the
        // drawer lists exactly what pages 4 and 5 list (benchmark rule 6).
        const printed = contentsEntriesFromPages(pages);
        if (printed.length > 0) return printed;
        if (Array.isArray(manifest.toc) && manifest.toc.length > 0) {
            return manifest.toc;
        }
        return pages
            .filter((p) => p.headline)
            .map((p) => ({
                pageNumber: p.pageNumber,
                headline: p.headline,
                department: p.department,
                tocGroup: p.tocGroup || 'departments',
            }));
    }, [manifest.toc, pages]);

    return (
        <>
            <Head>
                <title>{pageTitle}</title>
                <meta name="description" content={pageDesc} />
                <meta name="robots" content={robotsDirective} />
                <link key="canonical" rel="canonical" href={canonicalUrl} />
                <meta key="og-url" property="og:url" content={shareMetaUrl} />
                <meta key="og-title" property="og:title" content={pageTitle} />
                <meta key="og-description" property="og:description" content={pageDesc} />
                <meta key="og-image" property="og:image" content={ogImageUrl} />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-title" name="twitter:title" content={pageTitle} />
                <meta key="twitter-description" name="twitter:description" content={pageDesc} />
                <meta key="twitter-image" name="twitter:image" content={ogImageUrl} />
                <link
                    key="magazine-rss"
                    rel="alternate"
                    type="application/rss+xml"
                    title="Smarter.Poker Magazine RSS"
                    href="https://smarter.poker/hub/magazine/rss.xml"
                />
                <style
                    dangerouslySetInnerHTML={{
                        __html: [
                            '@media (max-width: 1239px), (orientation: portrait) { .sp-mag-flipbook-spread-grid { grid-template-columns: 1fr !important; } .sp-mag-flipbook-spread-cell { border-right: none !important; } }',
                            '.sp-mag-phone-reader-tip { display: none; }',
                            // Keyboard readers always see where they are.
                            '.sp-mag-reader a:focus-visible, .sp-mag-reader button:focus-visible, .sp-mag-reader input:focus-visible, .sp-mag-reader select:focus-visible, .sp-mag-reader [tabindex]:focus-visible { outline: 2px solid #4fc1b3 !important; outline-offset: 2px; }',
                            '.sp-mag-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }',
                            '.sp-mag-skip-link { position: absolute; left: 8px; top: -60px; z-index: 100; background: #4fc1b3; color: #05070a; font-weight: 900; padding: 10px 14px; text-decoration: none; }',
                            '.sp-mag-skip-link:focus { top: 8px; }',
                            // Readers who ask for less motion get no slides or zoom easing.
                            '@media (prefers-reduced-motion: reduce) { .sp-mag-reader *, .sp-mag-reader *::before, .sp-mag-reader *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }',
                            // Every reader control is a 44px touch target.
                            '.sp-mag-toolbar-actions button, .sp-mag-flipbook-nav button, .sp-mag-toc-drawer button, .sp-mag-thumbs button { min-height: 44px; }',
                            '.sp-mag-thumbs { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: thin; padding-bottom: 4px; -webkit-overflow-scrolling: touch; }',
                            '.sp-mag-thumbs button { flex: 0 0 auto; width: 92px; padding: 0; background: #05070a; border: 1px solid #1b2c3d; color: #9fb3c8; cursor: pointer; display: flex; flex-direction: column; }',
                            '.sp-mag-thumbs button[aria-current="true"] { border-color: #4fc1b3; color: #ffffff; }',
                            '.sp-mag-thumbs img, .sp-mag-thumbs .sp-mag-thumb-blank { width: 100%; aspect-ratio: 3 / 2; object-fit: cover; display: block; background: #102131; }',
                            '.sp-mag-thumbs span { font-size: 11px; font-weight: 800; padding: 4px 2px; text-align: center; }',
                            '@media (max-width: 600px) { .sp-mag-toolbar-actions { flex-wrap: nowrap !important; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; scrollbar-width: none; width: 100%; padding-bottom: 2px; } .sp-mag-toolbar-actions::-webkit-scrollbar { display: none; } .sp-mag-toolbar-actions > * { flex: 0 0 auto; white-space: nowrap; } .sp-mag-phone-reader-tip { display: flex; } .sp-mag-flipbook-main { padding-top: 12px !important; } }',
                        ].join('\n'),
                    }}
                />
                {viewMode === 'flipbook' &&
                    currentSpreadPreloads.map(({ href, srcSet }, i) => (
                        <link
                            key={`mag-preload:${href}`}
                            rel="preload"
                            as="image"
                            href={href}
                            imageSrcSet={srcSet}
                            imageSizes={srcSet ? MAGAZINE_SCREEN_IMAGE_SIZES : undefined}
                            fetchPriority={i === 0 ? 'high' : undefined}
                        />
                    ))}
                <script
                    key="magazine-issue-jsonld"
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
                />
            </Head>

            <div
                className="sp-mag-reader"
                style={{
                    minHeight: '100vh',
                    background: '#05070a',
                    color: '#ffffff',
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
                }}
            >
                <a className="sp-mag-skip-link" href="#sp-mag-pages">
                    Skip To The Magazine
                </a>
                <header
                    style={{
                        position: 'sticky',
                        top: 0,
                        zIndex: 40,
                        background: 'rgba(11, 21, 32, 0.96)',
                        borderBottom: '1px solid #1b2c3d',
                        padding: '12px 18px',
                        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        <Link
                            href="/hub/magazine"
                            style={{
                                color: '#4fc1b3',
                                fontSize: '13px',
                                fontWeight: 800,
                                textDecoration: 'none',
                            }}
                        >
                            &larr; All Issues
                        </Link>
                        <div>
                            <div style={{ fontSize: '14px', fontWeight: 900, color: '#ffffff' }}>
                                {`${MAGAZINE_MASTHEAD} \u2022 Issue #${manifest.issueNumber}`}
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#9fb3c8' }}>
                                {`${manifest.periodLabel} \u2022 ${currentSpread.label}`}
                            </div>
                        </div>
                    </div>

                    <div
                        className="sp-mag-toolbar-actions"
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                    >
                        <button
                            type="button"
                            onClick={() => setViewMode('flipbook')}
                            style={{
                                background: viewMode === 'flipbook' ? '#4fc1b3' : '#102131',
                                color: viewMode === 'flipbook' ? '#05070a' : '#ffffff',
                                border: '1px solid #1b2c3d',
                                borderRadius: 0,
                                padding: '7px 12px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            {singlePageViewport ? 'Magazine Page View' : 'Two-Page Flipbook'}
                        </button>
                        <button
                            type="button"
                            onClick={openReaderAtCurrentPage}
                            style={{
                                background: viewMode === 'reader' ? '#4fc1b3' : '#102131',
                                color: viewMode === 'reader' ? '#05070a' : '#ffffff',
                                border: '1px solid #1b2c3d',
                                borderRadius: 0,
                                padding: '7px 12px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            Article Reader View
                        </button>

                        {/* Contents sits beside the view switch so it is one tap on a phone. */}
                        <button
                            type="button"
                            onClick={() => setTocOpen((o) => !o)}
                            style={{
                                background: '#05070a',
                                color: '#60a5fa',
                                border: '1px solid #60a5fa',
                                borderRadius: 0,
                                padding: '7px 12px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            Table Of Contents
                        </button>

                        {viewMode === 'flipbook' && (
                            <button
                                type="button"
                                onClick={() => setZoomed((z) => !z)}
                                style={{
                                    background: zoomed ? '#60a5fa' : '#05070a',
                                    color: zoomed ? '#05070a' : '#9fb3c8',
                                    border: '1px solid #1b2c3d',
                                    borderRadius: 0,
                                    padding: '7px 11px',
                                    fontSize: '12.5px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                }}
                            >
                                {zoomed ? 'Reset Zoom 100%' : 'Zoom In 135%'}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={toggleBookmarkCurrentPage}
                            aria-pressed={isCurrentPageBookmarked}
                            style={{
                                background: isCurrentPageBookmarked ? '#102131' : '#05070a',
                                color: isCurrentPageBookmarked ? '#4fc1b3' : '#ffffff',
                                border: `1px solid ${isCurrentPageBookmarked ? '#4fc1b3' : '#1b2c3d'}`,
                                borderRadius: 0,
                                padding: '7px 11px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            {isCurrentPageBookmarked ? '\u2605 Bookmarked' : '\u2606 Bookmark Page'}
                        </button>

                        {speechSupported && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (!audioBarOpen && audioStatus === 'idle') {
                                        speakChapterAtIndex(boundedAudioChapterIdx);
                                    } else {
                                        setAudioBarOpen((open) => !open);
                                    }
                                }}
                                style={{
                                    background: audioStatus === 'playing' ? '#4fc1b3' : '#05070a',
                                    color: audioStatus === 'playing' ? '#05070a' : '#60a5fa',
                                    border: '1px solid #60a5fa',
                                    borderRadius: 0,
                                    padding: '7px 11px',
                                    fontSize: '12.5px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                }}
                            >
                                {audioStatus === 'playing' ? 'Listening...' : 'Listen To Issue'}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={handleShareCurrentPage}
                            style={{
                                background: '#05070a',
                                color: shareCopied ? '#4fc1b3' : '#ffffff',
                                border: `1px solid ${shareCopied ? '#4fc1b3' : '#1b2c3d'}`,
                                borderRadius: 0,
                                padding: '7px 11px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            {shareCopied ? `Copied Page ${activePageNumber}` : `Share Page ${activePageNumber}`}
                        </button>


                        <a
                            href={pdfDownloadHref}
                            onClick={handlePdfDownloadClick}
                            style={{
                                background: '#05070a',
                                color: '#4fc1b3',
                                border: '1px solid #4fc1b3',
                                borderRadius: 0,
                                padding: '7px 11px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                textDecoration: 'none',
                            }}
                        >
                            Download PDF
                        </a>

                        <button
                            type="button"
                            className="sd-button sd-primary"
                            onClick={scrollToIssueSubscribe}
                            aria-controls={MAGAZINE_ISSUE_SUBSCRIBE_ID}
                            data-magazine-subscribe-button="capture:magazine_issue"
                            style={{ padding: '5px 13px', fontSize: '12.5px', fontWeight: 800 }}
                        >
                            Subscribe Free
                        </button>

                        <Link
                            href={printHref}
                            style={{
                                background: '#102131',
                                color: '#4fc1b3',
                                border: '1px solid #4fc1b3',
                                borderRadius: 0,
                                padding: '7px 12px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                textDecoration: 'none',
                            }}
                        >
                            Print / Save PDF
                        </Link>
                    </div>
                </header>

                <div
                    role="region"
                    aria-label="Magazine Search, Reading Progress And Bookmarks Toolbar"
                    style={{
                        background: '#081018',
                        borderBottom: '1px solid #1b2c3d',
                        padding: '10px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '10px',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 280px', maxWidth: '520px' }}>
                            <input
                                ref={searchInputRef}
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                autoComplete="off"
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                                placeholder="Search All 48 Pages... (Press /)"
                                aria-label="Search All 48 Pages"
                                style={{
                                    flex: 1,
                                    minWidth: 0,
                                    background: '#05070a',
                                    border: '1px solid #1b2c3d',
                                    borderRadius: 0,
                                    padding: '7px 12px',
                                    color: '#ffffff',
                                    fontSize: '16px',
                                    outline: 'none',
                                }}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    style={{
                                        background: '#102131',
                                        border: '1px solid #1b2c3d',
                                        color: '#4fc1b3',
                                        borderRadius: 0,
                                        padding: '7px 11px',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Clear
                                </button>
                            )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            {resumedFromPage && activePageNumber !== 1 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setResumedFromPage(null);
                                        handleTocItemSelect(1);
                                    }}
                                    style={{
                                        background: '#4fc1b3',
                                        color: '#05070a',
                                        border: 'none',
                                        borderRadius: 0,
                                        padding: '6px 14px',
                                        fontSize: '12px',
                                        fontWeight: 900,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {`Reopened At Page ${resumedFromPage}. Start At The Cover`} &rarr;
                                </button>
                            )}

                            {bookmarkedPages.length > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#9fb3c8' }}>
                                        Bookmarks:
                                    </span>
                                    {bookmarkedPages.map((bPage) => (
                                        <button
                                            key={bPage}
                                            type="button"
                                            onClick={() => handleTocItemSelect(bPage)}
                                            style={{
                                                background: bPage === activePageNumber ? '#4fc1b3' : '#102131',
                                                color: bPage === activePageNumber ? '#05070a' : '#4fc1b3',
                                                border: '1px solid #4fc1b3',
                                                borderRadius: 0,
                                                padding: '4px 10px',
                                                fontSize: '11.5px',
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            {`\u2605 P.${bPage}`}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {searchQuery.trim() !== '' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {searchMatches.length === 0 ? (
                                <span style={{ fontSize: '12.5px', color: '#9fb3c8', fontWeight: 700 }}>
                                    No Matching Pages Found In This Issue.
                                </span>
                            ) : (
                                searchMatches.map((m) => (
                                    <button
                                        key={m.pageNumber}
                                        type="button"
                                        onClick={() => {
                                            handleTocItemSelect(m.pageNumber);
                                        }}
                                        style={{
                                            background: '#0b1520',
                                            border: '1px solid #60a5fa',
                                            color: '#ffffff',
                                            borderRadius: 0,
                                            padding: '5px 11px',
                                            fontSize: '12px',
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {`P.${m.pageNumber}: ${m.label}`}
                                    </button>
                                ))
                            )}
                        </div>
                    )}

                    {speechSupported && audioBarOpen && activeAudioChapter && (
                        <div
                            role="region"
                            aria-label="Audio Issue Narration Player"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '10px',
                                background: '#0b1520',
                                border: '1px solid #1b2c3d',
                                borderRadius: 0,
                                padding: '8px 12px',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span
                                    style={{
                                        background: '#4fc1b3',
                                        color: '#05070a',
                                        fontSize: '10.5px',
                                        fontWeight: 900,
                                        letterSpacing: '1.2px',
                                        textTransform: 'uppercase',
                                        padding: '3px 8px',
                                        borderRadius: 0,
                                    }}
                                >
                                    Audio Issue
                                </span>
                                <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#ffffff' }}>
                                    {activeAudioChapter.label}
                                </span>
                                <span style={{ fontSize: '12px', color: '#9fb3c8' }}>
                                    {activeAudioChapter.headline}
                                </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    disabled={boundedAudioChapterIdx === 0}
                                    onClick={() => speakChapterAtIndex(Math.max(0, boundedAudioChapterIdx - 1))}
                                    style={{
                                        background: '#102131',
                                        color: boundedAudioChapterIdx === 0 ? '#9fb3c8' : '#ffffff',
                                        border: '1px solid #1b2c3d',
                                        borderRadius: 0,
                                        padding: '5px 10px',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        cursor: boundedAudioChapterIdx === 0 ? 'default' : 'pointer',
                                        opacity: boundedAudioChapterIdx === 0 ? 0.5 : 1,
                                    }}
                                >
                                    Prev Chapter
                                </button>
                                <button
                                    type="button"
                                    onClick={handleAudioPlayPause}
                                    style={{
                                        background: '#4fc1b3',
                                        color: '#05070a',
                                        border: 'none',
                                        borderRadius: 0,
                                        padding: '5px 12px',
                                        fontSize: '12px',
                                        fontWeight: 900,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {audioStatus === 'playing' ? 'Pause' : 'Play'}
                                </button>
                                <button
                                    type="button"
                                    disabled={boundedAudioChapterIdx >= audioChapters.length - 1}
                                    onClick={() =>
                                        speakChapterAtIndex(
                                            Math.min(audioChapters.length - 1, boundedAudioChapterIdx + 1)
                                        )
                                    }
                                    style={{
                                        background: '#102131',
                                        color:
                                            boundedAudioChapterIdx >= audioChapters.length - 1
                                                ? '#9fb3c8'
                                                : '#ffffff',
                                        border: '1px solid #1b2c3d',
                                        borderRadius: 0,
                                        padding: '5px 10px',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        cursor:
                                            boundedAudioChapterIdx >= audioChapters.length - 1
                                                ? 'default'
                                                : 'pointer',
                                        opacity: boundedAudioChapterIdx >= audioChapters.length - 1 ? 0.5 : 1,
                                    }}
                                >
                                    Next Chapter
                                </button>
                                <button
                                    type="button"
                                    onClick={handleAudioStop}
                                    style={{
                                        background: '#05070a',
                                        color: '#f87171',
                                        border: '1px solid #1b2c3d',
                                        borderRadius: 0,
                                        padding: '5px 10px',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Stop
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {tocOpen && (
                    <aside
                        className="sp-mag-toc-drawer"
                        aria-label="Magazine Table Of Contents Drawer"
                        style={{
                            position: 'fixed',
                            top: 'calc(62px + env(safe-area-inset-top, 0px))',
                            right: 0,
                            bottom: 0,
                            width: 'min(380px, 92vw)',
                            zIndex: 50,
                            background: '#0b1520',
                            borderLeft: '1px solid #1b2c3d',
                            boxShadow: '-12px 0 36px rgba(0, 0, 0, 0.7)',
                            padding: '20px',
                            overflowY: 'auto',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 900, color: '#4fc1b3' }}>
                                Table Of Contents
                            </h2>
                            <button
                                type="button"
                                onClick={() => setTocOpen(false)}
                                style={{
                                    background: '#102131',
                                    border: '1px solid #1b2c3d',
                                    color: '#ffffff',
                                    borderRadius: 0,
                                    padding: '4px 10px',
                                    fontSize: '12px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                }}
                            >
                                Close
                            </button>
                        </div>

                        <div style={{ display: 'grid', gap: '8px' }}>
                            {tocEntries.map((entry, idx) => {
                                const pNum = Number(entry?.pageNumber || entry?.page || idx + 1);
                                const endNum = Number(entry?.endPageNumber || pNum);
                                const rangeLabel = endNum > pNum ? `P. ${pNum}-${endNum}` : `P. ${pNum}`;
                                return (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => handleTocItemSelect(pNum)}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'baseline',
                                            gap: '10px',
                                            textAlign: 'left',
                                            background: '#05070a',
                                            border: '1px solid #1b2c3d',
                                            borderRadius: 0,
                                            padding: '9px 12px',
                                            color: '#ffffff',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <span style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.35 }}>
                                            {stripMagazineDashes(entry?.headline || entry?.title || `Page ${pNum}`)}
                                        </span>
                                        <strong style={{ color: '#4fc1b3', fontSize: '12.5px', flexShrink: 0 }}>
                                            {rangeLabel}
                                        </strong>
                                    </button>
                                );
                            })}
                        </div>
                    </aside>
                )}

                {viewMode === 'flipbook' ? (
                    <main
                        id="sp-mag-pages"
                        tabIndex={-1}
                        className="sp-mag-flipbook-main"
                        style={{
                            padding: '24px 16px 96px 16px',
                            overflowX: zoomed ? 'auto' : 'hidden',
                            overscrollBehaviorX: 'contain',
                            WebkitOverflowScrolling: 'touch',
                        }}
                    >
                        <h1 className="sp-mag-sr-only">{`${MAGAZINE_MASTHEAD}: ${manifest.coverHeadline || manifest.title || ''}`}</h1>
                        <div
                            className="sp-mag-phone-reader-tip"
                            role="note"
                            style={{
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '10px',
                                maxWidth: '760px',
                                margin: '0 auto 12px auto',
                                padding: '8px 12px',
                                background: '#0b1520',
                                border: '1px solid #1b2c3d',
                                borderRadius: 0,
                                fontSize: '12.5px',
                                fontWeight: 700,
                                color: '#9fb3c8',
                            }}
                        >
                            <span>Tip: Reader View Is Easier To Read On A Phone</span>
                            <button
                                type="button"
                                onClick={openReaderAtCurrentPage}
                                style={{
                                    flexShrink: 0,
                                    background: '#4fc1b3',
                                    color: '#05070a',
                                    border: 'none',
                                    borderRadius: 0,
                                    padding: '6px 12px',
                                    fontSize: '12px',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                }}
                            >
                                Open Reader View
                            </button>
                        </div>
                        <div
                            ref={spreadWrapRef}
                            className={`sp-mag-flipbook-spread-wrap${zoomed ? ' sp-mag-flipbook-spread-zoomed' : ''}`}
                            style={{
                                // Sized by width so body type is readable without zooming;
                                // a tall page scrolls down, never sideways.
                                maxWidth: spreadMaxWidth({ pageCount: currentSpread.pages.length, zoomed }),
                                width: zoomed ? '135%' : '100%',
                                margin: '0 auto',
                                scrollMarginTop: 'calc(clamp(58px, 10.2vw, 168px) + 8px)',
                                transition: 'max-width 0.22s ease, width 0.22s ease',
                            }}
                        >
                            <div
                                className="sp-mag-flipbook-spread-grid"
                                role="group"
                                aria-roledescription="spread"
                                aria-label={currentSpread.label}
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: currentSpread.pages.length === 2 ? '1fr 1fr' : '1fr',
                                    gap: '0px',
                                    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.8)',
                                    borderRadius: 0,
                                    overflow: 'hidden',
                                    border: '1px solid #1b2c3d',
                                    position: 'relative',
                                }}
                            >
                                {currentSpread.pages.map((p, idx) => (
                                    <div
                                        key={p.pageNumber}
                                        className="sp-mag-flipbook-spread-cell"
                                        style={{
                                            position: 'relative',
                                            borderRight:
                                                currentSpread.pages.length === 2 && idx === 0
                                                    ? '2px solid #05070a'
                                                    : 'none',
                                        }}
                                    >
                                        <MagazinePageSheet
                                            page={p}
                                            issueMeta={manifest}
                                            mode="screen"
                                            onSelectPage={jumpToPageNumber}
                                        />
                                    </div>
                                ))}
                            </div>

                            <div
                                className="sp-mag-flipbook-nav"
                                style={{
                                    marginTop: '20px',
                                    background: '#0b1520',
                                    border: '1px solid #1b2c3d',
                                    borderRadius: 0,
                                    padding: '14px 18px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '12px',
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '12px',
                                        flexWrap: 'wrap',
                                    }}
                                >
                                    <button
                                        type="button"
                                        onClick={goPrevSpread}
                                        disabled={boundedSpreadIndex === 0}
                                        aria-keyshortcuts="ArrowLeft"
                                        style={{
                                            background: boundedSpreadIndex === 0 ? '#05070a' : '#102131',
                                            color: boundedSpreadIndex === 0 ? '#9fb3c8' : '#ffffff',
                                            border: '1px solid #1b2c3d',
                                            borderRadius: 0,
                                            padding: '9px 16px',
                                            fontSize: '13px',
                                            fontWeight: 800,
                                            cursor: boundedSpreadIndex === 0 ? 'default' : 'pointer',
                                            opacity: boundedSpreadIndex === 0 ? 0.5 : 1,
                                        }}
                                    >
                                        &larr; Previous Spread
                                    </button>

                                    <div
                                        role="status"
                                        aria-live="polite"
                                        aria-atomic="true"
                                        style={{ fontSize: '13.5px', fontWeight: 800, color: '#4fc1b3' }}
                                    >
                                        {`${currentSpread.label} Of ${manifest.pageCount || pages.length} Pages`}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={goNextSpread}
                                        disabled={boundedSpreadIndex >= spreads.length - 1}
                                        aria-keyshortcuts="ArrowRight"
                                        style={{
                                            background: boundedSpreadIndex >= spreads.length - 1 ? '#05070a' : '#4fc1b3',
                                            color: boundedSpreadIndex >= spreads.length - 1 ? '#9fb3c8' : '#05070a',
                                            border: '1px solid #1b2c3d',
                                            borderRadius: 0,
                                            padding: '9px 16px',
                                            fontSize: '13px',
                                            fontWeight: 900,
                                            cursor: boundedSpreadIndex >= spreads.length - 1 ? 'default' : 'pointer',
                                            opacity: boundedSpreadIndex >= spreads.length - 1 ? 0.5 : 1,
                                        }}
                                    >
                                        Next Spread &rarr;
                                    </button>
                                </div>

                                {spreads.length > 1 && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#9fb3c8' }}>Cover</span>
                                        <input
                                            type="range"
                                            min={0}
                                            max={spreads.length - 1}
                                            value={boundedSpreadIndex}
                                            onChange={(e) => {
                                                const nextIdx = Number(e.target.value);
                                                turnScrollPendingRef.current = true;
                                                setSpreadIndex(nextIdx);
                                                const firstPage = Number(spreads[nextIdx]?.pages?.[0]?.pageNumber || 1);
                                                setActivePageNumber(firstPage);
                                                activePageRef.current = firstPage;
                                            }}
                                            aria-label="Scrub Magazine Spreads"
                                            aria-valuetext={currentSpread.label}
                                            style={{ flex: 1, accentColor: '#4fc1b3', cursor: 'pointer' }}
                                        />
                                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#9fb3c8' }}>Back Cover</span>
                                    </div>
                                )}

                                {spreads.length > 1 && (
                                    <nav className="sp-mag-thumbs" aria-label="Magazine Spread Thumbnails">
                                        {spreads.map((spread, sIdx) => {
                                            const thumb = magazineThumbUrl(spreadMainImageUrls(spread)[0]);
                                            const first = Number(spread?.pages?.[0]?.pageNumber || 1);
                                            const last = Number(spread?.pages?.[spread.pages.length - 1]?.pageNumber || first);
                                            const short = last > first ? `${first}-${last}` : String(first);
                                            return (
                                                <button
                                                    key={spread.label}
                                                    type="button"
                                                    aria-current={sIdx === boundedSpreadIndex ? 'true' : undefined}
                                                    aria-label={`Go To ${spread.label}`}
                                                    onClick={() => {
                                                        turnScrollPendingRef.current = true;
                                                        setSpreadIndex(sIdx);
                                                        setActivePageNumber(first);
                                                        activePageRef.current = first;
                                                    }}
                                                >
                                                    {thumb ? (
                                                        <img
                                                            src={thumb}
                                                            alt=""
                                                            loading="lazy"
                                                            decoding="async"
                                                            width={92}
                                                            height={61}
                                                            onError={(e) => {
                                                                e.currentTarget.style.visibility = 'hidden';
                                                            }}
                                                            ref={(el) => {
                                                                if (el && el.complete && !el.naturalWidth) el.style.visibility = 'hidden';
                                                            }}
                                                        />
                                                    ) : (
                                                        <div className="sp-mag-thumb-blank" />
                                                    )}
                                                    <span>{sIdx === 0 ? 'Cover' : `P. ${short}`}</span>
                                                </button>
                                            );
                                        })}
                                    </nav>
                                )}
                            </div>
                        </div>
                    </main>
                ) : (
                    <main
                        id="sp-mag-pages"
                        tabIndex={-1}
                        style={{ maxWidth: '820px', margin: '0 auto', padding: '28px 16px 110px 16px' }}
                    >
                        <section
                            style={{
                                background: '#0b1520',
                                border: '1px solid #1b2c3d',
                                borderLeft: '4px solid #4fc1b3',
                                borderRadius: 0,
                                padding: '24px',
                                marginBottom: '26px',
                            }}
                        >
                            <div
                                style={{
                                    fontSize: '12px',
                                    fontWeight: 800,
                                    letterSpacing: '2px',
                                    textTransform: 'uppercase',
                                    color: '#4fc1b3',
                                    marginBottom: '6px',
                                }}
                            >
                                {readerEditionLabel(manifest)}
                            </div>
                            <h1
                                style={{
                                    margin: '0 0 8px 0',
                                    fontSize: 'clamp(24px, 4vw, 34px)',
                                    fontWeight: 900,
                                    color: '#ffffff',
                                    fontFamily: "Georgia, 'Times New Roman', serif",
                                }}
                            >
                                {manifest.coverHeadline}
                            </h1>
                            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#9fb3c8' }}>
                                {manifest.coverSubheadline}
                            </p>
                        </section>

                        {readerPages.map((page, idx) => {
                            const groupKey = page.tocGroup || 'departments';
                            const prevGroupKey = idx > 0 ? readerPages[idx - 1].tocGroup || 'departments' : '';
                            const groupLabel =
                                MAGAZINE_TOC_GROUPS.find((grp) => grp.key === groupKey)?.label || '';
                            return (
                                <div key={page.pageNumber}>
                                    {groupKey !== prevGroupKey && groupLabel && (
                                        <h2
                                            style={{
                                                margin: idx === 0 ? '0 0 14px 0' : '30px 0 14px 0',
                                                fontSize: '15px',
                                                fontWeight: 900,
                                                letterSpacing: '1.8px',
                                                textTransform: 'uppercase',
                                                color: '#60a5fa',
                                                borderBottom: '1px solid #1b2c3d',
                                                paddingBottom: '8px',
                                            }}
                                        >
                                            {groupLabel}
                                        </h2>
                                    )}
                                    <ArticleReaderSectionCard
                                        page={page}
                                        readerIndex={idx}
                                        issueSlug={manifest.slug}
                                        onJumpFlipbookPage={jumpToPageNumber}
                                    />
                                </div>
                            );
                        })}
                    </main>
                )}
                {/* The Smarter.Poker Test board and Send Us A Hand (Dan, 2026-12-23). A
                    draft preview has no board: scores save on published issues only. */}
                <MagazineReaderDesk
                    slug={issue?.isPreview ? '' : manifest.slug}
                    quizPage={(pages.find((p) => p?.kind === 'the_test_quiz') || {}).pageNumber || 0}
                    onOpenQuiz={jumpToPageNumber}
                />
                <div
                    id={MAGAZINE_ISSUE_SUBSCRIBE_ID}
                    data-magazine-subscribe="capture:magazine_issue"
                    style={{ maxWidth: '1080px', margin: '0 auto', padding: '0 20px', scrollMarginTop: '120px' }}
                >
                    <NewsletterCaptureBar
                        variant="inline"
                        alwaysVisible
                        pathname={`/hub/magazine/${issue?.slug || ''}`}
                        source="capture:magazine_issue"
                    />
                </div>
                <div style={{ maxWidth: '1080px', margin: '28px auto 0', padding: '0 20px' }}>
                    <SmarterAccountUnlockGate
                        variant="editorial-wire"
                        context="magazine-issue"
                        redirectPath={`/hub/magazine/${issue?.slug || ''}`}
                    />
                </div>
            </div>
        </>
    );
}
