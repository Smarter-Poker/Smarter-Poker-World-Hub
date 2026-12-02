/**
 * Public SEO/AEO Poker Quiz Landing Page: /hub/trivia/quiz/[topic]
 *
 * Server-rendered interactive 5-question poker quiz preview with Schema.org
 * Quiz structured data, Vercel Edge CDN caching, and honest free-vs-paid
 * funnel links into Daily Trivia and the Nightly Trivia Tournament.
 * Zero DB writes, zero Diamond mutations.
 */
import { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import { buildQuizSchema } from '../../../../src/lib/seo/quizStructuredData.mjs';
import { setPublicSeoHtmlCache } from '../../../../src/lib/seo/edgeCacheHeaders.mjs';
import {
    getPublicQuizTopic,
    listPublicQuizTopics,
} from '../../../../src/lib/trivia/publicQuizTopics.mjs';

export async function getServerSideProps({ params, res }) {
    const topic = getPublicQuizTopic(params?.topic);
    if (!topic) {
        return { notFound: true };
    }
    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400, varyAccept: false });
    const otherTopics = listPublicQuizTopics()
        .filter((entry) => entry.slug !== topic.slug)
        .map((entry) => ({ slug: entry.slug, title: entry.title }));
    return {
        props: {
            topic,
            otherTopics,
        },
    };
}

export default function PublicPokerQuizTopicPage({ topic, otherTopics = [] }) {
    const [answers, setAnswers] = useState({});

    if (!topic) return null;

    const schemaQuestions = topic.questions.map((q) => ({
        question: q.question,
        answers: q.options.map((text, idx) => ({
            text,
            isCorrect: idx === q.correctIndex,
        })),
        explanation: q.explanation,
    }));

    const quizJsonLd = buildQuizSchema({
        path: `/hub/trivia/quiz/${topic.slug}`,
        name: topic.heading,
        description: topic.description,
        questions: schemaQuestions,
        trail: [
            ['Hub', '/hub'],
            ['Poker Trivia', '/hub/trivia'],
            [topic.heading, `/hub/trivia/quiz/${topic.slug}`],
        ],
    });

    const answeredCount = Object.keys(answers).length;
    const correctCount = topic.questions.reduce(
        (acc, q) => (answers[q.id] === q.correctIndex ? acc + 1 : acc),
        0,
    );
    const allAnswered = answeredCount === topic.questions.length;

    const ogImageUrl = `https://smarter.poker/api/og/tool-card?tool=trivia&badge=POKER+QUIZ&title=${encodeURIComponent(topic.title)}&subtitle=${encodeURIComponent('Free 5-Question Interactive Preview')}`;

    return (
        <>
            <SEOHead
                title={topic.title}
                description={topic.description}
                canonical={`/hub/trivia/quiz/${topic.slug}`}
                ogImage={ogImageUrl}
                jsonLd={quizJsonLd}
            />
            <UniversalHeader pageDepth={2} />
            <main
                data-public-quiz-topic={topic.slug}
                style={{
                    minHeight: '100vh',
                    background: '#040d18',
                    color: '#f2f7ff',
                    padding: '24px 16px 120px',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
            >
                <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <nav aria-label="Breadcrumb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, color: '#bdd0e2' }}>
                        <Link href="/hub" style={{ color: '#86daff', textDecoration: 'none' }}>Hub</Link>
                        <span>/</span>
                        <Link href="/hub/trivia" style={{ color: '#86daff', textDecoration: 'none' }}>Poker Trivia</Link>
                        <span>/</span>
                        <Link href="/hub/trivia/quiz" style={{ color: '#86daff', textDecoration: 'none' }}>Free Poker Quizzes</Link>
                        <span>/</span>
                        <span style={{ color: '#f2f7ff' }}>{topic.heading}</span>
                    </nav>

                    <header
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                        }}
                    >
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>{topic.eyebrow}</div>
                        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.2, color: '#f2f7ff' }}>{topic.heading}</h1>
                        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: '#bdd0e2' }}>{topic.description}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 13, color: '#86daff' }}>
                            <span>Free Interactive Preview (5 Questions)</span>
                            <span>|</span>
                            <span>Score: {correctCount} / {topic.questions.length}</span>
                            {answeredCount > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setAnswers({})}
                                    style={{
                                        marginLeft: 'auto',
                                        minHeight: 44,
                                        padding: '6px 12px',
                                        borderRadius: 8,
                                        border: '1px solid #86daff',
                                        background: '#050607',
                                        color: '#f2f7ff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Reset Quiz
                                </button>
                            ) : null}
                        </div>
                    </header>

                    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {topic.questions.map((q, qIdx) => {
                            const selected = answers[q.id];
                            const hasAnswered = selected !== undefined;
                            const isCorrect = selected === q.correctIndex;
                            return (
                                <li
                                    key={q.id}
                                    data-quiz-question={q.id}
                                    style={{
                                        padding: 18,
                                        borderRadius: 12,
                                        background: '#0a1829',
                                        border: '1px solid #445e77',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 12,
                                    }}
                                >
                                    <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>
                                        Question {qIdx + 1} Of {topic.questions.length}
                                    </div>
                                    <h2 style={{ margin: 0, fontSize: 17, lineHeight: 1.4, color: '#f2f7ff' }}>
                                        {q.question}
                                    </h2>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {q.options.map((optionText, optIdx) => {
                                            const picked = selected === optIdx;
                                            const showRight = hasAnswered && optIdx === q.correctIndex;
                                            const showWrong = hasAnswered && picked && !showRight;
                                            return (
                                                <button
                                                    key={`${q.id}-${optIdx}`}
                                                    type="button"
                                                    data-quiz-option={`${q.id}-${optIdx}`}
                                                    disabled={hasAnswered}
                                                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                                    style={{
                                                        minHeight: 44,
                                                        padding: '10px 14px',
                                                        borderRadius: 8,
                                                        textAlign: 'left',
                                                        fontSize: 14,
                                                        lineHeight: 1.4,
                                                        cursor: hasAnswered ? 'default' : 'pointer',
                                                        color: '#f2f7ff',
                                                        background: showRight
                                                            ? 'rgba(74, 222, 128, 0.16)'
                                                            : showWrong
                                                                ? 'rgba(239, 68, 68, 0.16)'
                                                                : '#050607',
                                                        border: showRight
                                                            ? '1px solid #4ade80'
                                                            : showWrong
                                                                ? '1px solid #ef4444'
                                                                : '1px solid #445e77',
                                                    }}
                                                >
                                                    <strong style={{ marginRight: 8, color: '#86daff' }}>
                                                        {String.fromCharCode(65 + optIdx)}.
                                                    </strong>
                                                    {optionText}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {hasAnswered ? (
                                        <div
                                            role="status"
                                            data-quiz-explanation={q.id}
                                            style={{
                                                padding: '10px 12px',
                                                borderRadius: 8,
                                                background: '#050607',
                                                border: `1px solid ${isCorrect ? '#4ade80' : '#ef4444'}`,
                                                fontSize: 13,
                                                lineHeight: 1.5,
                                                color: '#bdd0e2',
                                            }}
                                        >
                                            <strong style={{ color: isCorrect ? '#4ade80' : '#ef4444', marginRight: 6 }}>
                                                {isCorrect ? 'Correct:' : 'Incorrect:'}
                                            </strong>
                                            {q.explanation}
                                        </div>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ol>

                    <section
                        aria-label="Play Live Poker Trivia"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #86daff',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}
                    >
                        <h2 style={{ margin: 0, fontSize: 20, color: '#f2f7ff' }}>
                            {allAnswered
                                ? `Preview Complete: ${correctCount} Of ${topic.questions.length} Correct`
                                : 'Ready For The Full Poker Trivia Arena?'}
                        </h2>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#bdd0e2' }}>
                            Play The Free Daily Poker Trivia Challenge Every Day, Or Enter The 8 PM CT Nightly Trivia Tournament (First Nightly Free For New Accounts, Then 100 Diamonds Per Entry).
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            <Link
                                href="/hub/trivia/tournaments?ref=trivia_seo_quiz"
                                data-seo-quiz-cta="nightly"
                                style={{
                                    minHeight: 44,
                                    padding: '10px 16px',
                                    borderRadius: 8,
                                    background: '#0c55c0',
                                    border: '1px solid #86daff',
                                    color: '#f2f7ff',
                                    fontWeight: 700,
                                    fontSize: 14,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Enter Nightly Trivia Tournament
                            </Link>
                            <Link
                                href="/hub/trivia/daily?ref=trivia_seo_quiz"
                                data-seo-quiz-cta="daily"
                                style={{
                                    minHeight: 44,
                                    padding: '10px 16px',
                                    borderRadius: 8,
                                    background: '#050607',
                                    border: '1px solid #86daff',
                                    color: '#86daff',
                                    fontWeight: 700,
                                    fontSize: 14,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Play Free Daily Trivia
                            </Link>
                            <Link
                                href="/hub/trivia?ref=trivia_seo_quiz"
                                data-seo-quiz-cta="lobby"
                                style={{
                                    minHeight: 44,
                                    padding: '10px 16px',
                                    borderRadius: 8,
                                    background: '#050607',
                                    border: '1px solid #445e77',
                                    color: '#f2f7ff',
                                    fontWeight: 700,
                                    fontSize: 14,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Open Trivia Lobby
                            </Link>
                        </div>
                    </section>

                    {otherTopics.length > 0 ? (
                        <section aria-label="More Poker Quizzes" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <h2 style={{ margin: 0, fontSize: 16, color: '#bdd0e2' }}>More Poker Quizzes</h2>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                                {otherTopics.map((entry) => (
                                    <Link
                                        key={entry.slug}
                                        href={`/hub/trivia/quiz/${entry.slug}`}
                                        style={{
                                            minHeight: 44,
                                            padding: '10px 14px',
                                            borderRadius: 8,
                                            background: '#0a1829',
                                            border: '1px solid #445e77',
                                            color: '#86daff',
                                            fontSize: 14,
                                            fontWeight: 600,
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                        }}
                                    >
                                        {entry.title}
                                    </Link>
                                ))}
                            </div>
                        </section>
                    ) : null}
                </div>
            </main>
        </>
    );
}
