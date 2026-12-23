/**
 * ONE STORY OF A PUBLISHED ISSUE: /hub/magazine/<issue>/<story-slug> (Dan, 2026-12-23).
 *
 * Every story an issue lists in its contents has its own address, so a search
 * engine indexes each article, not one page per 48-page issue. The story has
 * its own title, description, canonical, Open Graph tags, Article structured
 * data with Smarter.Poker as publisher (the real wordmark as logo) and the
 * issue as isPartOf, a breadcrumb, and a sitemap entry (sitemapBuilders.mjs).
 *
 * Which stories exist, and their slugs, come from one place,
 * src/lib/magazine/magazineStoryPages.mjs; a slug never changes once the issue
 * is public (it is frozen into the issue at publication).
 *
 * Published issues only, for everyone: the server render cannot prove who is
 * asking, so a draft (review / accumulating) is never served here, preview or
 * not. A frozen slug whose story has left the issue sends the reader to the
 * full issue; an issue named by its period, or a slug in other letters, sends
 * the reader to the one canonical address.
 *
 * Route budget (Vercel refuses more than 2048 routes, 2026-12-22): this file
 * adds 2 (the page and its /_next/data twin). Everything else under
 * /hub/magazine/<issue>/ stays one dynamic page; see
 * __tests__/magazine-story-pages.law.test.mjs STORY 6.
 */
import Head from 'next/head';
import Link from 'next/link';
import NewsletterCaptureBar from '../../../../src/components/news/NewsletterCaptureBar.js';
import MagazineStoryArticle from '../../../../src/components/magazine/MagazineStoryArticle.js';
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_SITE_URL,
    isValidIssuePeriod,
    normalizeIssueManifest,
    stripMagazineDashes,
} from '../../../../src/lib/magazine/magazineSchema.mjs';
import {
    MAGAZINE_STORY_PUBLISHER_LOGO,
    MAGAZINE_STORY_SUBSCRIBE_SOURCE,
    STORY_SLUG_MAX,
    buildStoryJsonLd,
    findIssueStory,
    issuePath,
    storyDescription,
    storyFlipbookPath,
    storyPages,
    storyPath,
    storyShareCardUrl,
    storyTitleCandidates,
    storyUrl,
} from '../../../../src/lib/magazine/magazineStoryPages.mjs';
import { firstThatFits } from '../../../../src/lib/seo/titleFit.js';

const ISSUE_PARAM_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const STORY_PARAM_RE = new RegExp(`^[a-z0-9-]{1,${STORY_SLUG_MAX + 8}}$`, 'i');
const STORY_ISSUE_COLUMNS =
    'id, issue_number, volume_number, issue_period, slug, title, cover_headline, cover_subheadline, editor_note, cover_image_url, status, page_count, published_at, manifest_json';
const MAGAZINE_STORY_SUBSCRIBE_ID = 'magazine-story-subscribe';

/** The fields of a page a story page draws; nothing else of the 160 KB manifest leaves the server. */
function storyPageProps(page) {
    return {
        pageNumber: page.pageNumber,
        kind: page.kind,
        department: page.department || '',
        headline: page.headline || '',
        subheadline: page.subheadline || '',
        byline: page.byline || '',
        imageUrl: page.imageUrl || '',
        imageRole: page.imageRole || 'photo',
        imageCaption: page.imageCaption || '',
        imageCredit: page.imageCredit || '',
        paragraphs: Array.isArray(page.paragraphs) ? page.paragraphs : [],
        pullQuote: page.pullQuote || '',
        stats: Array.isArray(page.stats) ? page.stats : [],
        standings: Array.isArray(page.standings) ? page.standings : [],
        standingsLabels: page.standingsLabels || null,
        items: Array.isArray(page.items) ? page.items : [],
        spot: page.spot || null,
        meta: {
            spreadHalf: page.meta?.spreadHalf || null,
            hand: page.meta?.hand ? { verdict: page.meta.hand.verdict || '' } : null,
        },
    };
}

/** The published issue an address names, by slug first, then by period. Drafts are never read. */
async function readPublishedIssue(sb, issueParam) {
    const lower = issueParam.toLowerCase();
    let { data: rows } = await sb
        .from('magazine_issues')
        .select(STORY_ISSUE_COLUMNS)
        .eq('status', 'published')
        .eq('slug', lower)
        .limit(1);
    if ((!rows || rows.length === 0) && isValidIssuePeriod(lower)) {
        const byPeriod = await sb
            .from('magazine_issues')
            .select(STORY_ISSUE_COLUMNS)
            .eq('status', 'published')
            .eq('issue_period', lower)
            .order('issue_number', { ascending: false })
            .limit(1);
        rows = byPeriod.data || [];
    }
    // Defence in depth: a draft row never reaches the render.
    return (Array.isArray(rows) ? rows : []).find((r) => r && r.status === 'published') || null;
}

export async function getServerSideProps({ params, res }) {
    const issueParam = String(params?.issue || '').trim();
    const storyParam = String(params?.story || '').trim();
    if (!ISSUE_PARAM_RE.test(issueParam) || !STORY_PARAM_RE.test(storyParam)) return { notFound: true };

    try {
        const { createClient } = await import('../../../../src/lib/supabaseServerClient.js');
        let sb = createClient();
        let row = null;
        try {
            row = await readPublishedIssue(sb, issueParam);
        } catch (readErr) {
            if (process.env.VERCEL_ENV !== 'preview') throw readErr;
        }
        // PREVIEW BRANCH ONLY (never merged): preview builds have no service role, so the design
        // preview reads published issues with the public key, which row security limits to
        // status = 'published' (policy magazine_issues_public_published_read).
        if (!row && process.env.VERCEL_ENV === 'preview' && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
            sb = createClient(undefined, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
            row = await readPublishedIssue(sb, issueParam);
        }
        if (!row) return { notFound: true };

        // A player story prints only while its permission still stands.
        const { keepStillGrantedPlayerStories } = await import('../../../../src/lib/magazine/playerStoryServer.mjs');
        const manifest = await keepStillGrantedPlayerStories(sb, normalizeIssueManifest(row.manifest_json || {}, row));
        const issueSlug = String(manifest.slug || row.slug || '').toLowerCase();

        const found = findIssueStory(manifest, storyParam);
        if (!found) return { notFound: true };
        if (found.retired) return { redirect: { destination: issuePath(issueSlug), permanent: true } };
        if (issueParam !== issueSlug || storyParam !== found.story.slug) {
            return { redirect: { destination: storyPath(issueSlug, found.story.slug), permanent: true } };
        }

        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
        const { story, stories, index } = found;
        const prev = index > 0 ? stories[index - 1] : null;
        const next = index < stories.length - 1 ? stories[index + 1] : null;
        const pick = (s) => (s ? { slug: s.slug, headline: s.headline, pageNumber: s.pageNumber } : null);
        return {
            props: JSON.parse(
                JSON.stringify({
                    issue: {
                        slug: issueSlug,
                        issueNumber: manifest.issueNumber,
                        volumeNumber: manifest.volumeNumber,
                        periodLabel: manifest.periodLabel,
                        title: manifest.title,
                        coverImageUrl: manifest.coverImageUrl,
                        publishedAt: row.published_at ? String(row.published_at) : null,
                    },
                    story: {
                        slug: story.slug,
                        key: story.key,
                        kind: story.kind,
                        headline: story.headline,
                        subheadline: story.subheadline,
                        groupLabel: story.groupLabel,
                        pageNumber: story.pageNumber,
                        endPageNumber: story.endPageNumber,
                    },
                    pages: storyPages(manifest, story).map(storyPageProps),
                    description: storyDescription(manifest, story),
                    shareCardUrl: storyShareCardUrl(manifest, story),
                    jsonLd: buildStoryJsonLd({
                        manifest,
                        story,
                        publishedAt: row.published_at ? String(row.published_at) : null,
                        description: storyDescription(manifest, story),
                    }),
                    prev: pick(prev),
                    next: pick(next),
                    moreStories: stories.filter((s) => s.slug !== story.slug).map(pick),
                    titleCandidates: storyTitleCandidates(manifest, story),
                })
            ),
        };
    } catch (err) {
        console.warn('[magazine/[issue]/[story]] SSR error:', err?.message || err);
        return { notFound: true };
    }
}

function scrollToStorySubscribe() {
    if (typeof document === 'undefined') return;
    const bay = document.getElementById(MAGAZINE_STORY_SUBSCRIBE_ID);
    if (!bay) return;
    if (typeof bay.scrollIntoView === 'function') bay.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const input = bay.querySelector('input[type="email"]');
    if (input && typeof input.focus === 'function') input.focus({ preventScroll: true });
}

function StoryNavCard({ label, story, issueSlug, align = 'left' }) {
    if (!story) return <div />;
    return (
        <Link
            href={storyPath(issueSlug, story.slug)}
            rel={align === 'left' ? 'prev' : 'next'}
            className="sd-panel"
            style={{ display: 'block', background: 'linear-gradient(160deg, #10233a 0%, #081828 58%, #040d18 100%)', padding: '14px 16px', textDecoration: 'none', textAlign: align, minHeight: '44px' }}
        >
            <span style={{ display: 'block', fontSize: '11.5px', fontWeight: 800, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#86daff' }}>{label}</span>
            <span style={{ display: 'block', marginTop: '4px', fontSize: '15px', fontWeight: 900, lineHeight: 1.3, color: '#ffffff' }}>
                {stripMagazineDashes(story.headline)}
            </span>
        </Link>
    );
}

export default function MagazineStoryPage({ issue, story, pages, description, shareCardUrl, jsonLd, prev, next, moreStories, titleCandidates }) {
    if (!issue || !story) return null;
    const canonicalUrl = storyUrl(issue.slug, story.slug);
    const fitted = firstThatFits(titleCandidates || [story.headline]);
    const pageTitle = fitted.includes('Smarter.Poker') ? fitted : `${fitted} | Smarter.Poker`;
    const issueLabel = `Issue #${issue.issueNumber} (${issue.periodLabel})`;
    const flipHref = storyFlipbookPath(issue.slug, story);
    const readerHref = `${issuePath(issue.slug)}?view=reader`;
    const pagesLabel =
        story.endPageNumber > story.pageNumber ? `Pages ${story.pageNumber} To ${story.endPageNumber}` : `Page ${story.pageNumber}`;

    return (
        <>
            <Head>
                <title>{pageTitle}</title>
                <meta name="description" content={description} />
                <meta name="robots" content="index,follow,max-image-preview:large" />
                <link key="canonical" rel="canonical" href={canonicalUrl} />
                <meta key="og-type" property="og:type" content="article" />
                <meta key="og-site-name" property="og:site_name" content="Smarter.Poker" />
                <meta key="og-url" property="og:url" content={canonicalUrl} />
                <meta key="og-title" property="og:title" content={pageTitle} />
                <meta key="og-description" property="og:description" content={description} />
                <meta key="og-image" property="og:image" content={shareCardUrl} />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="og-image-type" property="og:image:type" content="image/png" />
                <meta key="og-image-alt" property="og:image:alt" content={stripMagazineDashes(story.headline)} />
                {issue.publishedAt && <meta key="article-published" property="article:published_time" content={issue.publishedAt} />}
                {story.groupLabel && <meta key="article-section" property="article:section" content={story.groupLabel} />}
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-title" name="twitter:title" content={pageTitle} />
                <meta key="twitter-description" name="twitter:description" content={description} />
                <meta key="twitter-image" name="twitter:image" content={shareCardUrl} />
                <link key="magazine-rss" rel="alternate" type="application/rss+xml" title="Smarter.Poker Magazine RSS" href={`${MAGAZINE_SITE_URL}/hub/magazine/rss.xml`} />
                <script
                    key="magazine-story-jsonld"
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
                />
            </Head>

            <div
                className="sp-mag-reader sp-mag-story smarterdesign"
                style={{ minHeight: '100vh', background: 'radial-gradient(1200px 520px at 50% -180px, #153b64 0%, transparent 62%), #040d18', color: '#ffffff', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" }}
            >
                <header
                    style={{
                        background: 'linear-gradient(180deg, rgba(16, 33, 49, 0.98), rgba(11, 21, 32, 0.98))',
                        borderBottom: '1px solid #1b2c3d',
                        boxShadow: '0 1px 0 rgba(134, 218, 255, 0.18) inset, 0 8px 24px rgba(0, 0, 0, 0.45)',
                        padding: '12px 18px',
                        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px',
                    }}
                >
                    <Link href="/hub/magazine" aria-label={`${MAGAZINE_MASTHEAD}: All Issues`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                        <img src={MAGAZINE_STORY_PUBLISHER_LOGO} alt="Smarter.Poker" width={1179} height={177} style={{ height: '28px', width: 'auto', display: 'block' }} />
                    </Link>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <Link href={flipHref} className="sd-button sd-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 14px', fontWeight: 900, textDecoration: 'none' }}>
                            Read The Full Issue
                        </Link>
                        <button type="button" className="sd-button" onClick={scrollToStorySubscribe} style={{ minHeight: '44px', padding: '0 14px', fontWeight: 900 }}>
                            Subscribe Free
                        </button>
                    </div>
                </header>

                <main id="sp-mag-story" style={{ maxWidth: '860px', margin: '0 auto', padding: '18px 20px 10px' }}>
                    <nav aria-label="Breadcrumb" style={{ fontSize: '12.5px', color: '#9fb3c8', marginBottom: '14px' }}>
                        <ol style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '6px', margin: 0, padding: 0 }}>
                            <li><Link href="/hub" style={{ color: '#86daff', textDecoration: 'none' }}>Hub</Link> /</li>
                            <li><Link href="/hub/magazine" style={{ color: '#86daff', textDecoration: 'none' }}>Monthly Magazine</Link> /</li>
                            <li><Link href={issuePath(issue.slug)} style={{ color: '#86daff', textDecoration: 'none' }}>{issueLabel}</Link> /</li>
                            <li aria-current="page" style={{ color: '#ffffff' }}>{stripMagazineDashes(story.headline)}</li>
                        </ol>
                    </nav>

                    <div style={{ marginBottom: '18px' }}>
                        <div style={{ color: '#86daff', fontSize: '11.5px', fontWeight: 800, letterSpacing: '1.6px', textTransform: 'uppercase' }}>
                            {`${story.groupLabel || MAGAZINE_MASTHEAD} \u2022 ${issueLabel} \u2022 ${pagesLabel}`}
                        </div>
                        <h1 style={{ margin: '8px 0 8px 0', fontSize: 'clamp(26px, 4.6vw, 40px)', fontWeight: 900, lineHeight: 1.12, fontFamily: "Georgia, 'Times New Roman', serif", color: '#ffffff' }}>
                            {stripMagazineDashes(story.headline)}
                        </h1>
                        {story.subheadline && (
                            <p style={{ margin: 0, fontSize: '18px', lineHeight: 1.5, color: '#9fb3c8' }}>{stripMagazineDashes(story.subheadline)}</p>
                        )}
                    </div>

                    <MagazineStoryArticle story={story} pages={pages} issueSlug={issue.slug} />

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '4px 0 18px' }}>
                        <Link href={flipHref} className="sd-button sd-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px', fontWeight: 900, textDecoration: 'none' }}>
                            Open In Flip View
                        </Link>
                        <Link href={readerHref} className="sd-button" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px', fontWeight: 900, textDecoration: 'none' }}>
                            Read The Reader Edition
                        </Link>
                    </div>

                    <nav aria-label="More Stories" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', marginBottom: '22px' }}>
                        <StoryNavCard label="Previous Story" story={prev} issueSlug={issue.slug} align="left" />
                        <StoryNavCard label="Next Story" story={next} issueSlug={issue.slug} align="right" />
                    </nav>
                </main>

                <div
                    id={MAGAZINE_STORY_SUBSCRIBE_ID}
                    data-magazine-subscribe={MAGAZINE_STORY_SUBSCRIBE_SOURCE}
                    style={{ maxWidth: '860px', margin: '0 auto', padding: '0 20px', scrollMarginTop: '120px' }}
                >
                    <NewsletterCaptureBar variant="inline" finish="smarterdesign" alwaysVisible pathname={storyPath(issue.slug, story.slug)} source="capture:magazine_story" />
                </div>

                {Array.isArray(moreStories) && moreStories.length > 0 && (
                    <section aria-labelledby="sp-mag-story-more" style={{ maxWidth: '860px', margin: '26px auto 0', padding: '0 20px 40px' }}>
                        <h2 id="sp-mag-story-more" style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 900, letterSpacing: '1.8px', textTransform: 'uppercase', color: '#86daff', borderBottom: '1px solid #2a4560', paddingBottom: '8px' }}>
                            {`More From ${issueLabel}`}
                        </h2>
                        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
                            {moreStories.map((s) => (
                                <li key={s.slug}>
                                    <Link href={storyPath(issue.slug, s.slug)} className="sd-button" style={{ display: 'flex', justifyContent: 'flex-start', gap: '10px', alignItems: 'baseline', padding: '10px 12px', minHeight: '44px', boxSizing: 'border-box', color: '#ffffff', textDecoration: 'none', fontSize: '14px', fontWeight: 800, textAlign: 'left' }}>
                                        <span style={{ color: '#86daff', fontSize: '12px', minWidth: '24px' }}>{s.pageNumber}</span>
                                        <span>{stripMagazineDashes(s.headline)}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </>
    );
}
