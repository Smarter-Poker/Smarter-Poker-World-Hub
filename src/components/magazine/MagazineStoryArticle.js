/**
 * One magazine story, drawn in the issue's reader style (the Reader Edition
 * article card of pages/hub/magazine/[issue].js): the story's pages in order,
 * each with its department line, headline, deck, picture, text, pull quote,
 * key numbers, standings and listed items. Everything is plain server-rendered
 * text, so a search engine reads the whole story.
 *
 * Interactive pieces stay in the full issue: a strategy spot shows its
 * options and links to the issue to vote, and a Hand Of The Month answer or a
 * quiz answer sits behind a Reveal The Answer control, as in print.
 */
import Link from 'next/link';
import {
    MAGAZINE_MASTHEAD,
    MAGAZINE_SCREEN_IMAGE_SIZES,
    MAGAZINE_SITE_URL,
    isMagazineFallbackImageUrl,
    magazineScreenImageSrcSet,
    magazineScreenImageUrl,
    stripMagazineDashes,
} from '../../lib/magazine/magazineSchema.mjs';

const INK = '#05070a';
const PANEL = '#0b1520';
const RULE = '#1b2c3d';
const ICE = '#86daff';
const COBALT = '#74dfff';
const MUTED = '#9fb3c8';

function text(raw) {
    if (raw === null || raw === undefined || typeof raw === 'object') return '';
    return stripMagazineDashes(String(raw)).trim();
}

function pagePicture(page) {
    if (!page || page.imageRole === 'none') return '';
    const url = typeof page.imageUrl === 'string' ? page.imageUrl.trim() : '';
    return url && !isMagazineFallbackImageUrl(url) ? url : '';
}

function isContinuation(page, story) {
    const head = text(page?.headline);
    return /\(continued\)\s*$/i.test(head) || (Number(page?.pageNumber) > Number(story?.pageNumber) && !head);
}

function itemTitle(item) {
    return text(item?.headline || item?.title || item?.name || item?.playerName || item?.question || item?.label);
}

function itemLines(item) {
    const out = [];
    for (const key of ['summary', 'detail', 'eventDetail', 'role', 'dates']) {
        const line = text(item?.[key]);
        if (line && !out.includes(line) && line !== itemTitle(item)) out.push(line);
    }
    const place = [text(item?.venueName), text(item?.city), text(item?.state)].filter(Boolean).join(', ');
    if (place && !out.some((l) => l.includes(place))) out.push(place);
    return out.slice(0, 3);
}

/**
 * A site link as a path; '' for anything else. Kept here rather than imported from the
 * flipbook renderer so a story page never ships the whole renderer.
 */
function internalPath(raw) {
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
    if (raw.startsWith(`${MAGAZINE_SITE_URL}/`)) return raw.slice(MAGAZINE_SITE_URL.length);
    return '';
}

function ItemLink({ url, children }) {
    const raw = typeof url === 'string' ? url.trim() : '';
    if (!raw) return children;
    const internal = internalPath(raw);
    if (internal && internal.startsWith('/') && !internal.startsWith('//')) {
        return (
            <Link href={internal} style={{ color: '#ffffff', textDecoration: 'none' }}>
                {children}
            </Link>
        );
    }
    if (/^https:\/\//i.test(raw)) {
        return (
            <a href={raw} target="_blank" rel="noopener noreferrer nofollow" style={{ color: '#ffffff', textDecoration: 'none' }}>
                {children}
            </a>
        );
    }
    return children;
}

function RevealAnswer({ children }) {
    return (
        <details className="sp-mag-story-reveal" style={{ margin: '0 0 14px 0', background: INK, border: `1px solid ${ICE}` }}>
            <summary
                style={{ cursor: 'pointer', padding: '14px 16px', fontSize: '16px', fontWeight: 900, color: '#ffffff', minHeight: '44px', boxSizing: 'border-box' }}
            >
                Reveal The Answer
            </summary>
            <div style={{ padding: '0 16px 14px' }}>{children}</div>
        </details>
    );
}

function StoryPageSection({ page, story, issueSlug, isFirst, eagerImage }) {
    const picture = pagePicture(page);
    const headline = text(page.headline);
    // The story's own headline is the page's h1; the first page never repeats it as an h2.
    const showHeadline = headline && !isContinuation(page, story) && !(isFirst && headline === text(story?.headline));
    const deck = text(page.subheadline);
    const paragraphs = (Array.isArray(page.paragraphs) ? page.paragraphs : []).map(text).filter(Boolean);
    const stats = (Array.isArray(page.stats) ? page.stats : []).slice(0, 6);
    const standings = Array.isArray(page.standings) ? page.standings : [];
    const items = (Array.isArray(page.items) ? page.items : []).filter((it) => it && typeof it === 'object');
    const isQuiz = page.kind === 'the_test_quiz';
    const isStrategySpot = /^strategy_(nlh|icm|plo)$/.test(String(page.kind || ''));
    const isHandAnswer = page.kind === 'hand_of_the_month' && page.meta?.spreadHalf === 'answer';
    const spot = page.spot && typeof page.spot === 'object' ? page.spot : null;
    const spotOptions = Array.isArray(spot?.options) ? spot.options : isStrategySpot ? items : [];
    const listedItems = isQuiz || isStrategySpot || standings.length > 0 ? [] : items;
    const labels = page.standingsLabels && typeof page.standingsLabels === 'object' ? page.standingsLabels : {};
    const flipHref = `/hub/magazine/${issueSlug}?page=${page.pageNumber}`;
    const caption = [text(page.imageCaption), text(page.imageCredit) ? `Photo: ${text(page.imageCredit)}` : ''].filter(Boolean).join(' ');

    const body = (
        <>
            {paragraphs.length > 0 && (
                <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
                    {paragraphs.map((p, idx) => (
                        <p key={idx} style={{ margin: 0, fontSize: '17px', lineHeight: 1.65, color: '#e2e8f0' }}>
                            {p}
                        </p>
                    ))}
                </div>
            )}
        </>
    );

    return (
        <section
            id={`story-page-${page.pageNumber}`}
            aria-label={`Page ${page.pageNumber}`}
            className="sd-panel"
            style={{ background: 'linear-gradient(160deg, #10233a 0%, #081828 58%, #040d18 100%)', boxShadow: 'inset 0 1px 0 rgba(242, 247, 255, 0.14), 0 14px 34px rgba(0, 0, 0, 0.5)', padding: '22px', marginBottom: '18px' }}
        >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <span style={{ color: ICE, fontSize: '11.5px', fontWeight: 800, letterSpacing: '1.6px', textTransform: 'uppercase' }}>
                    {`${text(page.department) || MAGAZINE_MASTHEAD} \u2022 Page ${page.pageNumber}`}
                </span>
                <Link
                    href={flipHref}
                    className="sd-button"
                    style={{ padding: '0 12px', fontSize: '12px', fontWeight: 800, textDecoration: 'none', minHeight: '44px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center' }}
                >
                    View In Flip View &rarr;
                </Link>
            </div>

            {showHeadline && (
                <h2 style={{ margin: '0 0 6px 0', fontSize: 'clamp(20px, 3vw, 25px)', fontWeight: 900, lineHeight: 1.22, color: '#ffffff', fontFamily: "Georgia, 'Times New Roman', serif" }}>
                    {isHandAnswer ? 'The Answer' : headline}
                </h2>
            )}
            {text(page.byline) && (
                <div style={{ margin: '0 0 8px 0', fontSize: '12.5px', fontWeight: 800, color: COBALT }}>{text(page.byline)}</div>
            )}
            {deck && !isHandAnswer && !(isFirst && deck === text(story.subheadline)) && (
                <p style={{ margin: '0 0 14px 0', fontSize: '16px', lineHeight: 1.55, color: MUTED }}>{deck}</p>
            )}

            {picture && (
                <figure style={{ margin: '0 0 14px 0' }}>
                    <div style={{ borderRadius: 0, overflow: 'hidden', border: `1px solid ${RULE}`, aspectRatio: '16 / 9', maxHeight: '420px', background: INK }}>
                        <img
                            src={magazineScreenImageUrl(picture)}
                            srcSet={magazineScreenImageSrcSet(picture)}
                            sizes={MAGAZINE_SCREEN_IMAGE_SIZES}
                            alt={headline || text(story.headline)}
                            width={1280}
                            height={720}
                            loading={eagerImage ? 'eager' : 'lazy'}
                            fetchPriority={eagerImage ? 'high' : undefined}
                            decoding="async"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', background: INK }}
                        />
                    </div>
                    {caption && <figcaption style={{ marginTop: '6px', fontSize: '12px', color: MUTED }}>{caption}</figcaption>}
                </figure>
            )}

            {isHandAnswer ? (
                <RevealAnswer>
                    {text(page.meta?.hand?.verdict) && (
                        <p style={{ margin: '0 0 12px 0', fontSize: '16px', fontWeight: 800, lineHeight: 1.5, color: '#ffffff' }}>
                            {text(page.meta.hand.verdict)}
                        </p>
                    )}
                    {body}
                </RevealAnswer>
            ) : (
                body
            )}

            {text(page.pullQuote) && (
                <blockquote style={{ margin: '0 0 14px 0', padding: '12px 16px', borderLeft: `4px solid ${ICE}`, background: INK, borderRadius: 0, fontSize: '16px', fontWeight: 800, fontStyle: 'italic', color: '#ffffff' }}>
                    {`"${text(page.pullQuote)}"`}
                </blockquote>
            )}

            {stats.length > 0 && !isHandAnswer && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                    {stats.map((st, idx) => (
                        <div key={idx} style={{ background: INK, border: `1px solid ${RULE}`, borderRadius: 0, padding: '10px 12px' }}>
                            <div style={{ fontSize: '16px', fontWeight: 900, color: ICE, lineHeight: 1.2 }}>{text(st?.value).replace(/\$/g, '')}</div>
                            <div style={{ fontSize: '12px', fontWeight: 800, color: '#ffffff', marginTop: '2px' }}>{text(st?.label)}</div>
                            {text(st?.detail) && <div style={{ fontSize: '11.5px', color: MUTED, marginTop: '2px' }}>{text(st.detail)}</div>}
                        </div>
                    ))}
                </div>
            )}

            {(spot || isStrategySpot) && spotOptions.length > 0 && (
                <div style={{ background: INK, border: `1px solid ${RULE}`, borderRadius: 0, padding: '14px', marginBottom: '14px' }}>
                    {text(spot?.situation) && !paragraphs.includes(text(spot.situation)) && (
                        <p style={{ margin: '0 0 10px 0', fontSize: '16px', lineHeight: 1.6, color: '#ffffff' }}>{text(spot.situation)}</p>
                    )}
                    <ol style={{ margin: '0 0 12px 0', paddingLeft: '22px', display: 'grid', gap: '6px', color: '#e2e8f0', fontSize: '15px' }}>
                        {spotOptions.map((opt, idx) => (
                            <li key={idx}>{text(opt?.label || opt?.title)}</li>
                        ))}
                    </ol>
                    <Link href={flipHref} className="sd-button sd-primary" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px', fontWeight: 900, textDecoration: 'none' }}>
                        Make Your Pick In The Full Issue
                    </Link>
                </div>
            )}

            {standings.length > 0 && (
                <div style={{ overflowX: 'auto', marginBottom: '14px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px', color: '#e2e8f0' }}>
                        <thead>
                            <tr style={{ background: INK, color: ICE, textAlign: 'left' }}>
                                <th style={{ padding: '8px 10px', border: `1px solid ${RULE}` }}>{text(labels.rank) || 'Rank'}</th>
                                <th style={{ padding: '8px 10px', border: `1px solid ${RULE}` }}>{page.kind === 'kings_club_champions' ? 'Event' : text(labels.player) || 'Player'}</th>
                                <th style={{ padding: '8px 10px', border: `1px solid ${RULE}` }}>{page.kind === 'kings_club_champions' ? 'Prize Pool' : text(labels.value) || 'Points'}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {standings.slice(0, 25).map((row, idx) => (
                                <tr key={idx}>
                                    <td style={{ padding: '8px 10px', border: `1px solid ${RULE}` }}>{`#${text(row?.rank) || idx + 1}`}</td>
                                    <td style={{ padding: '8px 10px', border: `1px solid ${RULE}` }}>
                                        <strong style={{ color: '#ffffff' }}>{text(row?.playerName || row?.name || row?.headline)}</strong>
                                        {text(row?.detail || row?.eventDetail) && (
                                            <div style={{ fontSize: '12px', color: MUTED }}>{text(row.detail || row.eventDetail)}</div>
                                        )}
                                    </td>
                                    <td style={{ padding: '8px 10px', border: `1px solid ${RULE}`, whiteSpace: 'nowrap' }}>
                                        {text(row?.prizePoolLabel || row?.prizeLabel || row?.points || row?.value).replace(/\$/g, '')}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {isQuiz && items.length > 0 && (
                <div style={{ display: 'grid', gap: '12px', marginBottom: '14px' }}>
                    {items.map((q, idx) => (
                        <div key={idx} style={{ background: INK, border: `1px solid ${RULE}`, padding: '14px' }}>
                            <p style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 800, color: '#ffffff' }}>
                                {`${Number(q?.number) || idx + 1}. ${text(q?.question || q?.headline)}`}
                            </p>
                            <ol type="A" style={{ margin: '0 0 10px 0', paddingLeft: '22px', color: '#e2e8f0', display: 'grid', gap: '4px' }}>
                                {(Array.isArray(q?.options) ? q.options : []).map((opt, oIdx) => (
                                    <li key={oIdx}>{text(opt?.label)}</li>
                                ))}
                            </ol>
                            {(text(q?.correctKey || q?.answerKey) || text(q?.explanation)) && (
                                <RevealAnswer>
                                    <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#e2e8f0' }}>
                                        {[text(q?.correctKey || q?.answerKey) ? `Answer: ${text(q.correctKey || q.answerKey)}.` : '', text(q?.explanation)].filter(Boolean).join(' ')}
                                    </p>
                                </RevealAnswer>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {listedItems.length > 0 && (
                <ul style={{ listStyle: 'none', margin: '0 0 6px 0', padding: 0, display: 'grid', gap: '10px' }}>
                    {listedItems.map((item, idx) => {
                        const title = itemTitle(item);
                        const lines = itemLines(item);
                        if (!title && lines.length === 0) return null;
                        return (
                            <li key={idx} style={{ background: INK, border: `1px solid ${RULE}`, padding: '12px 14px' }}>
                                {text(item.category) && (
                                    <div style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '1.2px', textTransform: 'uppercase', color: ICE, marginBottom: '4px' }}>
                                        {text(item.category)}
                                    </div>
                                )}
                                {title && (
                                    <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: 900, lineHeight: 1.3, color: '#ffffff' }}>
                                        <ItemLink url={item.url || item.path}>{title}</ItemLink>
                                    </h3>
                                )}
                                {lines.map((line, lIdx) => (
                                    <p key={lIdx} style={{ margin: lIdx === 0 ? 0 : '4px 0 0 0', fontSize: '14.5px', lineHeight: 1.55, color: lIdx === 0 ? '#e2e8f0' : MUTED }}>
                                        {line}
                                    </p>
                                ))}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

export default function MagazineStoryArticle({ story, pages, issueSlug }) {
    const list = Array.isArray(pages) ? pages : [];
    return (
        <div className="sp-mag-story-pages">
            {list.map((page, idx) => (
                <StoryPageSection
                    key={page.pageNumber}
                    page={page}
                    story={story}
                    issueSlug={issueSlug}
                    isFirst={idx === 0}
                    eagerImage={idx === 0}
                />
            ))}
        </div>
    );
}
