/**
 * Public SEO/AEO Poker Quiz Landing Page: /hub/trivia/quiz/[topic]
 *
 * Server-rendered interactive 5-question poker quiz preview with Schema.org
 * Quiz structured data, Vercel Edge CDN caching, and honest free-vs-paid
 * funnel links into Daily Trivia and the Nightly Trivia Tournament.
 * Zero DB writes, zero Diamond mutations.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import QuestionShow, { useQuestionRace } from '../../../../src/components/trivia/QuestionShow';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import NextStepSessionChain from '../../../../src/components/seo/NextStepSessionChain';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import TriviaFormulaPill from '../../../../src/components/trivia/TriviaFormulaPill';
import TriviaCardText from '../../../../src/components/trivia/TriviaCardText';
import TriviaUpcomingCountdownBanner from '../../../../src/components/trivia/TriviaUpcomingCountdownBanner';
import useTriviaPreferenceRuntime from '../../../../src/hooks/useTriviaPreferenceRuntime';
import { useAvatar } from '../../../../src/contexts/AvatarContext';
import { buildQuizSchema } from '../../../../src/lib/seo/quizStructuredData.mjs';
import { setPublicSeoHtmlCache } from '../../../../src/lib/seo/edgeCacheHeaders.mjs';
import { saveGuestQuizHandoff } from '../../../../src/lib/trivia/guestQuizHandoff.mjs';
import {
    cacheOfflineQuizTopic,
    readOfflineQuizTopic,
} from '../../../../src/lib/trivia/offlineQuizCache.mjs';
import {
    formatQuizTopicMarkdown,
    getPublicQuizTopic,
    listPublicQuizTopics,
} from '../../../../src/lib/trivia/publicQuizTopics.mjs';

export async function getServerSideProps({ params, query, req, res }) {
    const topic = getPublicQuizTopic(params?.topic);
    if (!topic) {
        return { notFound: true };
    }

    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdown =
        acceptHeader.includes('text/markdown') ||
        query?.format === 'md' ||
        String(req?.url || '').includes('format=md');
    if (isMarkdown) {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.setHeader('Vary', 'Accept');
        res.write(formatQuizTopicMarkdown(topic));
        res.end();
        return { props: {} };
    }

    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400, varyAccept: true, req });
    const allTopics = listPublicQuizTopics();
    const currentIdx = allTopics.findIndex((entry) => entry.slug === topic.slug);
    const orderedOthers = [
        ...allTopics.slice(currentIdx + 1),
        ...allTopics.slice(0, Math.max(0, currentIdx)),
    ];
    const nextTopics = orderedOthers.slice(0, 3).map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        eyebrow: entry.eyebrow,
        educationalLevel: entry.educationalLevel || 'Intermediate',
    }));
    const otherTopics = orderedOthers.map((entry) => ({ slug: entry.slug, title: entry.title }));
    const rawTarget = Number.parseInt(String(query?.targetScore ?? ''), 10);
    const targetScore = Number.isInteger(rawTarget) && rawTarget >= 1 && rawTarget <= topic.questions.length
        ? rawTarget
        : null;

    return {
        props: {
            topic,
            nextTopics,
            otherTopics,
            targetScore,
        },
    };
}

function escapeHtmlAttr(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export default function PublicPokerQuizTopicPage({ topic: serverTopic, nextTopics = [], otherTopics = [], targetScore = null }) {
    useTriviaPreferenceRuntime();
    const router = useRouter();
    const { user, loading: authLoading } = useAvatar();
    const [answers, setAnswers] = useState({});
    const [shareMessage, setShareMessage] = useState('');
    const [embedCopyState, setEmbedCopyState] = useState('idle');
    const [offlineFallbackTopic, setOfflineFallbackTopic] = useState(null);
    const [offlineReady, setOfflineReady] = useState(false);
    const [hydratedFromCache, setHydratedFromCache] = useState(false);
    const embedTimerRef = useRef(null);

    const routeSlug = typeof router.query?.topic === 'string' ? router.query.topic.trim().toLowerCase() : '';
    const hasServerDeck = Boolean(serverTopic?.slug && Array.isArray(serverTopic.questions) && serverTopic.questions.length > 0);
    const topic = hasServerDeck ? serverTopic : offlineFallbackTopic;

    useEffect(() => {
        setAnswers({});
        setShareMessage('');
        setEmbedCopyState('idle');
    }, [topic?.slug]);

    useEffect(() => {
        if (hasServerDeck) {
            const cachedOk = cacheOfflineQuizTopic(serverTopic);
            const verified = cachedOk || Boolean(readOfflineQuizTopic(serverTopic.slug)?.questions?.length);
            setOfflineFallbackTopic(null);
            setHydratedFromCache(false);
            setOfflineReady(verified);
            return;
        }
        const fallbackSlug = serverTopic?.slug || routeSlug;
        if (!fallbackSlug) return;
        const cached = readOfflineQuizTopic(fallbackSlug);
        if (cached && Array.isArray(cached.questions) && cached.questions.length > 0) {
            setOfflineFallbackTopic(cached);
            setHydratedFromCache(true);
            setOfflineReady(true);
        }
    }, [hasServerDeck, routeSlug, serverTopic]);

    const questionList = Array.isArray(topic?.questions) ? topic.questions : [];
    const [timed, setTimed] = useState(false);
    const current = questionList.find(q => answers[q.id] === undefined);
    const race = useQuestionRace({
        mode: 'preview', question: current, active: timed,
        onExpire: () => setAnswers(prev => prev[current.id] === undefined ? { ...prev, [current.id]: -1 } : prev),
    });
    useEffect(() => { setTimed(false); }, [topic?.slug]);
    useEffect(() => {
        if (timed && current) document.querySelector('[data-show]')?.scrollIntoView({ block: 'center' });
    }, [timed, current]);
    const answeredCountForHandoff = hasServerDeck
        ? topic.questions.filter((q) => answers[q.id] !== undefined).length
        : questionList.filter((q) => answers[q.id] !== undefined).length;
    const correctCountForHandoff = questionList.reduce(
        (acc, q) => (answers[q.id] === q.correctIndex ? acc + 1 : acc),
        0,
    );
    const quizCompletedForHandoff = questionList.length > 0 && answeredCountForHandoff === questionList.length;

    useEffect(() => {
        if (!quizCompletedForHandoff || !topic?.slug) return;
        saveGuestQuizHandoff({
            topicSlug: topic.slug,
            topicTitle: topic.title,
            score: correctCountForHandoff,
            total: questionList.length,
            source: 'seo_quiz',
        });
    }, [quizCompletedForHandoff, topic?.slug, topic?.title, correctCountForHandoff, questionList.length]);

    useEffect(() => () => {
        if (embedTimerRef.current) clearTimeout(embedTimerRef.current);
    }, []);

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
        educationalLevel: topic.educationalLevel || 'Intermediate',
        questions: schemaQuestions,
        trail: [
            ['Hub', '/hub'],
            ['Poker Trivia', '/hub/trivia'],
            ['Free Poker Quizzes', '/hub/trivia/quiz'],
            [topic.heading, `/hub/trivia/quiz/${topic.slug}`],
        ],
    });

    const answeredCount = topic.questions.filter((q) => answers[q.id] !== undefined).length;
    const correctCount = topic.questions.reduce(
        (acc, q) => (answers[q.id] === q.correctIndex ? acc + 1 : acc),
        0,
    );
    const allAnswered = answeredCount === topic.questions.length;

    const ogTitle = targetScore !== null
        ? `Can You Beat ${targetScore}/${topic.questions.length} On ${topic.title}?`
        : topic.title;
    const ogSubtitle = targetScore !== null
        ? 'Friend Score Challenge | Free 5-Question Poker Quiz'
        : 'Free 5-Question Interactive Preview';
    const ogImageUrl = `https://smarter.poker/api/og/tool-card?tool=trivia&badge=POKER+QUIZ&title=${encodeURIComponent(ogTitle)}&subtitle=${encodeURIComponent(ogSubtitle)}`;

    const handleChallengeFriend = async () => {
        const shareUrl = `https://smarter.poker/hub/trivia/quiz/${topic.slug}?targetScore=${correctCount}&ref=trivia_seo_quiz`;
        const text = `I Scored ${correctCount}/${topic.questions.length} On The ${topic.title} On Smarter.Poker. Can You Beat It? ${shareUrl}`;
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share({ title: topic.title, text, url: shareUrl });
                setShareMessage('Challenge Shared!');
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setShareMessage('Challenge Link Copied!');
                return;
            }
        } catch (_err) {
            // Fall through to gentle status hint
        }
        setShareMessage('Copy URL From Address Bar To Challenge A Friend');
    };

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
                className="smarterdesign"
                data-public-quiz-topic={topic.slug}
                style={{
                    minHeight: '100vh',
                    background: '#040d18',
                    color: '#f2f7ff',
                    padding: '24px 16px 12px',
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

                    <TriviaUpcomingCountdownBanner signedIn={Boolean(user?.id)} enabled={true} />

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
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>{topic.eyebrow}</div>
                            {offlineReady ? (
                                <span
                                    data-quiz-offline-ready="true"
                                    style={{
                                        padding: '2px 10px',
                                        borderRadius: 999,
                                        border: '1px solid #5b9dff',
                                        background: 'rgba(91, 157, 255, 0.12)',
                                        color: '#5b9dff',
                                        fontSize: 12,
                                        fontWeight: 700,
                                    }}
                                >
                                    {hydratedFromCache ? 'Offline Ready (Loaded From Cache)' : 'Offline Ready'}
                                </span>
                            ) : null}
                        </div>
                        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.2, color: '#f2f7ff' }}>{topic.heading}</h1>
                        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: '#bdd0e2' }}>{topic.description}</p>
                        {targetScore !== null ? (
                            <div
                                data-quiz-target-challenge="true"
                                style={{
                                    padding: '10px 12px',
                                    borderRadius: 8,
                                    background: '#050607',
                                    border: '1px solid #86daff',
                                    color: '#f2f7ff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                }}
                            >
                                Friend Score Challenge: Beat {targetScore} / {topic.questions.length} On This Quiz!
                            </div>
                        ) : null}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 13, color: '#86daff', alignItems: 'center' }}>
                            {!timed && !allAnswered && <button type="button" className="sd-button" onClick={() => setTimed(true)}>Play Timed Quiz</button>}
                            <span>Free Interactive Preview ({topic.questions.length} Questions)</span>
                            <span>|</span>
                            <span>Score: {correctCount} / {topic.questions.length}</span>
                            {answeredCount > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setAnswers({})}
                                    className="sd-button"
                                    style={{
                                        marginLeft: 'auto',
                                        minHeight: 44,
                                        padding: '6px 12px',
                                        borderRadius: 8,
                                        border: '1px solid #86daff',
                                        background: '#040d18',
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
                        <div
                            role="progressbar"
                            aria-label="Quiz Progress"
                            aria-valuemin={0}
                            aria-valuemax={topic.questions.length}
                            aria-valuenow={answeredCount}
                            style={{
                                width: '100%',
                                height: 8,
                                borderRadius: 999,
                                background: '#040d18',
                                border: '1px solid #243951',
                                overflow: 'hidden',
                            }}
                        >
                            <div
                                style={{
                                    width: `${Math.round((answeredCount / Math.max(1, topic.questions.length)) * 100)}%`,
                                    height: '100%',
                                    background: allAnswered ? '#5b9dff' : '#1981ec',
                                    borderRadius: 999,
                                }}
                            />
                        </div>
                    </header>

                    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {topic.questions.map((q, qIdx) => {
                            if (timed && current && current !== q) return null;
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
                                        {timed && current === q && <QuestionShow race={race} index={qIdx} total={questionList.length} />}
                                        {selected === -1 && 'Time Up · '}Question {qIdx + 1} Of {topic.questions.length}
                                    </div>
                                    <h2 style={{ margin: 0, fontSize: 17, lineHeight: 1.4, color: '#f2f7ff' }}>
                                        <TriviaCardText text={q.question} cardStyle="pill" />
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
                                                            ? 'rgba(91, 157, 255, 0.16)'
                                                            : showWrong
                                                                ? 'rgba(239, 68, 68, 0.16)'
                                                                : '#050607',
                                                        border: showRight
                                                            ? '1px solid #5b9dff'
                                                            : showWrong
                                                                ? '1px solid #ef4444'
                                                                : '1px solid #445e77',
                                                    }}
                                                >
                                                    <strong style={{ marginRight: 8, color: '#86daff' }}>
                                                        {String.fromCharCode(65 + optIdx)}.
                                                    </strong>
                                                    <TriviaCardText text={optionText} cardStyle="pill" />
                                                    {showRight ? <span style={{ marginLeft: 8, fontWeight: 700, color: '#5b9dff' }}>[Correct]</span> : null}
                                                    {showWrong ? <span style={{ marginLeft: 8, fontWeight: 700, color: '#ef4444' }}>[Miss]</span> : null}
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
                                                border: `1px solid ${isCorrect ? '#5b9dff' : '#ef4444'}`,
                                                fontSize: 13,
                                                lineHeight: 1.5,
                                                color: '#bdd0e2',
                                            }}
                                        >
                                            <strong style={{ color: isCorrect ? '#5b9dff' : '#ef4444', marginRight: 6 }}>
                                                {isCorrect ? 'Correct:' : 'Incorrect:'}
                                            </strong>
                                            <TriviaCardText text={q.explanation} cardStyle="pill" />
                                            <TriviaFormulaPill
                                                question={q.question}
                                                explanation={q.explanation}
                                                category={topic.slug}
                                            />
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
                            Play The Free Daily Poker Trivia Challenge Every Day, Or Enter The 1 PM Matinee & 8 PM Nightly CT Trivia Tournaments (First Tournament Free For New Accounts, Then 100 Diamonds Per Entry).
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            {allAnswered && !authLoading && !user?.id ? (
                                <Link
                                    href={`/auth/login?redirect=${encodeURIComponent(`/hub/trivia/daily?ref=trivia_seo_quiz&quizTopic=${encodeURIComponent(topic.slug)}&quizScore=${correctCount}&quizTotal=${topic.questions.length}`)}`}
                                    prefetch={false}
                                    data-guest-quiz-handoff-cta="true"
                                    style={{
                                        minHeight: 44,
                                        padding: '10px 16px',
                                        borderRadius: 8,
                                        background: '#0c4ea9',
                                        border: '1px solid #5b9dff',
                                        color: '#f2f7ff',
                                        fontWeight: 700,
                                        fontSize: 14,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    {`Save Your ${correctCount}/${topic.questions.length} Score & Start Your Daily Streak`}
                                </Link>
                            ) : null}
                            <Link
                                href="/hub/trivia/tournaments?ref=trivia_seo_quiz"
                                data-seo-quiz-cta="nightly"
                                style={{
                                    minHeight: 44,
                                    padding: '10px 16px',
                                    borderRadius: 8,
                                    background: '#0c4ea9',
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
                            {allAnswered ? (
                                <>
                                    <Link
                                        href="/hub/trivia/tournaments?tab=challenges&fromQuiz=1"
                                        prefetch={false}
                                        data-challenge-friend-cta="true"
                                        style={{
                                            minHeight: 44,
                                            padding: '10px 16px',
                                            borderRadius: 8,
                                            background: '#0c4ea9',
                                            border: '1px solid #5b9dff',
                                            color: '#f2f7ff',
                                            fontWeight: 700,
                                            fontSize: 14,
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                        }}
                                    >
                                        Challenge A Friend
                                    </Link>
                                    <button
                                        type="button"
                                        data-quiz-challenge-friend="true"
                                        onClick={handleChallengeFriend}
                                        style={{
                                            minHeight: 44,
                                            padding: '10px 16px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: '1px solid #5b9dff',
                                        color: '#5b9dff',
                                        fontWeight: 700,
                                        fontSize: 14,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {shareMessage || `Challenge A Friend To Beat ${correctCount}/${topic.questions.length}`}
                                </button>
                                </>
                            ) : null}
                            {topic.relatedTrainingHref ? (
                                <Link
                                    href={topic.relatedTrainingHref}
                                    prefetch={false}
                                    data-quiz-related-tool="true"
                                    style={{
                                        minHeight: 44,
                                        padding: '10px 16px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: '1px solid #445e77',
                                        color: '#86daff',
                                        fontWeight: 700,
                                        fontSize: 14,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    Practice With Interactive Tool
                                </Link>
                            ) : null}
                        </div>
                    </section>

                    {(() => {
                        const embedSnippet = `<iframe src="https://smarter.poker/embed/trivia-quiz/${topic.slug}" title="${escapeHtmlAttr(topic.title)}" width="100%" height="620" style="border:0;border-radius:12px;" loading="lazy"></iframe>`;
                        const handleCopyEmbed = async () => {
                            try {
                                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                    await navigator.clipboard.writeText(embedSnippet);
                                    setEmbedCopyState('copied');
                                } else {
                                    setEmbedCopyState('failed');
                                }
                            } catch {
                                setEmbedCopyState('failed');
                            }
                            if (embedTimerRef.current) clearTimeout(embedTimerRef.current);
                            embedTimerRef.current = setTimeout(() => {
                                embedTimerRef.current = null;
                                setEmbedCopyState('idle');
                            }, 2500);
                        };
                        return (
                            <section
                                className="sd-panel"
                                aria-label="Embed This Poker Quiz"
                                data-embed-quiz-panel="true"
                                style={{
                                    padding: 18,
                                    borderRadius: 12,
                                    background: '#0a1829',
                                    border: '1px solid #445e77',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 10,
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                    <div>
                                        <h2 style={{ margin: 0, fontSize: 17, color: '#f2f7ff' }}>Embed This Quiz On Your Site Or Newsletter</h2>
                                        <p style={{ margin: '4px 0 0', fontSize: 13, color: '#bdd0e2' }}>
                                            Drop A Lightweight 3-Question Interactive Preview Onto Any Poker Blog, Substack, Or Coaching Page.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        data-copy-embed-snippet="true"
                                        onClick={() => void handleCopyEmbed()}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 14px',
                                            borderRadius: 8,
                                            border: embedCopyState === 'copied' ? '1px solid #5b9dff' : '1px solid #86daff',
                                            background: '#040d18',
                                            color: embedCopyState === 'copied' ? '#5b9dff' : '#86daff',
                                            fontSize: 13,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {embedCopyState === 'copied' ? 'Embed Code Copied' : 'Copy Embed Code'}
                                    </button>
                                </div>
                                {embedCopyState !== 'idle' ? (
                                    <p
                                        role="status"
                                        aria-live="polite"
                                        style={{ margin: 0, fontSize: 12, fontWeight: 700, color: embedCopyState === 'copied' ? '#5b9dff' : '#ff5b6e' }}
                                    >
                                        {embedCopyState === 'copied'
                                            ? 'Embed Code Copied To Your Clipboard.'
                                            : 'Clipboard Unavailable. Select And Copy The Code Snippet Below.'}
                                    </p>
                                ) : null}
                                <code
                                    style={{
                                        display: 'block',
                                        padding: '10px 12px',
                                        borderRadius: 8,
                                        background: '#040d18',
                                        border: '1px solid #243951',
                                        color: '#bdd0e2',
                                        fontSize: 12,
                                        overflowX: 'auto',
                                        whiteSpace: 'pre-wrap',
                                        wordBreak: 'break-all',
                                    }}
                                >
                                    {embedSnippet}
                                </code>
                            </section>
                        );
                    })()}

                    {nextTopics.length > 0 ? (
                        <section
                            aria-label="Continue With Next Quiz"
                            data-quiz-next-recommended="true"
                            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                        >
                            <h2 style={{ margin: 0, fontSize: 18, color: '#f2f7ff' }}>Continue With Next Quiz</h2>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                                {nextTopics.map((entry) => (
                                    <Link
                                        key={entry.slug}
                                        href={`/hub/trivia/quiz/${entry.slug}`}
                                        prefetch={false}
                                        style={{
                                            minHeight: 44,
                                            padding: '14px 16px',
                                            borderRadius: 10,
                                            background: '#0a1829',
                                            border: '1px solid #86daff',
                                            color: '#f2f7ff',
                                            textDecoration: 'none',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 6,
                                        }}
                                    >
                                        <span style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>
                                            {entry.educationalLevel} | 5 Questions
                                        </span>
                                        <span style={{ fontSize: 15, fontWeight: 700, color: '#f2f7ff' }}>
                                            {entry.title}
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    {otherTopics.length > 0 ? (
                        <section aria-label="More Poker Quizzes" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <h2 style={{ margin: 0, fontSize: 16, color: '#bdd0e2' }}>More Poker Quizzes</h2>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                                {otherTopics.map((entry) => (
                                    <Link
                                        key={entry.slug}
                                        href={`/hub/trivia/quiz/${entry.slug}`}
                                        prefetch={false}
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
                    <NextStepSessionChain
                        heading="Keep Testing Your Poker IQ On Smarter.Poker"
                        steps={[
                            { href: '/hub/trivia/quiz', label: 'All Free Poker Quizzes' },
                            { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
                            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
                            { href: '/auth/signup?redirect=/hub/trivia/quiz&src=session-chain', label: 'Free Account + 500 Diamonds' },
                        ]}
                    />
                </div>
            </main>
        </>
    );
}
