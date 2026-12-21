import Head from 'next/head';
import Link from 'next/link';
import { MAGAZINE_MASTHEAD, MAGAZINE_SITE_URL } from '../../../src/lib/magazine/magazineSchema.mjs';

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
                issueNumber: Number(row.issue_number) || 1,
                slug: String(row.slug || row.issue_period),
                coverHeadline: String(row.cover_headline || ''),
            };
        }
    } catch (err) {
        console.warn('[magazine/live] SSR fallback:', err?.message || err);
    }
    return { props: { board: board ? JSON.parse(JSON.stringify(board)) : null, latestIssue } };
}

const C = {
    ink: '#05070a',
    navy: '#0b1520',
    card: '#102131',
    rim: '#1b2c3d',
    teal: '#4fc1b3',
    blue: '#60a5fa',
    soft: '#9fb3c8',
    white: '#ffffff',
};

const PANEL = {
    background: `linear-gradient(160deg, #13283b 0%, ${C.navy} 46%, #08111a 100%)`,
    border: `1px solid ${C.rim}`,
    boxShadow: '0 1px 0 rgba(255,255,255,0.06) inset, 0 -1px 0 rgba(0,0,0,0.6) inset, 0 18px 40px rgba(0,0,0,0.55)',
    borderRadius: 0,
};

const KICKER = {
    color: C.teal,
    fontSize: '11.5px',
    fontWeight: 800,
    letterSpacing: '2.4px',
    textTransform: 'uppercase',
};

const SERIF = "Georgia, 'Times New Roman', serif";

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

function StoryLink({ url, children, style }) {
    if (!url) return <span style={style}>{children}</span>;
    if (isExternal(url)) {
        return (
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" style={style}>
                {children}
            </a>
        );
    }
    return (
        <Link href={url} style={style}>
            {children}
        </Link>
    );
}

function SectionHeading({ kicker, title, range }) {
    return (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', margin: '0 0 16px 0' }}>
            <div>
                <div style={KICKER}>{kicker}</div>
                <h2 style={{ margin: '4px 0 0 0', fontFamily: SERIF, fontSize: 'clamp(24px, 3.4vw, 32px)', fontWeight: 900, color: C.white, lineHeight: 1.15 }}>
                    {title}
                </h2>
            </div>
            {range ? (
                <span
                    style={{
                        border: `1px solid ${C.teal}`,
                        color: C.teal,
                        padding: '5px 12px',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        letterSpacing: '0.6px',
                        background: 'rgba(79,193,179,0.08)',
                        boxShadow: '0 0 14px rgba(79,193,179,0.22)',
                    }}
                >
                    {range}
                </span>
            ) : null}
        </div>
    );
}

function SubHeading({ children }) {
    return (
        <h3
            style={{
                margin: '26px 0 12px 0',
                fontSize: '13px',
                fontWeight: 900,
                letterSpacing: '2px',
                textTransform: 'uppercase',
                color: C.blue,
                borderBottom: `1px solid ${C.rim}`,
                paddingBottom: '8px',
            }}
        >
            {children}
        </h3>
    );
}

function Empty({ children }) {
    return <p style={{ margin: 0, color: C.soft, fontSize: '14.5px', lineHeight: 1.6 }}>{children}</p>;
}

function LeadStory({ story }) {
    return (
        <article style={{ ...PANEL, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', overflow: 'hidden' }}>
            {story.imageUrl ? (
                <div style={{ minHeight: '240px', background: `${C.ink} center / cover no-repeat url("${story.imageUrl}")` }} role="img" aria-label={story.headline} />
            ) : null}
            <div style={{ padding: '24px 26px' }}>
                <div style={{ ...KICKER, color: C.blue }}>
                    {[story.source, story.dayLabel].filter(Boolean).join(' \u2022 ')}
                </div>
                <h3 style={{ margin: '8px 0 10px 0', fontFamily: SERIF, fontSize: 'clamp(22px, 3vw, 28px)', lineHeight: 1.2, color: C.white }}>
                    <StoryLink url={story.url} style={{ color: C.white, textDecoration: 'none' }}>
                        {story.headline}
                    </StoryLink>
                </h3>
                {story.deck ? <p style={{ margin: '0 0 14px 0', color: '#c9d6e3', fontSize: '15.5px', lineHeight: 1.65 }}>{story.deck}</p> : null}
                {story.url ? (
                    <StoryLink url={story.url} style={{ color: C.teal, fontWeight: 800, fontSize: '13.5px', textDecoration: 'none' }}>
                        Read The Full Story &rarr;
                    </StoryLink>
                ) : null}
            </div>
        </article>
    );
}

function NewsCard({ story }) {
    return (
        <article style={{ ...PANEL, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {story.imageUrl ? (
                <div style={{ aspectRatio: '16 / 9', background: `${C.ink} center / cover no-repeat url("${story.imageUrl}")` }} role="img" aria-label={story.headline} />
            ) : null}
            <div style={{ padding: '16px 18px 18px 18px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, letterSpacing: '1.4px', textTransform: 'uppercase', color: C.blue }}>
                    {[story.source, story.dayLabel].filter(Boolean).join(' \u2022 ')}
                </div>
                <h4 style={{ margin: 0, fontFamily: SERIF, fontSize: '18px', lineHeight: 1.3, color: C.white }}>
                    <StoryLink url={story.url} style={{ color: C.white, textDecoration: 'none' }}>
                        {story.headline}
                    </StoryLink>
                </h4>
                {story.deck ? <p style={{ margin: 0, color: C.soft, fontSize: '14px', lineHeight: 1.6 }}>{story.deck}</p> : null}
            </div>
        </article>
    );
}

function FeatureCard({ note }) {
    return (
        <article style={{ ...PANEL, padding: '18px 20px', borderLeft: `3px solid ${C.teal}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span
                    style={{
                        background: C.teal,
                        color: C.ink,
                        fontSize: '11px',
                        fontWeight: 900,
                        letterSpacing: '1.2px',
                        textTransform: 'uppercase',
                        padding: '3px 9px',
                    }}
                >
                    {note.area}
                </span>
                <span style={{ color: C.soft, fontSize: '12.5px', fontWeight: 700 }}>Shipped {note.dayLabel}</span>
            </div>
            <h4 style={{ margin: '10px 0 6px 0', fontFamily: SERIF, fontSize: '19px', lineHeight: 1.3, color: C.white }}>{note.title}</h4>
            <p style={{ margin: '0 0 10px 0', color: '#c9d6e3', fontSize: '14.5px', lineHeight: 1.6 }}>{note.summary}</p>
            {note.writeup ? (
                <details>
                    <summary style={{ cursor: 'pointer', color: C.blue, fontWeight: 800, fontSize: '13.5px' }}>Read The Write-Up</summary>
                    <div style={{ marginTop: '10px' }}>
                        {note.writeup
                            .split(/\n{2,}/)
                            .filter(Boolean)
                            .map((para, i) => (
                                <p key={i} style={{ margin: '0 0 10px 0', color: C.soft, fontSize: '14.5px', lineHeight: 1.7 }}>
                                    {para}
                                </p>
                            ))}
                    </div>
                </details>
            ) : null}
            <Link href={note.path || '/hub'} style={{ display: 'inline-block', marginTop: '8px', color: C.teal, fontWeight: 800, fontSize: '13.5px', textDecoration: 'none' }}>
                Try It On Smarter.Poker &rarr;
            </Link>
        </article>
    );
}

function SeriesRow({ s }) {
    return (
        <li
            style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(120px, 160px) 1fr',
                gap: '14px',
                alignItems: 'center',
                padding: '14px 0',
                borderBottom: `1px solid ${C.rim}`,
            }}
        >
            <span
                style={{
                    color: C.teal,
                    fontWeight: 900,
                    fontSize: '13px',
                    letterSpacing: '0.4px',
                    border: `1px solid ${C.rim}`,
                    background: C.ink,
                    padding: '6px 8px',
                    textAlign: 'center',
                    boxShadow: '0 1px 0 rgba(255,255,255,0.05) inset',
                }}
            >
                {s.dateLabel}
            </span>
            <div>
                <StoryLink url={s.url} style={{ color: C.white, fontWeight: 800, fontSize: '15.5px', textDecoration: 'none', fontFamily: SERIF }}>
                    {s.name}
                </StoryLink>
                <div style={{ color: C.soft, fontSize: '13.5px', marginTop: '3px' }}>
                    {[s.venue, s.place, s.gameType].filter(Boolean).join(' \u2022 ')}
                </div>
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

            <main
                style={{
                    minHeight: '100vh',
                    background: `radial-gradient(1200px 600px at 50% -200px, #12304a 0%, ${C.ink} 62%)`,
                    color: C.white,
                    padding: '32px 16px 120px 16px',
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
                }}
            >
                <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
                    <nav aria-label="Breadcrumb" style={{ marginBottom: '14px' }}>
                        <Link href="/hub/magazine" style={{ color: C.blue, fontWeight: 800, fontSize: '13.5px', textDecoration: 'none' }}>
                            &larr; Magazine Newsstand
                        </Link>
                    </nav>

                    <header style={{ ...PANEL, padding: '26px 28px', marginBottom: '28px', position: 'relative', overflow: 'hidden' }}>
                        <div
                            aria-hidden="true"
                            style={{
                                position: 'absolute',
                                left: 0,
                                right: 0,
                                top: 0,
                                height: '3px',
                                background: `linear-gradient(90deg, transparent, ${C.teal}, ${C.blue}, transparent)`,
                                boxShadow: `0 0 18px ${C.teal}`,
                            }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
                            <span style={KICKER}>{MAGAZINE_MASTHEAD} &bull; The Live Edition</span>
                            <span
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    fontSize: '11.5px',
                                    fontWeight: 900,
                                    letterSpacing: '1.4px',
                                    textTransform: 'uppercase',
                                    color: C.white,
                                    background: 'rgba(96,165,250,0.14)',
                                    border: `1px solid ${C.blue}`,
                                    padding: '3px 10px',
                                }}
                            >
                                <span
                                    aria-hidden="true"
                                    style={{ width: '8px', height: '8px', borderRadius: '50%', background: C.teal, boxShadow: `0 0 10px ${C.teal}` }}
                                />
                                Updated Daily
                            </span>
                        </div>
                        <h1 style={{ margin: '0 0 10px 0', fontFamily: SERIF, fontSize: 'clamp(30px, 4.6vw, 44px)', fontWeight: 900, lineHeight: 1.1 }}>
                            This Week And Next Week In Poker
                        </h1>
                        <p style={{ margin: 0, color: C.soft, fontSize: '15.5px', lineHeight: 1.6, maxWidth: '820px' }}>
                            {issueLabel
                                ? `The ${issueLabel} Issue As It Is Being Made. Every Story, Result And New Smarter.Poker Feature Lands Here First, And The Finished Issue Prints On ${printsOn}.`
                                : 'The Month\u2019s Issue As It Is Being Made. Every Story, Result And New Smarter.Poker Feature Lands Here First.'}
                        </p>
                        {updated ? (
                            <p style={{ margin: '10px 0 0 0', color: C.teal, fontSize: '13px', fontWeight: 700 }}>Last Updated {updated} Central</p>
                        ) : null}
                    </header>

                    {!board ? (
                        <section style={{ ...PANEL, padding: '24px 26px' }}>
                            <Empty>The Live Edition Is Refreshing. Please Check Back In A Few Minutes.</Empty>
                        </section>
                    ) : (
                        <>
                            <section aria-label="This Week" style={{ marginBottom: '40px' }}>
                                <SectionHeading kicker="The Rail" title="This Week" range={tw.rangeLabel} />
                                {lead ? <LeadStory story={lead} /> : <Empty>The Week&rsquo;s First Stories Are On Their Way.</Empty>}
                                {moreNews.length ? (
                                    <div
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                                            gap: '18px',
                                            marginTop: '18px',
                                        }}
                                    >
                                        {moreNews.map((s) => (
                                            <NewsCard key={s.id} story={s} />
                                        ))}
                                    </div>
                                ) : null}

                                <SubHeading>{tw.featuresFallback ? 'Latest On Smarter.Poker This Month' : 'New On Smarter.Poker This Week'}</SubHeading>
                                {tw.features?.length ? (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
                                        {tw.features.map((n) => (
                                            <FeatureCard key={n.id} note={n} />
                                        ))}
                                    </div>
                                ) : (
                                    <Empty>New Features Land Here The Day They Ship.</Empty>
                                )}

                                {tw.results?.length ? (
                                    <>
                                        <SubHeading>Final Tables This Week</SubHeading>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
                                            {tw.results.map((r) => (
                                                <article key={r.id} style={{ ...PANEL, padding: '14px 16px' }}>
                                                    <div style={{ color: C.blue, fontSize: '11.5px', fontWeight: 800, letterSpacing: '1.2px', textTransform: 'uppercase' }}>
                                                        {r.dayLabel}
                                                    </div>
                                                    <StoryLink url={r.url} style={{ display: 'block', margin: '6px 0 4px 0', color: C.white, fontWeight: 800, fontSize: '15px', textDecoration: 'none' }}>
                                                        {r.headline}
                                                    </StoryLink>
                                                    <div style={{ color: C.soft, fontSize: '13.5px', lineHeight: 1.5 }}>{r.deck}</div>
                                                </article>
                                            ))}
                                        </div>
                                    </>
                                ) : null}

                                {tw.videos?.length ? (
                                    <>
                                        <SubHeading>New In The Video Library</SubHeading>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '14px' }}>
                                            {tw.videos.map((v) => (
                                                <StoryLink key={v.id} url={v.url} style={{ ...PANEL, display: 'block', textDecoration: 'none', overflow: 'hidden' }}>
                                                    {v.imageUrl ? (
                                                        <div style={{ aspectRatio: '16 / 9', background: `${C.ink} center / cover no-repeat url("${v.imageUrl}")` }} />
                                                    ) : null}
                                                    <div style={{ padding: '12px 14px' }}>
                                                        <div style={{ color: C.white, fontWeight: 800, fontSize: '14.5px' }}>{v.headline}</div>
                                                        <div style={{ color: C.soft, fontSize: '12.5px', marginTop: '3px' }}>{v.source}</div>
                                                    </div>
                                                </StoryLink>
                                            ))}
                                        </div>
                                    </>
                                ) : null}
                            </section>

                            <section aria-label="Next Week" style={{ ...PANEL, padding: '24px 26px', marginBottom: '32px' }}>
                                <SectionHeading kicker="Tour Radar" title="Next Week" range={nw.rangeLabel} />
                                {nw.series?.length ? (
                                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                                        {nw.series.map((s) => (
                                            <SeriesRow key={s.id} s={s} />
                                        ))}
                                    </ul>
                                ) : (
                                    <Empty>No Live Series Start In The Next Seven Days.</Empty>
                                )}
                                <Link
                                    href="/hub/events-calendar"
                                    style={{ display: 'inline-block', marginTop: '16px', color: C.teal, fontWeight: 800, fontSize: '13.5px', textDecoration: 'none' }}
                                >
                                    Open The Full Events Calendar &rarr;
                                </Link>
                            </section>
                        </>
                    )}

                    {latestIssue ? (
                        <section style={{ ...PANEL, padding: '22px 26px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                            <div>
                                <div style={KICKER}>Latest Printed Issue &bull; No. {latestIssue.issueNumber}</div>
                                <div style={{ fontFamily: SERIF, fontSize: '20px', fontWeight: 900, marginTop: '4px' }}>{latestIssue.coverHeadline}</div>
                            </div>
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                <Link
                                    href={`/hub/magazine/${latestIssue.slug}`}
                                    style={{
                                        background: `linear-gradient(180deg, #5fd3c4 0%, ${C.teal} 55%, #2f9c8f 100%)`,
                                        color: C.ink,
                                        fontWeight: 900,
                                        fontSize: '14px',
                                        padding: '10px 18px',
                                        textDecoration: 'none',
                                        boxShadow: '0 1px 0 rgba(255,255,255,0.5) inset, 0 8px 20px rgba(79,193,179,0.35)',
                                    }}
                                >
                                    Read The Issue &rarr;
                                </Link>
                                <a
                                    href={`/api/news/magazine-pdf?issue=${encodeURIComponent(latestIssue.slug)}&download=1`}
                                    style={{ border: `1px solid ${C.blue}`, color: C.blue, fontWeight: 800, fontSize: '14px', padding: '10px 18px', textDecoration: 'none' }}
                                >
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
