import '../../../src/components/magazine/magazine-print.css';
import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import NewsletterCaptureBar from '../../../src/components/news/NewsletterCaptureBar.js';
import MagazineLiveEditionStrip from '../../../src/components/magazine/MagazineLiveEditionStrip.js';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import BankrollImageHeader from '../../../src/components/bankroll/BankrollImageHeader';
import styles from '../../../src/components/magazine/MagazineNewsstand.module.css';
import {
    FALLBACK_MAGAZINE_IMAGE,
    MagazinePageSheet,
    handleMagazineImageError,
} from '../../../src/components/magazine/MagazineSpreadRenderer.js';
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_SITE_URL,
    MAGAZINE_TAGLINE,
    MAGAZINE_TOC_GROUPS,
    currentIssuePeriod,
    formatPeriodLabel,
    magazineScreenImageUrl,
    normalizeIssueManifest,
    stripMagazineDashes,
} from '../../../src/lib/magazine/magazineSchema.mjs';

function summarizeIssueRow(row) {
    const manifest = normalizeIssueManifest(row?.manifest_json || {}, row || {});
    const departments = Array.from(
        new Set(
            [
                ...(manifest.pages || []).map((p) => p.tocGroup).filter(Boolean),
                ...(manifest.toc || []).map((t) => t?.tocGroup || t?.group).filter(Boolean),
            ].map(String)
        )
    );
    const headlines = [
        manifest.title,
        manifest.coverHeadline,
        manifest.coverSubheadline,
        ...(manifest.coverLines || []),
        ...(manifest.toc || []).map((t) => t?.headline || t?.title || ''),
        ...(manifest.pages || []).slice(0, 24).map((p) => `${p.headline || ''} ${p.department || ''}`),
    ]
        .map(stripMagazineDashes)
        .filter(Boolean);

    const frontPage =
        (manifest.pages || []).find((p) => p.kind === 'front_cover') || {
            pageNumber: 1,
            kind: 'front_cover',
            department: 'Cover Story',
            runningHeader: MAGAZINE_MASTHEAD,
            headline: manifest.coverHeadline,
            subheadline: manifest.coverSubheadline,
            imageUrl: manifest.coverImageUrl || FALLBACK_MAGAZINE_IMAGE,
            masterImageUrl: manifest.coverImageUrl || FALLBACK_MAGAZINE_IMAGE,
            ctaLabel: 'Open Digital Edition',
            ctaUrl: `/hub/magazine/${manifest.slug}`,
            qrUrl: `${MAGAZINE_SITE_URL}/hub/magazine/${manifest.slug}`,
            items: [],
            paragraphs: [],
            stats: [],
            standings: [],
            meta: { coverLines: manifest.coverLines || [] },
        };

    return {
        id: String(row?.id || manifest.slug),
        issueNumber: Number(manifest.issueNumber || 1),
        volumeNumber: Number(manifest.volumeNumber || 1),
        issuePeriod: String(manifest.issuePeriod),
        periodLabel: String(manifest.periodLabel),
        slug: String(manifest.slug),
        title: String(manifest.title),
        coverHeadline: String(manifest.coverHeadline),
        coverSubheadline: String(manifest.coverSubheadline),
        coverImageUrl: String(manifest.coverImageUrl || FALLBACK_MAGAZINE_IMAGE),
        coverLines: (manifest.coverLines || []).slice(0, 4).map(String),
        pageCount: Number(manifest.pageCount || 48),
        status: String(row?.status || 'published'),
        publishedAt: row?.published_at ? String(row.published_at) : null,
        departments: departments.length > 0 ? departments : ['features', 'departments', 'strategy'],
        searchText: headlines.join(' | ').toLowerCase().slice(0, 1400),
        frontPage: JSON.parse(JSON.stringify(frontPage)),
    };
}

export async function getServerSideProps({ res }) {
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');

    let issues = [];
    let liveBoard = null;
    const previewIssue = null;

    let sb = null;
    try {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        sb = createClient();

        const { data: publishedRows } = await sb
            .from('magazine_issues')
            .select(
                'id, issue_number, volume_number, issue_period, slug, title, cover_headline, cover_subheadline, cover_image_url, status, page_count, published_at, manifest_json'
            )
            .eq('status', 'published')
            .order('issue_number', { ascending: false })
            .limit(48);

        // Only published issues are public. Drafts in review are opened by an admin
        // from the newsletter desk through the token-gated ?preview=1 reader.
        if (Array.isArray(publishedRows) && publishedRows.length > 0) {
            issues = publishedRows.map(summarizeIssueRow);
        }
    } catch (err) {
        console.warn('[magazine/index] SSR fallback:', err?.message || err);
    }

    // The Live Edition strip: this week and next week, from the vault. Loaded on
    // its own so a failed issue read never hides it (and the reverse).
    if (sb) {
        try {
            const { loadWeekBoard } = await import('../../../src/lib/magazine/magazineWeekBoard.mjs');
            liveBoard = JSON.parse(JSON.stringify(await loadWeekBoard(sb, { now: new Date() })));
        } catch (boardErr) {
            console.warn('[magazine/index] live board skipped:', boardErr?.message || boardErr);
        }
    }

    // PREVIEW BRANCH ONLY (never merged): preview builds have no service role,
    // so the design preview shows production's newsstand data from 2026-12-23.
    if (!issues.length && process.env.VERCEL_ENV === 'preview') {
        const fixture = (await import('../../../src/components/magazine/previewNewsstandFixture.json', { with: { type: 'json' } })).default;
        return { props: fixture };
    }

    const fallbackPeriod = currentIssuePeriod();

    return {
        props: {
            issues,
            previewIssue,
            liveBoard,
            fallbackPeriod,
            fallbackPeriodLabel: formatPeriodLabel(fallbackPeriod),
        },
    };
}

const DEPARTMENT_FILTERS = [
    { key: 'all', label: 'All Departments' },
    ...MAGAZINE_TOC_GROUPS,
];

/** The newsstand's image header reuses the approved news scene; the title carries the wordmark. */
/** The real Smarter.Poker wordmark, the same art the printed issues carry (MAG LAW 29). */
const MAGAZINE_WORDMARK = '/images/magazine/smarter-poker-wordmark.webp';

const NEWSSTAND_HEADER_ART = {
    scene: '/images/smarterdesign/headers/news-scene.webp',
};

const NEWSSTAND_FAQS = [
    {
        question: 'How Do I Read An Issue?',
        answer: 'Open The Issue To Turn The Pages Like A Print Magazine, Or Choose Reader View For One Easy Column On A Phone. Your Place Is Saved, So Continue Reading Picks Up Where You Stopped.',
    },
    {
        question: 'Can I Download Or Print It?',
        answer: 'Yes. Download 48-Page PDF Saves The Whole Issue, And Print Edition Shows The Press Proof With Crop Marks For A Print Shop.',
    },
    {
        question: 'What Is The Live Edition?',
        answer: 'It Is This Month\u2019s Issue As It Comes Together, Refreshed Every Day With The Latest Poker News, New Smarter.Poker Features And Live Series. It Prints On The 1st.',
    },
    {
        question: 'Can My Poker Room Get Printed Copies?',
        answer: 'Yes. Choose Stock In Your Poker Room To Request Free Print Copies, Or Print The Table-Tent QR Kit For Your Tables.',
    },
];

export default function SmarterPokerMagazineNewsstandPage({
    issues = [],
    previewIssue = null,
    liveBoard = null,
    fallbackPeriod = '2026-11',
    fallbackPeriodLabel = 'November 2026',
}) {
    const [searchQuery, setSearchQuery] = useState('');
    const [activeDepartment, setActiveDepartment] = useState('all');
    const [savedProgressMap, setSavedProgressMap] = useState({});

    const isPreviewOnly = issues.length === 0 && Boolean(previewIssue);
    const currentHero = issues[0] || previewIssue || null;
    const allDisplayIssues = issues.length > 0 ? issues : previewIssue ? [previewIssue] : [];
    const leadIssue = currentHero;

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const nextMap = {};
            const candidateIssues = leadIssue ? [leadIssue, ...allDisplayIssues] : allDisplayIssues;
            for (const iss of candidateIssues) {
                if (!iss?.slug) continue;
                const raw = window.localStorage.getItem(`sp_mag_progress_v1:${iss.slug}`);
                const maxPage = Number(iss.pageCount || 48);
                let parsedPage = parseInt(String(raw || ''), 10);
                if (!Number.isFinite(parsedPage) && raw && raw.startsWith('{')) {
                    try {
                        const obj = JSON.parse(raw);
                        parsedPage = parseInt(String(obj?.page || ''), 10);
                    } catch {
                        parsedPage = NaN;
                    }
                }
                if (Number.isFinite(parsedPage) && parsedPage > 1 && parsedPage <= maxPage) {
                    nextMap[iss.slug] = parsedPage;
                }
            }
            setSavedProgressMap(nextMap);
        } catch {
            // Ignore private-browsing storage restrictions
        }
    }, [leadIssue, allDisplayIssues]);

    const leadSavedPage = leadIssue?.slug ? Number(savedProgressMap[leadIssue.slug] || 0) : 0;

    const filteredIssues = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return allDisplayIssues.filter((item) => {
            if (activeDepartment !== 'all' && !(item.departments || []).includes(activeDepartment)) {
                return false;
            }
            if (!q) return true;
            const hay = `issue ${item.issueNumber} #${item.issueNumber} ${item.issuePeriod} ${item.periodLabel} ${item.title} ${item.searchText}`.toLowerCase();
            return q
                .split(/\s+/)
                .filter(Boolean)
                .every((tok) => hay.includes(tok));
        });
    }, [allDisplayIssues, searchQuery, activeDepartment]);

    const canonicalUrl = `${MAGAZINE_SITE_URL}/hub/magazine`;
    const pageTitle = 'Monthly Poker Magazine & Strategy | Smarter.Poker';
    const pageDesc =
        'Read Every 48-Page Monthly Issue Of Smarter.Poker Magazine: Major Circuit Coverage, Global POY Standings, GTO Solver Columns, Kings Club 25450 Champions, And Cardroom Print Editions.';
    const ogImageUrl =
        currentHero?.coverImageUrl?.startsWith('http')
            ? currentHero.coverImageUrl
            : `${MAGAZINE_SITE_URL}${currentHero?.coverImageUrl || FALLBACK_MAGAZINE_IMAGE}`;

    const robotsDirective = isPreviewOnly ? ['noindex', 'follow'].join(',') : 'index,follow';

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Periodical',
                '@id': `${canonicalUrl}#periodical`,
                name: MAGAZINE_MASTHEAD,
                url: canonicalUrl,
                description: pageDesc,
                inLanguage: 'en-US',
                image: ogImageUrl,
                publisher: {
                    '@type': 'Organization',
                    name: 'Smarter.Poker',
                    url: MAGAZINE_SITE_URL,
                },
                hasPart: issues.slice(0, 24).map((iss) => ({
                    '@type': 'PublicationIssue',
                    issueNumber: String(iss.issueNumber),
                    name: iss.title,
                    url: `${MAGAZINE_SITE_URL}/hub/magazine/${iss.slug}`,
                    ...(iss.publishedAt ? { datePublished: iss.publishedAt } : {}),
                })),
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${MAGAZINE_SITE_URL}/` },
                    { '@type': 'ListItem', position: 2, name: 'Hub', item: `${MAGAZINE_SITE_URL}/hub` },
                    { '@type': 'ListItem', position: 3, name: 'Monthly Magazine', item: canonicalUrl },
                ],
            },
        ],
    };

    const previewSuffix = isPreviewOnly ? '?preview=1' : '';
    const readerSuffix = isPreviewOnly ? '?view=reader&preview=1' : '?view=reader';

    const showcaseFrontPage = {
        pageNumber: 1,
        kind: 'front_cover',
        department: 'Cover Story',
        runningHeader: MAGAZINE_MASTHEAD,
        headline: 'Inaugural Monthly Issue Compiling Live From The Vault',
        subheadline: 'Major Tour Storylines, Global POY Top 25, GTO Solver Columns & Kings Club 25450 Champions',
        imageUrl: FALLBACK_MAGAZINE_IMAGE,
        masterImageUrl: FALLBACK_MAGAZINE_IMAGE,
        ctaLabel: 'Read Weekly Wire Dispatch',
        ctaUrl: '/hub/wire',
        qrUrl: `${MAGAZINE_SITE_URL}/hub/magazine`,
        items: [],
        paragraphs: [],
        stats: [],
        standings: [],
        meta: {
            coverLines: [
                '48-Page Commercial Print & Interactive Digital Format',
                'NLH, ICM, PLO5 & AI Leak-Busting Strategy Columns',
                'Free Monthly Print Bundles For Partner Cardrooms',
            ],
        },
    };

    return (
        <>
            <Head>
                <title>{pageTitle}</title>
                <meta name="description" content={pageDesc} />
                <meta name="robots" content={robotsDirective} />
                <link key="canonical" rel="canonical" href={canonicalUrl} />
                <meta key="og-url" property="og:url" content={canonicalUrl} />
                <meta key="og-title" property="og:title" content={pageTitle} />
                <meta key="og-description" property="og:description" content={pageDesc} />
                <meta key="og-image" property="og:image" content={ogImageUrl} />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-title" name="twitter:title" content={pageTitle} />
                <meta key="twitter-description" name="twitter:description" content={pageDesc} />
                <meta key="twitter-image" name="twitter:image" content={ogImageUrl} />
                <link
                    key="magazine-rss"
                    rel="alternate"
                    type="application/rss+xml"
                    title="Smarter.Poker Magazine RSS"
                    href={`${MAGAZINE_SITE_URL}/hub/magazine/rss.xml`}
                />
                <script
                    key="magazine-jsonld"
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
                />
            </Head>

            <main className={`smarterdesign ${styles.page}`} data-magazine-newsstand="">
                <div className={styles.wrap}>
                    <BankrollImageHeader
                        art="news"
                        artwork={NEWSSTAND_HEADER_ART}
                        section="magazine-newsstand"
                        title="Smarter.Poker Magazine"
                        titleWordmark={{ src: MAGAZINE_WORDMARK, suffix: 'Magazine' }}
                        titleId="magazine-newsstand-title"
                        parent="Official Print & Digital Newsstand"
                        back={{ href: '/hub', label: 'Back To The Hub' }}
                        faqs={NEWSSTAND_FAQS}
                        helpContent={
                            <p>
                                {MAGAZINE_TAGLINE}. Turn The Pages Like A Print Magazine, Switch To Reader View For Easy Reading On A Phone, Or
                                Download The Whole Issue As A PDF.
                            </p>
                        }
                    >
                        <p className={styles.headerLine}>
                            {MAGAZINE_TAGLINE}. Turn The Pages Like A Print Magazine, Switch To Reader View For Easy Reading On A Phone, Or Download The Whole Issue As A PDF.
                        </p>
                    </BankrollImageHeader>

                    <nav className={styles.quickRow} aria-label="Magazine Shortcuts">
                        <Link href="/hub/wire" className="sd-button">
                            Read Weekly Wire &rarr;
                        </Link>
                        <Link href="/hub/magazine/poker-rooms" className="sd-button">
                            Stock In Your Poker Room
                        </Link>
                        <a href="/hub/magazine/rss.xml" type="application/rss+xml" className="sd-button">
                            <span aria-hidden="true" className={styles.rssDot}>&#9679;</span>
                            Magazine RSS
                        </a>
                    </nav>

                    <section aria-label="Current Magazine Issue Showcase" className={`sd-panel ${styles.panel} ${styles.showcase}`}>
                        <div className={styles.coverStage}>
                            <div className={styles.cover}>
                                <MagazinePageSheet
                                    page={currentHero ? currentHero.frontPage : showcaseFrontPage}
                                    issueMeta={{
                                        issueNumber: currentHero?.issueNumber || 1,
                                        volumeNumber: currentHero?.volumeNumber || 1,
                                        issuePeriod: currentHero?.issuePeriod || fallbackPeriod,
                                        periodLabel: currentHero?.periodLabel || fallbackPeriodLabel,
                                        slug: currentHero?.slug || fallbackPeriod,
                                        coverHeadline: currentHero?.coverHeadline,
                                        coverSubheadline: currentHero?.coverSubheadline,
                                        coverLines: currentHero?.coverLines,
                                        coverImageUrl: currentHero?.coverImageUrl || FALLBACK_MAGAZINE_IMAGE,
                                    }}
                                    mode="screen"
                                />
                            </div>
                        </div>

                        <div className={styles.showcaseBody}>
                            <div className={styles.badges}>
                                <span className={`sd-metric ${styles.badgeStrong}`}>
                                    {currentHero
                                        ? isPreviewOnly
                                            ? `Preview Staging \u2022 Issue #${currentHero.issueNumber}`
                                            : `Current Issue #${currentHero.issueNumber} \u2022 ${currentHero.periodLabel}`
                                        : `Inaugural Issue Compiling \u2022 ${fallbackPeriodLabel}`}
                                </span>
                                <span className="sd-metric">{`${currentHero?.pageCount || 48} Pages \u2022 Monthly Issue`}</span>
                            </div>

                            <h2 className={styles.showcaseTitle}>
                                {currentHero
                                    ? currentHero.coverHeadline
                                    : 'Inaugural Monthly Issue Compiling From The Smarter.Poker Vault'}
                            </h2>

                            <p className={styles.deck}>
                                {currentHero
                                    ? currentHero.coverSubheadline
                                    : 'Our Continuous Vault Harvester Is Banking High-Resolution Championship Photography, Global POY Standings, Kings Club 25450 Results, And GTO Solver Columns For This Month.'}
                            </p>

                            {currentHero?.coverLines?.length > 0 && (
                                <ul className={styles.coverLines}>
                                    {currentHero.coverLines.slice(0, 3).map((line, idx) => (
                                        <li key={idx}>{line}</li>
                                    ))}
                                </ul>
                            )}

                            <div className={styles.actions}>
                                {currentHero ? (
                                    <>
                                        <Link href={`/hub/magazine/${currentHero.slug}${previewSuffix}`} className="sd-button sd-primary">
                                            Read The Issue &rarr;
                                        </Link>
                                        {leadSavedPage > 1 && (
                                            <Link
                                                href={`/hub/magazine/${currentHero.slug}?page=${leadSavedPage}${isPreviewOnly ? '&preview=1' : ''}`}
                                                className="sd-button"
                                            >
                                                {`Continue Reading Issue #${currentHero.issueNumber} (Page ${leadSavedPage})`} &rarr;
                                            </Link>
                                        )}
                                        <Link href={`/hub/magazine/${currentHero.slug}${readerSuffix}`} className="sd-button">
                                            Reader View
                                        </Link>
                                        <a
                                            href={`/api/news/magazine-pdf?issue=${encodeURIComponent(currentHero.slug)}&download=1${isPreviewOnly ? '&preview=1' : ''}`}
                                            className="sd-button"
                                        >
                                            Download 48-Page PDF
                                        </a>
                                        <Link href={`/hub/magazine/print/${currentHero.slug}${previewSuffix}`} className="sd-button">
                                            Print Edition
                                        </Link>
                                    </>
                                ) : (
                                    <Link href="/hub/wire" className="sd-button sd-primary">
                                        Read Weekly Wire Editions &rarr;
                                    </Link>
                                )}
                            </div>
                            <div className={styles.actions}>
                                <Link href="/hub/magazine/poker-rooms" className="sd-button">
                                    Stock In Your Poker Room
                                </Link>
                                <Link href="/hub/magazine/table-tent" className="sd-button">
                                    Table-Tent QR Kit
                                </Link>
                            </div>
                        </div>
                    </section>

                    <MagazineLiveEditionStrip board={liveBoard} />

                    <div className={styles.capture}>
                        <NewsletterCaptureBar variant="inline" finish="smarterdesign" alwaysVisible pathname="/hub/magazine" source="capture:magazine" />
                    </div>

                    <section aria-label="Magazine Back-Issue Rack" className={`sd-panel ${styles.panel}`}>
                        <div className={styles.rackHead}>
                            <div>
                                <p className={styles.kicker}>Every Issue In One Rack</p>
                                <h2 className={styles.rackTitle}>Magazine Archive &amp; Department Index</h2>
                            </div>
                            <span className="sd-metric">
                                {`${filteredIssues.length} Of ${allDisplayIssues.length} ${allDisplayIssues.length === 1 ? 'Issue' : 'Issues'}`}
                            </span>
                        </div>

                        <div className={styles.searchRow}>
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                autoComplete="off"
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                                placeholder="Search Issues, Cover Stories, Strategy Columns Or POY"
                                aria-label="Search Magazine Issues And Departments"
                                className={styles.search}
                            />
                            {searchQuery && (
                                <button type="button" onClick={() => setSearchQuery('')} className="sd-button">
                                    Clear Search
                                </button>
                            )}
                        </div>

                        <div className={styles.filters} role="group" aria-label="Magazine Departments">
                            {DEPARTMENT_FILTERS.map((dept) => {
                                const selected = activeDepartment === dept.key;
                                return (
                                    <button
                                        key={dept.key}
                                        type="button"
                                        onClick={() => setActiveDepartment(dept.key)}
                                        aria-pressed={selected}
                                        className={`sd-button ${styles.filter}${selected ? ` sd-primary ${styles.filterOn}` : ''}`}
                                    >
                                        {dept.label}
                                    </button>
                                );
                            })}
                        </div>

                        {filteredIssues.length === 0 ? (
                            <div className={styles.empty}>
                                <h3 className={styles.emptyTitle}>
                                    {allDisplayIssues.length === 0
                                        ? 'Inaugural Issue Compiling In The Monthly Vault'
                                        : 'No Matching Magazine Issues Found'}
                                </h3>
                                <p className={styles.deck}>
                                    {allDisplayIssues.length === 0
                                        ? 'While Our First 48-Page Monthly Issue Completes Compilation, Read Every Weekly Wire Dispatch Or Request Complimentary Print Copies For Your Cardroom.'
                                        : 'Try Clearing Your Search Query Or Selecting All Departments Above.'}
                                </p>
                                <div className={`${styles.actions} ${styles.center}`}>
                                    {allDisplayIssues.length === 0 ? (
                                        <>
                                            <Link href="/hub/wire" className="sd-button sd-primary">
                                                Read Weekly Wire
                                            </Link>
                                            <Link href="/hub/magazine/poker-rooms" className="sd-button">
                                                Stock In Your Poker Room
                                            </Link>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSearchQuery('');
                                                setActiveDepartment('all');
                                            }}
                                            className="sd-button sd-primary"
                                        >
                                            Reset Filters
                                        </button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className={styles.rack}>
                                {filteredIssues.map((iss) => (
                                    <article key={iss.id} className={styles.issueCard}>
                                        <div>
                                            <Link
                                                href={`/hub/magazine/${iss.slug}${iss.status !== 'published' ? '?preview=1' : ''}`}
                                                className={styles.issueCover}
                                            >
                                                <img
                                                    src={magazineScreenImageUrl(iss.coverImageUrl, 640) || FALLBACK_MAGAZINE_IMAGE}
                                                    alt={iss.title}
                                                    width={330}
                                                    height={428}
                                                    loading="lazy"
                                                    decoding="async"
                                                    onError={handleMagazineImageError}
                                                />
                                            </Link>

                                            <div className={styles.issueBody}>
                                                <div className={styles.issueMeta}>
                                                    <span>{`Issue #${iss.issueNumber}`}</span>
                                                    <span className={styles.issuePeriod}>{iss.periodLabel}</span>
                                                </div>
                                                <h3 className={styles.issueTitle}>{iss.coverHeadline}</h3>
                                                <p className={styles.issueDeck}>{iss.coverSubheadline}</p>
                                            </div>
                                        </div>

                                        <div className={styles.issueActions}>
                                            <Link
                                                href={
                                                    savedProgressMap[iss.slug] > 1
                                                        ? `/hub/magazine/${iss.slug}?page=${savedProgressMap[iss.slug]}${iss.status !== 'published' ? '&preview=1' : ''}`
                                                        : `/hub/magazine/${iss.slug}${iss.status !== 'published' ? '?preview=1' : ''}`
                                                }
                                                className="sd-button sd-primary"
                                            >
                                                {savedProgressMap[iss.slug] > 1
                                                    ? `Continue Page ${savedProgressMap[iss.slug]}`
                                                    : 'Flip Open'}{' '}
                                                &rarr;
                                            </Link>
                                            <div className={styles.issueLinks}>
                                                <a href={`/api/news/magazine-pdf?issue=${encodeURIComponent(iss.slug)}&download=1`} className="sd-button">
                                                    PDF
                                                </a>
                                                <Link
                                                    href={`/hub/magazine/print/${iss.slug}${iss.status !== 'published' ? '?preview=1' : ''}`}
                                                    className="sd-button"
                                                >
                                                    Print Sheet
                                                </Link>
                                            </div>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                    <div className={styles.unlock}>
                        <SmarterAccountUnlockGate
                            variant="editorial-wire"
                            context="magazine-index"
                            finish="smarterdesign"
                            redirectPath="/hub/magazine"
                        />
                    </div>
                </div>
            </main>
        </>
    );
}
