/**
 * A PAGE FOR EVERY STORY (Dan, 2026-12-23).
 *
 * Until now every page of an issue shared the issue's one address
 * (/hub/magazine/2026-11), so a search engine indexed one 48-page issue and
 * never an article. Each story an issue lists in its contents now has its own
 * address, /hub/magazine/<issue>/<story-slug>, with its own title,
 * description, canonical, Open Graph tags, Article structured data,
 * breadcrumb and sitemap entry.
 *
 * WHAT A STORY IS
 *   One entry of the issue's contents (manifest.toc): a headline and the
 *   run of pages it covers (pageNumber .. endPageNumber). The cover, the
 *   contents pages and the back cover are never stories. The contents list is
 *   the one source, so the page, the sitemap and the publish ping can never
 *   disagree about which stories exist.
 *
 * WHY A SLUG NEVER CHANGES ONCE PUBLISHED
 *   A published issue can be recompiled (a corrected headline, a refreshed
 *   page), and a slug read off the headline would then move and break every
 *   link and every indexed address. So:
 *     - Each story has an identity that survives a rewrite: its page kind and
 *       which occurrence of that kind it is (cover_feature#0, news_rail#1).
 *     - When an issue goes public, and every time a public issue is written
 *       again, the slugs are frozen into manifest.meta.storySlugs as
 *       { key, slug } pairs. Freezing only ever adds: a frozen pair is never
 *       changed or dropped, and a new slug never reuses a frozen one.
 *     - An issue that went public before slugs were frozen is frozen from
 *       the manifest that was live, never from the rewrite, so its slugs are
 *       the ones it has been serving.
 *     - A frozen slug whose story has since left the issue is "retired": its
 *       address sends the reader to the full issue instead of a 404.
 *
 * Pure: imports only the schema helpers, no React, no network, so a law test
 * can run it directly (__tests__/magazine-story-pages.law.test.mjs).
 */
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_SITE_URL,
    isMagazineFallbackImageUrl,
    stripMagazineDashes,
} from './magazineSchema.mjs';

/** The real logo, used as the publisher logo in every story's structured data. */
export const MAGAZINE_STORY_PUBLISHER_LOGO = '/images/magazine/smarter-poker-wordmark.webp';

/** The subscribe source a story page's Weekly Wire bar reports (the subscribe API keeps it as given). */
export const MAGAZINE_STORY_SUBSCRIBE_SOURCE = 'capture:magazine_story';

/** Longest slug, cut on a word boundary. */
export const STORY_SLUG_MAX = 72;

/** The shape every story slug has (and the only shape the story route accepts). */
export const STORY_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Page kinds that are never a story of their own. */
export const NON_STORY_PAGE_KINDS = Object.freeze(['front_cover', 'toc_left', 'toc_right', 'back_cover']);

/** The issue slug shape the issue route accepts. */
const ISSUE_SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

function cleanText(raw) {
    if (raw === null || raw === undefined || typeof raw === 'object') return '';
    return stripMagazineDashes(String(raw)).replace(/\s+/g, ' ').trim();
}

/**
 * The slug a headline reads as: ASCII, lower case, words joined by single
 * hyphens, at most STORY_SLUG_MAX characters and never cut mid word.
 */
export function slugifyStoryTitle(raw) {
    const text = cleanText(raw)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/['\u2018\u2019]/g, '')
        .replace(/(\d)[.,](\d)/g, '$1$2')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    if (!text) return 'story';
    if (text.length <= STORY_SLUG_MAX) return text;
    const cut = text.slice(0, STORY_SLUG_MAX + 1);
    const lastHyphen = cut.lastIndexOf('-');
    const out = (lastHyphen > STORY_SLUG_MAX * 0.5 ? cut.slice(0, lastHyphen) : text.slice(0, STORY_SLUG_MAX)).replace(/-+$/g, '');
    return out || 'story';
}

function finitePage(raw) {
    const num = Number(raw);
    return Number.isInteger(num) && num >= 1 && num <= 400 ? num : null;
}

/**
 * The stories an issue lists in its contents, in page order, each with its
 * identity key. No slug yet: see resolveIssueStories.
 */
export function listIssueStories(manifest) {
    const m = manifest && typeof manifest === 'object' ? manifest : {};
    const pages = Array.isArray(m.pages) ? m.pages : [];
    const kindAt = new Map(pages.map((p) => [Number(p?.pageNumber), String(p?.kind || '')]));
    const lastPage = pages.reduce((max, p) => Math.max(max, Number(p?.pageNumber) || 0), 0) || Number(m.pageCount) || 48;
    const toc = Array.isArray(m.toc) ? m.toc : [];
    const seenPages = new Set();
    const entries = [];
    for (const entry of toc) {
        if (!entry || typeof entry !== 'object') continue;
        const pageNumber = finitePage(entry.pageNumber);
        if (!pageNumber || pageNumber > lastPage || seenPages.has(pageNumber)) continue;
        const headline = cleanText(entry.title || entry.headline);
        if (!headline) continue;
        const kind = String(entry.kind || kindAt.get(pageNumber) || '').trim();
        if (!kind || NON_STORY_PAGE_KINDS.includes(kind) || NON_STORY_PAGE_KINDS.includes(kindAt.get(pageNumber))) continue;
        const rawEnd = finitePage(entry.endPageNumber) || pageNumber;
        const endPageNumber = Math.min(Math.max(pageNumber, rawEnd), lastPage);
        seenPages.add(pageNumber);
        entries.push({
            kind,
            pageNumber,
            endPageNumber,
            headline,
            subheadline: cleanText(entry.subtitle || entry.subheadline),
            tocGroup: String(entry.tocGroup || entry.group || 'departments'),
            groupLabel: cleanText(entry.groupLabel),
        });
    }
    entries.sort((a, b) => a.pageNumber - b.pageNumber);
    const occurrences = new Map();
    return entries.map((story) => {
        const n = occurrences.get(story.kind) || 0;
        occurrences.set(story.kind, n + 1);
        return { ...story, key: `${story.kind}#${n}` };
    });
}

/** The valid { key, slug } pairs frozen into a manifest, first pair per key and per slug wins. */
export function frozenStorySlugs(manifest) {
    const raw = manifest?.meta?.storySlugs;
    if (!Array.isArray(raw)) return [];
    const keys = new Set();
    const slugs = new Set();
    const out = [];
    for (const pair of raw) {
        const key = typeof pair?.key === 'string' ? pair.key.trim() : '';
        const slug = typeof pair?.slug === 'string' ? pair.slug.trim() : '';
        if (!key || !STORY_SLUG_RE.test(slug) || slug.length > STORY_SLUG_MAX + 4) continue;
        if (keys.has(key) || slugs.has(slug)) continue;
        keys.add(key);
        slugs.add(slug);
        out.push({ key, slug });
    }
    return out;
}

function uniqueSlug(base, taken) {
    if (!taken.has(base)) return base;
    for (let n = 2; n < 1000; n += 1) {
        const candidate = `${base}-${n}`;
        if (!taken.has(candidate)) return candidate;
    }
    return `${base}-${taken.size + 1}`;
}

/**
 * Every story with its slug: a frozen slug when its key is frozen, otherwise
 * one read off its headline that no frozen slug and no earlier story uses.
 */
export function assignStorySlugs(stories, frozen = []) {
    const byKey = new Map(frozen.map((pair) => [pair.key, pair.slug]));
    const taken = new Set(frozen.map((pair) => pair.slug));
    return (Array.isArray(stories) ? stories : []).map((story) => {
        const frozenSlug = byKey.get(story.key);
        if (frozenSlug) return { ...story, slug: frozenSlug };
        const slug = uniqueSlug(slugifyStoryTitle(story.headline), taken);
        taken.add(slug);
        return { ...story, slug };
    });
}

/**
 * The slugs to freeze into an issue that is public, or is going public now.
 *
 * `previousManifest` is the manifest that was live before this write, when
 * the issue was already public; it is what an issue that went public before
 * slugs were frozen has been serving, so its slugs are frozen first. Only
 * ever adds pairs.
 */
export function freezeIssueStorySlugs(manifest, previousManifest = null) {
    let frozen = frozenStorySlugs(manifest);
    for (const pair of frozenStorySlugs(previousManifest)) {
        if (!frozen.some((p) => p.key === pair.key || p.slug === pair.slug)) frozen.push(pair);
    }
    if (previousManifest && frozenStorySlugs(previousManifest).length === 0) {
        for (const story of assignStorySlugs(listIssueStories(previousManifest), frozen)) {
            if (!frozen.some((p) => p.key === story.key || p.slug === story.slug)) frozen.push({ key: story.key, slug: story.slug });
        }
    }
    for (const story of assignStorySlugs(listIssueStories(manifest), frozen)) {
        if (!frozen.some((p) => p.key === story.key)) frozen.push({ key: story.key, slug: story.slug });
    }
    frozen = frozen.slice(0, 400);
    return frozen;
}

/** The manifest with its story slugs frozen into meta.storySlugs (a new object; the input is untouched). */
export function withFrozenStorySlugs(manifest, previousManifest = null) {
    if (!manifest || typeof manifest !== 'object') return manifest;
    return {
        ...manifest,
        meta: { ...(manifest.meta && typeof manifest.meta === 'object' ? manifest.meta : {}), storySlugs: freezeIssueStorySlugs(manifest, previousManifest) },
    };
}

/** The issue's stories with slugs, previous and next. */
export function resolveIssueStories(manifest) {
    const stories = assignStorySlugs(listIssueStories(manifest), frozenStorySlugs(manifest));
    return stories.map((story, idx) => ({
        ...story,
        prevSlug: idx > 0 ? stories[idx - 1].slug : null,
        nextSlug: idx < stories.length - 1 ? stories[idx + 1].slug : null,
    }));
}

/**
 * The story a slug names: { story, stories, index } when it is in the issue,
 * { retired: true } when it is a frozen slug whose story has left the issue,
 * null when the issue never had it.
 */
export function findIssueStory(manifest, rawSlug) {
    const slug = String(rawSlug || '').trim().toLowerCase();
    if (!STORY_SLUG_RE.test(slug)) return null;
    const stories = resolveIssueStories(manifest);
    const index = stories.findIndex((s) => s.slug === slug);
    if (index >= 0) return { story: stories[index], stories, index };
    if (frozenStorySlugs(manifest).some((pair) => pair.slug === slug)) return { retired: true };
    return null;
}

/** The pages a story covers, in order. */
export function storyPages(manifest, story) {
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    if (!story) return [];
    return pages
        .filter((p) => Number(p?.pageNumber) >= story.pageNumber && Number(p?.pageNumber) <= story.endPageNumber)
        .sort((a, b) => Number(a.pageNumber) - Number(b.pageNumber));
}

export function issuePath(issueSlug) {
    return `/hub/magazine/${String(issueSlug || '').trim().toLowerCase()}`;
}

export function storyPath(issueSlug, storySlug) {
    return `${issuePath(issueSlug)}/${storySlug}`;
}

export function storyUrl(issueSlug, storySlug) {
    return `${MAGAZINE_SITE_URL}${storyPath(issueSlug, storySlug)}`;
}

/** The address of the story's pages in the full issue's flip view. */
export function storyFlipbookPath(issueSlug, story) {
    const page = Number(story?.pageNumber) || 1;
    return page >= 2 ? `${issuePath(issueSlug)}?page=${page}` : issuePath(issueSlug);
}

function absoluteUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '';
    if (/^https:\/\//i.test(url)) return url;
    if (url.startsWith('/') && !url.startsWith('//')) return `${MAGAZINE_SITE_URL}${url}`;
    return '';
}

/** The story's lead picture: the first real page picture in its run, else the issue cover. */
export function storyImageUrl(manifest, story) {
    for (const page of storyPages(manifest, story)) {
        if (page?.imageRole === 'none') continue;
        const url = String(page?.imageUrl || '').trim();
        if (url && !isMagazineFallbackImageUrl(url)) return absoluteUrl(url);
    }
    const cover = String(manifest?.coverImageUrl || '').trim();
    if (cover && !isMagazineFallbackImageUrl(cover)) return absoluteUrl(cover);
    return `${MAGAZINE_SITE_URL}${MAGAZINE_STORY_PUBLISHER_LOGO}`;
}

/**
 * The story's share card: the magazine's own 1200x630 card (/api/og/magazine-card),
 * opened at the story's first page with its headline, so every story shares as itself
 * and matches the image size the site declares for Open Graph.
 */
export function storyShareCardUrl(manifest, story) {
    const params = new URLSearchParams();
    params.set('issue', String(manifest?.slug || manifest?.issuePeriod || ''));
    params.set('issueNum', String(manifest?.issueNumber || 1));
    params.set('vol', String(manifest?.volumeNumber || 1));
    params.set('pages', String(manifest?.pageCount || (Array.isArray(manifest?.pages) ? manifest.pages.length : 48) || 48));
    params.set('page', String(story?.pageNumber || 1));
    const first = storyPages(manifest, story)[0];
    const dept = cleanText(first?.department || story?.groupLabel);
    if (dept) params.set('dept', dept);
    params.set('headline', cleanText(story?.headline).slice(0, 110));
    const sub = cleanText(story?.subheadline || first?.subheadline);
    if (sub) params.set('sub', sub.slice(0, 160));
    return `${MAGAZINE_SITE_URL}/api/og/magazine-card?${params.toString()}`;
}

function clampDescription(text, maxLen = 158) {
    const clean = cleanText(text);
    if (clean.length <= maxLen) return clean;
    const slice = clean.slice(0, maxLen);
    const lastSpace = slice.lastIndexOf(' ');
    const trimmed = (lastSpace >= maxLen * 0.6 ? slice.slice(0, lastSpace) : slice).replace(/[\s,;:(\-]+$/, '');
    return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** The story's meta description: its contents line, filled out with its opening text. */
export function storyDescription(manifest, story) {
    const pages = storyPages(manifest, story);
    const first = pages[0] || {};
    const opening = [first.subheadline, ...(Array.isArray(first.paragraphs) ? first.paragraphs : [])]
        .map(cleanText)
        .filter(Boolean);
    const lead = cleanText(story?.subheadline);
    const parts = [];
    if (lead) parts.push(/[.!?]$/.test(lead) ? lead : `${lead}.`);
    for (const line of opening) {
        if (parts.join(' ').length >= 110) break;
        if (line && !parts.some((p) => p.toLowerCase().startsWith(line.toLowerCase().slice(0, 30)))) {
            parts.push(/[.!?]$/.test(line) ? line : `${line}.`);
        }
    }
    const issueLabel = cleanText(manifest?.periodLabel);
    const text = parts.join(' ') || `${cleanText(story?.headline)}, from ${MAGAZINE_MASTHEAD}${issueLabel ? ` ${issueLabel}` : ''}.`;
    return clampDescription(text);
}

/**
 * The <title> candidates, most informative first: the headline with the
 * masthead, then with the brand, then without a short section label
 * ("Cover Story: ...") so a long headline still fits a result whole.
 */
export function storyTitleCandidates(manifest, story) {
    const headline = cleanText(story?.headline);
    const colon = headline.indexOf(': ');
    const afterLabel = colon > 0 && colon <= 28 ? headline.slice(colon + 2).trim() : '';
    // A headline that already names the site carries the brand once, never twice.
    if (/smarter\.poker/i.test(headline)) return [`${headline} | Poker Magazine`, headline];
    const out = [`${headline} | ${MAGAZINE_MASTHEAD}`, `${headline} | Smarter.Poker`];
    if (afterLabel) out.push(`${afterLabel} | ${MAGAZINE_MASTHEAD}`, `${afterLabel} | Smarter.Poker`);
    out.push(headline);
    return out;
}

/**
 * Article structured data for one story: headline, datePublished, image,
 * publisher Smarter.Poker with the real wordmark as its logo, isPartOf the
 * issue, and the breadcrumb Home > Hub > Monthly Magazine > Issue > Story.
 */
export function buildStoryJsonLd({ manifest, story, publishedAt = null, description = '' }) {
    const issueSlug = manifest?.slug;
    const url = storyUrl(issueSlug, story.slug);
    const issueUrl = `${MAGAZINE_SITE_URL}${issuePath(issueSlug)}`;
    const issueName = `Issue #${manifest?.issueNumber || 1} (${cleanText(manifest?.periodLabel)})`;
    const headline = cleanText(story.headline).slice(0, 110);
    const datePublished = publishedAt ? String(publishedAt) : null;
    const pages = storyPages(manifest, story);
    const byline = pages.map((p) => cleanText(p?.byline)).find(Boolean) || '';
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Article',
                '@id': `${url}#article`,
                url,
                mainEntityOfPage: { '@type': 'WebPage', '@id': url },
                headline,
                ...(description ? { description } : {}),
                image: [storyImageUrl(manifest, story)],
                ...(datePublished ? { datePublished, dateModified: datePublished } : {}),
                ...(story.groupLabel ? { articleSection: story.groupLabel } : {}),
                pageStart: story.pageNumber,
                pageEnd: story.endPageNumber,
                author: byline
                    ? { '@type': 'Person', name: byline.replace(/^by\s+/i, '') }
                    : { '@type': 'Organization', name: 'Smarter.Poker', url: `${MAGAZINE_SITE_URL}/` },
                publisher: {
                    '@type': 'Organization',
                    name: 'Smarter.Poker',
                    url: `${MAGAZINE_SITE_URL}/`,
                    logo: {
                        '@type': 'ImageObject',
                        url: `${MAGAZINE_SITE_URL}${MAGAZINE_STORY_PUBLISHER_LOGO}`,
                        license: `${MAGAZINE_SITE_URL}/terms`,
                        acquireLicensePage: `${MAGAZINE_SITE_URL}/terms`,
                        creditText: 'Smarter.Poker',
                        copyrightNotice: 'Copyright Smarter Software Inc.',
                        creator: {
                            '@type': 'Organization',
                            '@id': `${MAGAZINE_SITE_URL}/#organization`,
                            name: 'Smarter.Poker',
                        },
                    },
                },
                isPartOf: {
                    '@type': 'PublicationIssue',
                    '@id': `${issueUrl}#issue`,
                    url: issueUrl,
                    issueNumber: String(manifest?.issueNumber || 1),
                    name: cleanText(manifest?.title) || `${MAGAZINE_MASTHEAD} ${issueName}`,
                    isPartOf: { '@type': 'Periodical', name: MAGAZINE_MASTHEAD, url: `${MAGAZINE_SITE_URL}/hub/magazine` },
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${MAGAZINE_SITE_URL}/` },
                    { '@type': 'ListItem', position: 2, name: 'Hub', item: `${MAGAZINE_SITE_URL}/hub` },
                    { '@type': 'ListItem', position: 3, name: 'Monthly Magazine', item: `${MAGAZINE_SITE_URL}/hub/magazine` },
                    { '@type': 'ListItem', position: 4, name: issueName, item: issueUrl },
                    { '@type': 'ListItem', position: 5, name: headline, item: url },
                ],
            },
        ],
    };
}

/**
 * Sitemap entries for the stories of published issue rows. A row carries
 * `toc` and `story_slugs` (selected as manifest_json->toc and
 * manifest_json->meta->storySlugs) or a whole `manifest_json`. Drafts never.
 */
export function buildMagazineStorySitemapEntries(rows) {
    const out = [];
    const seen = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || String(row.status || '').toLowerCase() !== 'published') continue;
        const issueSlug = String(row.slug || row.issue_period || '').trim().toLowerCase();
        if (!ISSUE_SLUG_RE.test(issueSlug)) continue;
        const manifest = row.manifest_json && typeof row.manifest_json === 'object'
            ? row.manifest_json
            : { toc: Array.isArray(row.toc) ? row.toc : [], pageCount: Number(row.page_count) || 48, meta: { storySlugs: row.story_slugs } };
        const day = String(row.published_at || row.updated_at || '').slice(0, 10);
        for (const story of resolveIssueStories(manifest)) {
            const path = storyPath(issueSlug, story.slug);
            if (seen.has(path)) continue;
            seen.add(path);
            const entry = { path, priority: '0.7', changefreq: 'monthly' };
            if (/^\d{4}-\d{2}-\d{2}$/.test(day)) entry.lastmod = day;
            out.push(entry);
        }
    }
    return out;
}
