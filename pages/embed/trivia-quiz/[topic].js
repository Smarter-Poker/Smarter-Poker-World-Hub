/**
 * Embeddable 3-Question Poker Quiz Widget: /embed/trivia-quiz/[topic]
 *
 * Designed for iframe embedding inside poker blogs, Substack newsletters, and
 * coaching sites (next.config.js sets `frame-ancestors 'self' https: http:`
 * on `/embed/:path*`). Zero auth, zero DB writes, edge-cached.
 */
import { useEffect, useState } from 'react';
import Head from 'next/head';
import TriviaFormulaPill from '../../../src/components/trivia/TriviaFormulaPill';
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import { getPublicQuizTopic } from '../../../src/lib/trivia/publicQuizTopics.mjs';

const EMBED_QUESTION_COUNT = 3;

export async function getServerSideProps({ params, res }) {
    const topic = getPublicQuizTopic(params?.topic);
    if (!topic) {
        return { notFound: true };
    }
    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
    return {
        props: {
            topic: {
                slug: topic.slug,
                title: topic.title,
                heading: topic.heading,
                eyebrow: topic.eyebrow,
                educationalLevel: topic.educationalLevel || 'Intermediate',
                relatedTrainingHref: topic.relatedTrainingHref || '/hub/training',
                questions: (topic.questions || []).slice(0, EMBED_QUESTION_COUNT),
            },
        },
    };
}

export default function EmbedTriviaQuizWidget({ topic }) {
    const [answers, setAnswers] = useState({});

    useEffect(() => {
        setAnswers({});
    }, [topic?.slug]);

    if (!topic) return null;

    const total = topic.questions.length;
    const answeredCount = topic.questions.filter((q) => Object.prototype.hasOwnProperty.call(answers, q.id)).length;
    const correctCount = topic.questions.reduce(
        (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
        0,
    );
    const fullQuizUrl = `https://smarter.poker/hub/trivia/quiz/${topic.slug}?ref=trivia_embed`;
    const nightlyUrl = 'https://smarter.poker/hub/trivia/tournaments?ref=trivia_embed';

    return (
        <>
            <Head>
                <title>{`${topic.title} | Smarter.Poker Quiz Widget`}</title>
                <meta name="robots" content="noindex, follow" />
            </Head>
            <main
                data-trivia-embed-widget="true"
                data-embed-topic={topic.slug}
                style={{
                    minHeight: '100vh',
                    background: '#07111f',
                    color: '#e2e8f0',
                    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    padding: '16px',
                    boxSizing: 'border-box',
                }}
            >
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
                    <div>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8', letterSpacing: '0.04em' }}>
                            Smarter.Poker Mini Quiz ({topic.educationalLevel})
                        </div>
                        <h1 style={{ margin: '4px 0 0', fontSize: '1.15rem', lineHeight: 1.25, color: '#f8fafc' }}>
                            {topic.heading}
                        </h1>
                    </div>
                    <div
                        data-embed-score-pill="true"
                        style={{
                            padding: '6px 12px',
                            borderRadius: '999px',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            background: 'rgba(15, 23, 42, 0.85)',
                            fontSize: '13px',
                            fontWeight: 700,
                            color: '#7dd3fc',
                        }}
                    >
                        {answeredCount}/{total} Answered ({correctCount} Right)
                    </div>
                </header>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {topic.questions.map((q, idx) => {
                        const selected = answers[q.id];
                        const isAnswered = selected !== undefined;
                        return (
                            <section
                                key={q.id}
                                style={{
                                    borderRadius: '12px',
                                    border: '1px solid rgba(148, 163, 184, 0.24)',
                                    background: '#0d1b2e',
                                    padding: '14px',
                                }}
                            >
                                <p style={{ margin: '0 0 10px', fontSize: '0.96rem', fontWeight: 600, color: '#f8fafc', lineHeight: 1.45 }}>
                                    <span>{idx + 1}. </span>
                                    <TriviaCardText text={q.question} cardStyle="pill" />
                                </p>
                                <div style={{ display: 'grid', gap: '8px' }}>
                                    {q.options.map((opt, optIdx) => {
                                        const isPicked = selected === optIdx;
                                        const isCorrect = optIdx === q.correctIndex;
                                        let borderColor = 'rgba(148, 163, 184, 0.3)';
                                        let bg = 'rgba(15, 23, 42, 0.72)';
                                        let marker = '';
                                        if (isAnswered) {
                                            if (isCorrect) {
                                                borderColor = '#4ade80';
                                                bg = 'rgba(20, 83, 45, 0.45)';
                                                marker = ' [Correct]';
                                            } else if (isPicked) {
                                                borderColor = '#f87171';
                                                bg = 'rgba(127, 29, 29, 0.45)';
                                                marker = ' [Miss]';
                                            }
                                        }
                                        return (
                                            <button
                                                key={`${q.id}-${optIdx}`}
                                                type="button"
                                                disabled={isAnswered}
                                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                                style={{
                                                    minHeight: '44px',
                                                    width: '100%',
                                                    textAlign: 'left',
                                                    padding: '10px 12px',
                                                    borderRadius: '8px',
                                                    border: `1px solid ${borderColor}`,
                                                    background: bg,
                                                    color: '#f1f5f9',
                                                    fontSize: '0.9rem',
                                                    cursor: isAnswered ? 'default' : 'pointer',
                                                    lineHeight: 1.35,
                                                }}
                                            >
                                                <strong>{String.fromCharCode(65 + optIdx)}.</strong>{' '}
                                                <TriviaCardText text={opt} cardStyle="pill" />
                                                {marker ? <span style={{ fontWeight: 700, marginLeft: '6px' }}>{marker}</span> : null}
                                            </button>
                                        );
                                    })}
                                </div>
                                {isAnswered ? (
                                    <div style={{ marginTop: '10px' }}>
                                        <p
                                            role="status"
                                            style={{
                                                margin: 0,
                                                fontSize: '0.88rem',
                                                color: selected === q.correctIndex ? '#86efac' : '#fca5a5',
                                                lineHeight: 1.5,
                                            }}
                                        >
                                            <strong>{selected === q.correctIndex ? 'Correct: ' : 'Not Quite: '}</strong>
                                            {q.explanation}
                                        </p>
                                        <TriviaFormulaPill question={q.question} explanation={q.explanation} category={topic.slug} />
                                    </div>
                                ) : null}
                            </section>
                        );
                    })}
                </div>

                <footer
                    style={{
                        marginTop: '16px',
                        paddingTop: '12px',
                        borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '10px',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                    }}
                >
                    <a
                        href={fullQuizUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                            minHeight: '44px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 14px',
                            borderRadius: '8px',
                            background: '#0284c7',
                            color: '#ffffff',
                            textDecoration: 'none',
                            fontWeight: 700,
                            fontSize: '0.88rem',
                        }}
                    >
                        Take All 5 Questions On Smarter.Poker
                    </a>
                    <a
                        href={nightlyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                            minHeight: '44px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            color: '#7dd3fc',
                            textDecoration: 'none',
                            fontWeight: 600,
                            fontSize: '0.85rem',
                        }}
                    >
                        Play 8 PM CT Nightly Trivia
                    </a>
                </footer>
            </main>
        </>
    );
}
