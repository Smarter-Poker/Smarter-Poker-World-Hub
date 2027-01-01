import { useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { magazineIssueLabel, MAGAZINE_MASTHEAD, MAGAZINE_SITE_URL } from '../../../src/lib/magazine/magazineSchema.mjs';
import BankrollImageHeader from '../../../src/components/bankroll/BankrollImageHeader';
import styles from '../../../src/components/magazine/MagazineLive.module.css';
import NewsletterCaptureBar from '../../../src/components/news/NewsletterCaptureBar.js';
import { sendMagazineEvent } from '../../../src/lib/magazine/magazineReaderMetrics.mjs';
import { MAGAZINE_LIVE_VIEW_EVENT, sendMagazineReaderCount } from '../../../src/lib/magazine/magazineReaderCounts.mjs';
import {
    MAGAZINE_FEATURE_CLICK_EVENT,
    MAGAZINE_WEB_MEDIUMS,
    magazineFeatureClickProperties,
    tagMagazineFeatureUrl,
} from '../../../src/lib/magazine/magazineWebAttribution.mjs';

/**
 * The Live Edition (/hub/magazine/live): the month's issue as it is being
 * made, readable any time (Dan, 2026-12-21). Two rolling boards in Central
 * time, rebuilt from the magazine vault on every visit:
 *   This Week  poker news, results, new Smarter.Poker features with their
 *              write-ups, and new strategy videos from the past seven days.
 *   Next Week  live series and festivals starting or running in the next
 *              seven days.
 * The vault refreshes every six hours and the feature wire twice a day. On the
 * 1st the month's pages are bound into the printed issue.
 */
export async function getServerSideProps({ res }) {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    let board = null;
    let latestIssue = null;
    try {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        const { loadWeekBoard } = await import('../../../src/lib/magazine/magazineWeekBoard.mjs');
        const sb = createClient();
        board = await loadWeekBoard(sb, { now: new Date() });
        const { data } = await sb
            .from('magazine_issues')
            .select('issue_number, slug, issue_period, cover_headline')
            .eq('status', 'published')
            .order('issue_number', { ascending: false })
            .limit(1);
        const row = Array.isArray(data) ? data[0] : null;
        if (row) {
            latestIssue = {
                issuePeriod: String(row.issue_period || ''),
                slug: String(row.slug || row.issue_period),
                coverHeadline: String(row.cover_headline || ''),
            };
        }
    } catch (err) {
        console.warn('[magazine/live] SSR fallback:', err?.message || err);
    }
    return { props: { board: board ? JSON.parse(JSON.stringify(board)) : null, latestIssue } };
}

/** The real Smarter.Poker wordmark, the same art the printed issues carry (MAG LAW 29). */
const MAGAZINE_WORDMARK = '/images/magazine/smarter-poker-wordmark.webp';

const LIVE_HEADER_ART = {
    scene: '/images/smarterdesign/headers/news-scene.webp',
};

const LIVE_FAQS = [
    {
        question: 'How Often Does The Live Edition Change?',
        answer: 'Poker news and results are collected every few hours, and new Smarter.Poker features are written up twice a day. Each visit shows the latest.',
    },
    {
        question: 'What Happens On The 1st?',
        answer: 'The month\u2019s pages are bound into the printed issue. It is released online when it passes every quality check, with a PDF you can download.',
    },
    {
        question: 'What Is The Difference Between This Week And Next Week?',
        answer: 'This Week covers the past seven days of news, final tables, features and videos. Next Week lists the live series running or starting in the next seven days.',
    },
];

function updatedLabel(iso) {
    const t = Date.parse(iso || '');
    if (!t) return '';
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(new Date(t));
}

function isExternal(url) {
    return /^https?:\/\//i.test(String(url || '')) && !String(url).startsWith(MAGAZINE_SITE_URL);
}

function StoryLink({ url, children, className = styles.link }) {
    if (!url) return <span className={className}>{children}</span>;
    if (isExternal(url)) {
        return (
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={className}>
                {children}
            </a>
        );
    }
    return (
        <Link href={url} className={className}>
            {children}
        </Link>
    );
}

function Photo({ src, alt = '' }) {
    if (!src) return null;
    return <img className={styles.photo} src={src} alt={alt} loading="lazy" decoding="async" />;
}

function PanelHead({ kicker, title, range, id }) {
    return (
        <div className={styles.head}>
            <div>
                <p className={styles.kicker}>{kicker}</p>
                <h2 id={id} className={styles.title}>
                    {title}
                </h2>
            </div>
            {range ? <span className={`sd-metric ${styles.range}`}>{range}</span> : null}
        </div>
    );
}

function storyMeta(s) {
    return [s.source, s.dayLabel].filter(Boolean).join(' \u2022 ');
}

function LeadStory({ story }) {
    return (
        <article className={styles.lead}>
            {story.imageUrl ? <Photo src={story.imageUrl} alt={story.headline} /> : null}
            <div>
                <div className={styles.meta}>{storyMeta(story)}</div>
                <h3 className={styles.leadTitle}>
                    <StoryLink url={story.url}>{story.headline}</StoryLink>
                </h3>
                {story.deck ? <p className={styles.deck}>{story.deck}</p> : null}
                {story.url ? (
                    <div className={styles.actions}>
                        <StoryLink url={story.url} className="sd-button">
                            Read The Full Story &rarr;
                        </StoryLink>
                    </div>
                ) : null}
            </div>
        </article>
    );
}

function Story({ story }) {
    return (
        <article className={styles.story}>
            {story.imageUrl ? <Photo src={story.imageUrl} alt={story.headline} /> : null}
            <div className={styles.meta}>{storyMeta(story)}</div>
            <h3 className={styles.storyTitle}>
                <StoryLink url={story.url}>{story.headline}</StoryLink>
            </h3>
            {story.deck ? <p className={styles.deck}>{story.deck}</p> : null}
        </article>
    );
}

function FeatureRow({ note, period = '' }) {
    // Web attribution (Dan, 2026-12-22): the link carries utm_source=magazine_web so a visit
    // is counted, and the click fires its own event so a reader already on the site counts too.
    const attribution = { medium: MAGAZINE_WEB_MEDIUMS.liveEdition, period, featureId: note.id, area: note.area, path: note.path };
    const href = tagMagazineFeatureUrl(note.path || '/hub', attribution);
    const onTry = () => sendMagazineEvent(MAGAZINE_FEATURE_CLICK_EVENT, magazineFeatureClickProperties(attribution));
    return (
        <li className={styles.row}>
            <div className={styles.rowTop}>
                <span className={styles.area}>{note.area}</span>
                <span className={styles.shipped}>Shipped {note.dayLabel}</span>
            </div>
            <h3 className={styles.featureTitle}>{note.title}</h3>
            <p className={styles.deck}>{note.summary}</p>
            {note.writeup ? (
                <details className={styles.writeup}>
                    <summary>Read The Write-Up</summary>
                    {note.writeup
                        .split(/\n{2,}/)
                        .filter(Boolean)
                        .map((para, i) => (
                            <p key={i}>{para}</p>
                        ))}
                </details>
            ) : null}
            <div className={styles.actions}>
                <Link href={href} className="sd-button sd-primary" onClick={onTry} data-magazine-feature-link="live_edition">
                    Try It On Smarter.Poker &rarr;
                </Link>
            </div>
        </li>
    );
}

function SeriesRow({ s }) {
    return (
        <li className={styles.series}>
            <span className={`sd-metric ${styles.date}`}>{s.dateLabel}</span>
            <div>
                <div className={styles.seriesName}>
                    <StoryLink url={s.url}>{s.name}</StoryLink>
                </div>
                <div className={styles.small}>{[s.venue, s.place, s.gameType].filter(Boolean).join(' \u2022 ')}</div>
            </div>
        </li>
    );
}

export default function MagazineLiveEditionPage({ board = null, latestIssue = null }) {
    const pageTitle = 'The Live Edition: This Week And Next Week In Poker | Smarter.Poker Magazine';
    const pageDesc =
        'The Smarter.Poker Magazine Issue In Progress, Updated Every Day: This Week\u2019s Poker News, Results And New Smarter.Poker Features, Plus The Live Series Running Next Week.';
    const canonicalUrl = `${MAGAZINE_SITE_URL}/hub/magazine/live`;
    const tw = board?.thisWeek || { news: [], results: [], features: [], videos: [], rangeLabel: '' };
    const nw = board?.nextWeek || { series: [], rangeLabel: '' };
    const [lead, ...moreNews] = tw.news || [];
    const issueLabel = board?.issue?.periodLabel || '';
    const printsOn = board?.issue?.nextIssueDateLabel || '';
    const updated = updatedLabel(board?.generatedAt);

    // One Live Edition view per tab session per day: the exposure Readers' Favorites
    // divides clicks by (magazineReaderCounts.mjs). It needs no analytics key.
    useEffect(() => {
        sendMagazineReaderCount(MAGAZINE_LIVE_VIEW_EVENT, { view: '' });
    }, []);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'The Live Edition',
        url: canonicalUrl,
        description: pageDesc,
        isPartOf: { '@type': 'Periodical', name: MAGAZINE_MASTHEAD, url: `${MAGAZINE_SITE_URL}/hub/magazine` },
        ...(board?.generatedAt ? { dateModified: board.generatedAt } : {}),
    };

    return (
        <>
            <Head>
                <title>{pageTitle}</title>
                <meta name="description" content={pageDesc} />
                <meta name="robots" content="index,follow" />
                <link key="canonical" rel="canonical" href={canonicalUrl} />
                <meta key="og-url" property="og:url" content={canonicalUrl} />
                <meta key="og-title" property="og:title" content={pageTitle} />
                <meta key="og-description" property="og:description" content={pageDesc} />
                <script
                    key="magazine-live-jsonld"
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
                />
            </Head>

            <main className={`smarterdesign ${styles.page}`} data-magazine-live="">
                <div className={styles.wrap}>
                    <BankrollImageHeader
                        art="news"
                        artwork={LIVE_HEADER_ART}
                        section="magazine-live"
                        title="The Live Edition"
                        titleWordmark={{ src: MAGAZINE_WORDMARK, suffix: 'Live Edition' }}
                        titleId="magazine-live-title"
                        parent={`${MAGAZINE_MASTHEAD}${issueLabel ? ` \u2022 The ${issueLabel} Issue` : ''}`}
                        back={{ href: '/hub/magazine', label: 'Back To The Newsstand' }}
                        faqs={LIVE_FAQS}
                        helpContent={
                            <p>
                                The Live Edition Is This Month’s Issue As It Is Being Made. Every Story, Final Table And New Smarter.Poker Feature Lands
                                Here First, And The Finished Issue Prints On The 1st.
                            </p>
                        }
                    >
                        <div className={styles.status}>
                            <span className={styles.live}>
                                <span className={styles.dot} aria-hidden="true" />
                                Updated Daily
                            </span>
                            {updated ? <span>Last Updated {updated} Central</span> : null}
                            {printsOn ? <span>Prints {printsOn}</span> : null}
                        </div>
                    </BankrollImageHeader>

                    {!board ? (
                        <section className={`sd-panel ${styles.panel}`}>
                            <p className={styles.empty}>The Live Edition Is Refreshing. Please Check Back In A Few Minutes.</p>
                        </section>
                    ) : (
                        <>
                            <section className={`sd-panel ${styles.panel}`} aria-labelledby="live-this-week">
                                <PanelHead id="live-this-week" kicker="The Rail" title="This Week" range={tw.rangeLabel} />
                                {lead ? <LeadStory story={lead} /> : <p className={styles.empty}>The First Stories Of The Week Are On Their Way.</p>}
                                {moreNews.length ? (
                                    <div className={styles.grid}>
                                        {moreNews.map((s) => (
                                            <Story key={s.id} story={s} />
                                        ))}
                                    </div>
                                ) : null}
                            </section>

                            <section className={`sd-panel ${styles.panel}`} aria-labelledby="live-features">
                                <PanelHead
                                    id="live-features"
                                    kicker="New On Smarter.Poker"
                                    title={tw.featuresFallback ? 'Latest On Smarter.Poker This Month' : 'New On Smarter.Poker This Week'}
                                />
                                {tw.features?.length ? (
                                    <ul className={styles.rows}>
                                        {tw.features.map((n) => (
                                            <FeatureRow key={n.id} note={n} period={board?.issue?.period || ''} />
                                        ))}
                                    </ul>
                                ) : (
                                    <p className={styles.empty}>New Features Land Here The Day They Ship.</p>
                                )}
                            </section>

                            {tw.results?.length || tw.videos?.length ? (
                                <section className={`sd-panel ${styles.panel}`} aria-labelledby="live-tables">
                                    <PanelHead id="live-tables" kicker="Results And Video" title="Final Tables And New Videos" />
                                    <div className={styles.split}>
                                        {tw.results?.length ? (
                                            <div>
                                                <h3 className={styles.sub}>Final Tables This Week</h3>
                                                {tw.results.map((r) => (
                                                    <div key={r.id} className={styles.result}>
                                                        <div className={styles.meta}>{r.dayLabel}</div>
                                                        <div className={styles.resultTitle}>
                                                            <StoryLink url={r.url}>{r.headline}</StoryLink>
                                                        </div>
                                                        {r.deck ? <div className={styles.small}>{r.deck}</div> : null}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : null}
                                        {tw.videos?.length ? (
                                            <div>
                                                <h3 className={styles.sub}>New In The Video Library</h3>
                                                {tw.videos.map((v) => (
                                                    <StoryLink key={v.id} url={v.url} className={styles.video}>
                                                        {v.imageUrl ? <Photo src={v.imageUrl} alt="" /> : <span />}
                                                        <span>
                                                            <span className={styles.resultTitle} style={{ display: 'block', color: '#f2f7ff' }}>
                                                                {v.headline}
                                                            </span>
                                                            <span className={styles.small}>{v.source}</span>
                                                        </span>
                                                    </StoryLink>
                                                ))}
                                            </div>
                                        ) : null}
                                    </div>
                                </section>
                            ) : null}

                            <section className={`sd-panel ${styles.panel}`} aria-labelledby="live-next-week">
                                <PanelHead id="live-next-week" kicker="Tour Radar" title="Next Week" range={nw.rangeLabel} />
                                {nw.series?.length ? (
                                    <ul className={styles.rows}>
                                        {nw.series.map((s) => (
                                            <SeriesRow key={s.id} s={s} />
                                        ))}
                                    </ul>
                                ) : (
                                    <p className={styles.empty}>No Live Series Start In The Next Seven Days.</p>
                                )}
                                <div className={styles.actions} style={{ marginTop: '14px' }}>
                                    <Link href="/hub/events-calendar" className="sd-button">
                                        Open The Full Events Calendar &rarr;
                                    </Link>
                                </div>
                            </section>
                        </>
                    )}

                    {/* Subscribe (Dan, 2026-12-22). The inline bar carries its own chrome rim, so it sits
                        bare in the column; it owns the page's one subscribe slot and the floating bar yields. */}
                    <div data-magazine-subscribe="capture:magazine_live">
                        <NewsletterCaptureBar variant="inline" finish="smarterdesign" alwaysVisible pathname="/hub/magazine/live" source="capture:magazine_live" />
                    </div>

                    {latestIssue ? (
                        <section className={`sd-panel ${styles.panel} ${styles.issue}`} aria-label="Latest Printed Issue">
                            <div>
                                <p className={styles.kicker}>Latest Printed Issue &bull; {magazineIssueLabel(latestIssue, 'No. ')}</p>
                                <h2 className={styles.title}>{latestIssue.coverHeadline}</h2>
                            </div>
                            <div className={styles.actions}>
                                <Link href={`/hub/magazine/${latestIssue.slug}`} className="sd-button sd-primary">
                                    Read The Issue &rarr;
                                </Link>
                                <a href={`/api/news/magazine-pdf?issue=${encodeURIComponent(latestIssue.slug)}&download=1`} className="sd-button">
                                    Download PDF
                                </a>
                            </div>
                        </section>
                    ) : null}
                </div>
            </main>
        </>
    );
}
