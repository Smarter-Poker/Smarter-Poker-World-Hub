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
import useTriviaPreferenceRuntime from '../../../src/hooks/useTriviaPreferenceRuntime';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import { saveGuestQuizHandoff } from '../../../src/lib/trivia/guestQuizHandoff.mjs';
import { cacheOfflineQuizTopic } from '../../../src/lib/trivia/offlineQuizCache.mjs';
import { getPublicQuizTopic } from '../../../src/lib/trivia/publicQuizTopics.mjs';

const EMBED_QUESTION_COUNT = 3;

export async function getServerSideProps({ params, res }) {
    const topic = getPublicQuizTopic(params?.topic);
    if (!topic) {
        return { notFound: true };
    }
    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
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
    useTriviaPreferenceRuntime();
    const [answers, setAnswers] = useState({});
    const [activeIndex, setActiveIndex] = useState(0);

    useEffect(() => {
        setAnswers({});
        setActiveIndex(0);
    }, [topic?.slug]);

    useEffect(() => {
        if (topic?.slug) {
            cacheOfflineQuizTopic(topic);
        }
    }, [topic]);

    const questionList = Array.isArray(topic?.questions) ? topic.questions : [];
    const answeredForHandoff = questionList.filter((q) => Object.prototype.hasOwnProperty.call(answers, q.id)).length;
    const correctForHandoff = questionList.reduce(
        (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
        0,
    );
    const completedForHandoff = questionList.length > 0 && answeredForHandoff === questionList.length;

    useEffect(() => {
        if (!completedForHandoff || !topic?.slug) return;
        saveGuestQuizHandoff({
            topicSlug: topic.slug,
            topicTitle: topic.title,
            score: correctForHandoff,
            total: questionList.length,
            source: 'embed_quiz',
        });
    }, [completedForHandoff, topic?.slug, topic?.title, correctForHandoff, questionList.length]);

    if (!topic) return null;

    const questions = Array.isArray(topic.questions) ? topic.questions : [];
    const total = questions.length;
    const safeIndex = Math.max(0, Math.min(Math.max(0, total - 1), activeIndex));
    const activeQuestion = questions[safeIndex] || null;
    const answeredCount = questions.filter((q) => Object.prototype.hasOwnProperty.call(answers, q.id)).length;
    const correctCount = questions.reduce(
        (sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
        0,
    );
    const allAnswered = total > 0 && answeredCount === total;
    const fullQuizUrl = `https://smarter.poker/hub/trivia/quiz/${topic.slug}?ref=trivia_embed`;
    const nightlyUrl = 'https://smarter.poker/hub/trivia/tournaments?ref=trivia_embed';
    const dailyHandoffRedirect = `/hub/trivia/daily?ref=trivia_embed&quizTopic=${encodeURIComponent(topic.slug)}&quizScore=${correctCount}&quizTotal=${total}`;
    const guestSignupUrl = `https://smarter.poker/auth/login?redirect=${encodeURIComponent(dailyHandoffRedirect)}&quizTopic=${encodeURIComponent(topic.slug)}&quizScore=${correctCount}&quizTotal=${total}`;

    const selected = activeQuestion ? answers[activeQuestion.id] : undefined;
    const isAnswered = selected !== undefined;

    return (
        <>
            <Head>
                <title>{`${topic.title} | Smarter.Poker Quiz Widget`}</title>
                <meta name="robots" content="noindex, follow" />
            </Head>
            <main
                className="smarterdesign"
                data-trivia-embed-widget="true"
                data-embed-topic={topic.slug}
                style={{
                    minHeight: '100vh',
                    background: '#040d18',
                    color: '#f2f7ff',
                    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                    padding: '14px 16px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                }}
            >
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff', letterSpacing: '0.04em' }}>
                            Smarter.Poker Mini Quiz ({topic.educationalLevel})
                        </div>
                        <h1 style={{ margin: '3px 0 0', fontSize: '1.1rem', lineHeight: 1.25, color: '#f2f7ff' }}>
                            {topic.heading}
                        </h1>
                    </div>
                    <div
                        data-embed-score-pill="true"
                        role="status"
                        aria-live="polite"
                        style={{
                            padding: '6px 12px',
                            borderRadius: '999px',
                            border: '1px solid #445e77',
                            background: '#0a1829',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            color: allAnswered ? '#4ade80' : '#86daff',
                        }}
                    >
                        {answeredCount}/{total} Answered ({correctCount} Right)
                    </div>
                </header>

                <div
                    role="progressbar"
                    aria-label="Mini Quiz Progress"
                    aria-valuemin={0}
                    aria-valuemax={total}
                    aria-valuenow={answeredCount}
                    style={{
                        width: '100%',
                        height: '6px',
                        borderRadius: '999px',
                        background: '#0a1829',
                        border: '1px solid #243951',
                        overflow: 'hidden',
                    }}
                >
                    <div
                        style={{
                            width: `${Math.round((answeredCount / Math.max(1, total)) * 100)}%`,
                            height: '100%',
                            background: allAnswered ? '#4ade80' : '#1981ec',
                            borderRadius: '999px',
                        }}
                    />
                </div>

                {activeQuestion ? (
                    <section
                        key={activeQuestion.id}
                        className="sd-panel"
                        style={{
                            borderRadius: '12px',
                            border: '1px solid #445e77',
                            background: '#0a1829',
                            padding: '14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                        }}
                    >
                        <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>
                            Question {safeIndex + 1} Of {total}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.96rem', fontWeight: 600, color: '#f2f7ff', lineHeight: 1.45 }}>
                            <TriviaCardText text={activeQuestion.question} cardStyle="pill" />
                        </p>
                        <div style={{ display: 'grid', gap: '8px' }}>
                            {activeQuestion.options.map((opt, optIdx) => {
                                const isPicked = selected === optIdx;
                                const isCorrect = optIdx === activeQuestion.correctIndex;
                                let borderColor = '#445e77';
                                let bg = '#040d18';
                                let marker = '';
                                if (isAnswered) {
                                    if (isCorrect) {
                                        borderColor = '#4ade80';
                                        bg = 'rgba(74, 222, 128, 0.14)';
                                        marker = ' [Correct]';
                                    } else if (isPicked) {
                                        borderColor = '#ff5b6e';
                                        bg = 'rgba(239, 68, 68, 0.16)';
                                        marker = ' [Miss]';
                                    }
                                }
                                return (
                                    <button
                                        key={`${activeQuestion.id}-${optIdx}`}
                                        type="button"
                                        disabled={isAnswered}
                                        onClick={() => setAnswers((prev) => ({ ...prev, [activeQuestion.id]: optIdx }))}
                                        style={{
                                            minHeight: '44px',
                                            width: '100%',
                                            textAlign: 'left',
                                            padding: '10px 12px',
                                            borderRadius: '8px',
                                            border: `1px solid ${borderColor}`,
                                            background: bg,
                                            color: '#f2f7ff',
                                            fontSize: '0.9rem',
                                            cursor: isAnswered ? 'default' : 'pointer',
                                            lineHeight: 1.35,
                                        }}
                                    >
                                        <strong style={{ color: '#86daff' }}>{String.fromCharCode(65 + optIdx)}.</strong>{' '}
                                        <TriviaCardText text={opt} cardStyle="pill" />
                                        {marker ? (
                                            <span style={{ fontWeight: 700, marginLeft: '6px', color: isCorrect ? '#4ade80' : '#ff5b6e' }}>
                                                {marker}
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })}
                        </div>
                        {isAnswered ? (
                            <div style={{ marginTop: '2px' }}>
                                <p
                                    role="status"
                                    aria-live="polite"
                                    style={{
                                        margin: 0,
                                        fontSize: '0.88rem',
                                        color: selected === activeQuestion.correctIndex ? '#4ade80' : '#ff5b6e',
                                        lineHeight: 1.5,
                                    }}
                                >
                                    <strong>{selected === activeQuestion.correctIndex ? 'Correct: ' : 'Not Quite: '}</strong>
                                    <span style={{ color: '#bdd0e2' }}>
                                        <TriviaCardText text={activeQuestion.explanation} cardStyle="pill" />
                                    </span>
                                </p>
                                <TriviaFormulaPill
                                    question={activeQuestion.question}
                                    explanation={activeQuestion.explanation}
                                    category={topic.slug}
                                />
                            </div>
                        ) : null}
                    </section>
                ) : null}

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div role="group" aria-label="Mini Quiz Questions" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {questions.map((q, idx) => {
                            const ans = answers[q.id];
                            const done = ans !== undefined;
                            const right = ans === q.correctIndex;
                            const isCurrent = idx === safeIndex;
                            return (
                                <button
                                    key={q.id}
                                    type="button"
                                    aria-current={isCurrent ? 'step' : undefined}
                                    onClick={() => setActiveIndex(idx)}
                                    style={{
                                        minHeight: '44px',
                                        minWidth: '48px',
                                        padding: '0 12px',
                                        borderRadius: '8px',
                                        border: isCurrent
                                            ? '1px solid #86daff'
                                            : done
                                                ? `1px solid ${right ? '#4ade80' : '#ff5b6e'}`
                                                : '1px solid #445e77',
                                        background: isCurrent ? '#0c4ea9' : '#0a1829',
                                        color: '#f2f7ff',
                                        fontSize: '12.5px',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {`Q${idx + 1}${done ? (right ? ' [Ok]' : ' [X]') : ''}`}
                                </button>
                            );
                        })}
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {safeIndex + 1 < total ? (
                            <button
                                type="button"
                                className="sd-button sd-primary"
                                onClick={() => setActiveIndex((prev) => Math.min(total - 1, prev + 1))}
                                style={{
                                    minHeight: '44px',
                                    padding: '0 14px',
                                    borderRadius: '8px',
                                    border: '1px solid #86daff',
                                    background: '#0c4ea9',
                                    color: '#f2f7ff',
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Next Question
                            </button>
                        ) : null}
                        {answeredCount > 0 ? (
                            <button
                                type="button"
                                className="sd-button"
                                onClick={() => {
                                    setAnswers({});
                                    setActiveIndex(0);
                                }}
                                style={{
                                    minHeight: '44px',
                                    padding: '0 12px',
                                    borderRadius: '8px',
                                    border: '1px solid #445e77',
                                    background: '#0a1829',
                                    color: '#bdd0e2',
                                    fontSize: '13px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Try Again
                            </button>
                        ) : null}
                    </div>
                </div>

                {allAnswered ? (
                    <div
                        role="status"
                        aria-live="polite"
                        style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: '1px solid #4ade80',
                            background: 'rgba(74, 222, 128, 0.12)',
                            color: '#f2f7ff',
                            fontSize: '13px',
                            fontWeight: 700,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                        }}
                    >
                        <span>
                            {correctCount === total
                                ? `Perfect ${correctCount}/${total}! Ready For All 5 Questions And The 1 PM Matinee & 8 PM Nightly CT.`
                                : `Mini Quiz Complete: ${correctCount}/${total} Correct. Take The Full 5-Question Quiz Below.`}
                        </span>
                        <a
                            href={guestSignupUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-guest-quiz-handoff-cta="true"
                            style={{
                                color: '#86daff',
                                textDecoration: 'underline',
                                fontSize: '13px',
                                fontWeight: 700,
                            }}
                        >
                            {`Save Your ${correctCount}/${total} Score & Start Your Daily Streak`}
                        </a>
                    </div>
                ) : null}

                <footer
                    style={{
                        marginTop: 'auto',
                        paddingTop: '10px',
                        borderTop: '1px solid #243951',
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
                        className="sd-button sd-primary"
                        style={{
                            minHeight: '44px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 14px',
                            borderRadius: '8px',
                            background: '#0c4ea9',
                            border: '1px solid #86daff',
                            color: '#f2f7ff',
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
                        className="sd-button"
                        style={{
                            minHeight: '44px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 12px',
                            borderRadius: '8px',
                            border: '1px solid #445e77',
                            background: '#0a1829',
                            color: '#86daff',
                            textDecoration: 'none',
                            fontWeight: 600,
                            fontSize: '0.85rem',
                        }}
                    >
                        Play 1 PM Matinee &amp; 8 PM Nightly CT Trivia
                    </a>
                </footer>
            </main>
        </>
    );
}
