/**
 * One settled trivia result: /share/trivia?session=<id> (or match=, or
 * tournament= with entry=). The link names the record; every figure is read
 * from it on the server, so a link cannot claim a score nobody made.
 */
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import {
    TRIVIA_RECORD_KEYS, describeTriviaCard, triviaRecordFromQuery, triviaShareImage, triviaSharePath,
} from '../../src/lib/trivia/triviaShare.mjs';

export async function getServerSideProps({ query, res }) {
    const record = triviaRecordFromQuery(query);
    if (!record) return { notFound: true };
    const { loadVerifiedCard } = await import('../api/trivia/og-result-card');
    const { card, status } = await loadVerifiedCard(
        Object.fromEntries(Object.entries(record).map(([key, id]) => [TRIVIA_RECORD_KEYS[key], id])),
    );
    if (status === 404) return { notFound: true };
    // One person's score is not a search result, whatever links to it.
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    if (!card) {
        res.statusCode = 503;
        res.setHeader('Cache-Control', 'no-store');
        return { props: { record, view: null } };
    }
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return { props: { record, view: describeTriviaCard(card) } };
}

export default function SharedTriviaResult({ record, view }) {
    const heading = view ? view.title : 'This Result Could Not Be Loaded';
    return (
        <>
            <SEOHead
                title={view ? `${view.title} On Smarter.Poker Trivia` : 'Trivia Result'}
                description={view
                    ? `${view.player} Scored ${view.scoreLine} In ${view.mode} On Smarter.Poker Trivia. Play Free And See If You Can Beat It.`
                    : 'A Shared Smarter.Poker Trivia Result.'}
                noindex
                ogImage={`https://smarter.poker${triviaShareImage(record)}`}
                ogImageAlt={heading}
                shareUrl={`https://smarter.poker${triviaSharePath(record)}`}
            />
            <UniversalHeader pageDepth={2} />
            <main className="smarterdesign" style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 40px' }}>
                <section className="sd-panel" aria-label="Shared Trivia Result">
                    <h1 style={{ margin: '0 0 6px' }}>{heading}</h1>
                    {view ? (
                        <>
                            <p style={{ margin: '0 0 14px' }}>{view.player}</p>
                            <p style={{ margin: 0, fontSize: 44, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                                {view.scoreLine}
                            </p>
                            {view.grade && (
                                <p style={{ margin: '6px 0 0' }}>
                                    Grade {view.grade.letter}, {view.percent}% Correct
                                </p>
                            )}
                            {view.diamonds > 0 && (
                                <p style={{ margin: '6px 0 0' }}>{view.diamonds.toLocaleString('en-US')} Diamonds Won</p>
                            )}
                        </>
                    ) : (
                        <p style={{ margin: 0 }}>Reload The Page In A Minute To Try Again.</p>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 20 }}>
                        <Link href="/hub/trivia" className="sd-button sd-primary">Play Trivia Free</Link>
                        <Link href="/hub/trivia/quiz" className="sd-button">Try A Sample Quiz</Link>
                    </div>
                </section>
            </main>
        </>
    );
}
