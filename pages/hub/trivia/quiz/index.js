/**
 * Public SEO/AEO Poker Quiz Library Directory: /hub/trivia/quiz
 *
 * Server-rendered, Vercel Edge-cached directory listing all curated free
 * interactive poker quiz topics with CollectionPage + ItemList Schema.org
 * structured data, level filters, and honest free-vs-paid Trivia funnel links.
 * Zero DB writes, zero Diamond mutations.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import NextStepSessionChain from '../../../../src/components/seo/NextStepSessionChain';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import TriviaCardText from '../../../../src/components/trivia/TriviaCardText';
import { setPublicSeoHtmlCache } from '../../../../src/lib/seo/edgeCacheHeaders.mjs';
import { saveGuestQuizHandoff } from '../../../../src/lib/trivia/guestQuizHandoff.mjs';
import {
    listCachedOfflineQuizSlugs,
    readOfflineQuizTopic,
    syncAllStaticQuizTopicsOffline,
} from '../../../../src/lib/trivia/offlineQuizCache.mjs';
import {
    formatQuizLibraryMarkdown,
    listPublicQuizTopics,
} from '../../../../src/lib/trivia/publicQuizTopics.mjs';

const LEVEL_FILTERS = ['All Levels', 'Beginner', 'Intermediate', 'Advanced'];

export async function getServerSideProps({ req, query, res }) {
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdown =
        acceptHeader.includes('text/markdown') ||
        query?.format === 'md' ||
        String(req?.url || '').includes('format=md');
    const allTopics = listPublicQuizTopics();

    if (isMarkdown) {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.setHeader('Vary', 'Accept');
        res.write(formatQuizLibraryMarkdown(allTopics));
        res.end();
        return { props: {} };
    }

    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400, varyAccept: true, req });
    const topics = allTopics.map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        heading: entry.heading,
        eyebrow: entry.eyebrow,
        description: entry.description,
        educationalLevel: entry.educationalLevel || 'Intermediate',
        questionCount: Array.isArray(entry.questions) ? entry.questions.length : 5,
    }));
    return {
        props: {
            topics,
        },
    };
}

export default function PublicPokerQuizIndexPage({ topics = [] }) {
    const router = useRouter();
    const [selectedLevel, setSelectedLevel] = useState('All Levels');
    const [searchQuery, setSearchQuery] = useState('');
    const [cachedPlayableSlugs, setCachedPlayableSlugs] = useState(() => new Set());
    const [savingAllOffline, setSavingAllOffline] = useState(false);
    const [offlineStatusMsg, setOfflineStatusMsg] = useState('');
    const [isOffline, setIsOffline] = useState(false);
    const [offlineRunnerTopic, setOfflineRunnerTopic] = useState(null);
    const [offlineRunnerAnswers, setOfflineRunnerAnswers] = useState({});

    const requiredCountBySlug = useMemo(() => {
        const map = new Map();
        for (const entry of topics) {
            if (entry?.slug) {
                map.set(entry.slug, Math.max(1, Number(entry.questionCount) || 5));
            }
        }
        return map;
    }, [topics]);

    const refreshOfflinePlayableSlugs = useCallback(() => {
        const slugs = listCachedOfflineQuizSlugs();
        const playable = new Set();
        for (const slug of slugs) {
            const cached = readOfflineQuizTopic(slug);
            const minRequired = requiredCountBySlug.get(slug) || 5;
            if (Array.isArray(cached?.questions) && cached.questions.length >= minRequired) {
                playable.add(slug);
            }
        }
        setCachedPlayableSlugs(playable);
        return playable;
    }, [requiredCountBySlug]);

    useEffect(() => {
        refreshOfflinePlayableSlugs();
    }, [refreshOfflinePlayableSlugs]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncOnline = () => setIsOffline(window.navigator.onLine === false);
        syncOnline();
        window.addEventListener('online', syncOnline);
        window.addEventListener('offline', syncOnline);
        return () => {
            window.removeEventListener('online', syncOnline);
            window.removeEventListener('offline', syncOnline);
        };
    }, []);

    useEffect(() => {
        if (!offlineRunnerTopic || typeof window === 'undefined') return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOfflineRunnerTopic(null);
                setOfflineRunnerAnswers({});
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [offlineRunnerTopic]);

    const openOfflineRunner = useCallback((slug) => {
        if (!slug) return false;
        const cached = readOfflineQuizTopic(slug);
        if (!cached || !Array.isArray(cached.questions) || cached.questions.length === 0) {
            return false;
        }
        setOfflineRunnerTopic(cached);
        setOfflineRunnerAnswers({});
        return true;
    }, []);

    const handleOfflineAnswer = useCallback((questionId, optIdx) => {
        setOfflineRunnerAnswers((prev) => {
            if (prev[questionId] !== undefined) return prev;
            const next = { ...prev, [questionId]: optIdx };
            if (offlineRunnerTopic?.slug && Array.isArray(offlineRunnerTopic.questions)) {
                const answeredNow = offlineRunnerTopic.questions.filter((q) => next[q.id] !== undefined).length;
                if (answeredNow === offlineRunnerTopic.questions.length) {
                    const correctNow = offlineRunnerTopic.questions.reduce(
                        (acc, q) => (next[q.id] === q.correctIndex ? acc + 1 : acc),
                        0,
                    );
                    saveGuestQuizHandoff({
                        topicSlug: offlineRunnerTopic.slug,
                        topicTitle: offlineRunnerTopic.title || offlineRunnerTopic.heading,
                        score: correctNow,
                        total: offlineRunnerTopic.questions.length,
                        source: 'offline_quiz',
                    });
                }
            }
            return next;
        });
    }, [offlineRunnerTopic]);

    const handleSaveAllOffline = useCallback(async () => {
        if (savingAllOffline) return;
        setSavingAllOffline(true);
        setOfflineStatusMsg('');
        try {
            const mod = await import('../../../../src/lib/trivia/publicQuizTopics.mjs');
            const fullTopics = typeof mod?.listPublicQuizTopics === 'function'
                ? mod.listPublicQuizTopics()
                : [];
            const playableTopics = fullTopics.filter(
                (entry) => entry?.slug && Array.isArray(entry.questions) && entry.questions.length > 0,
            );
            const result = syncAllStaticQuizTopicsOffline(playableTopics);
            const updated = refreshOfflinePlayableSlugs();
            // Warm browser Cache Storage so /hub/trivia/quiz & saved topic HTML can also reopen offline.
            if (typeof window !== 'undefined' && 'caches' in window) {
                try {
                    const cache = await window.caches.open('trivia-quiz-offline-v1');
                    await cache.add('/hub/trivia/quiz').catch(() => null);
                    const topicUrls = playableTopics.slice(0, 32).map((entry) => `/hub/trivia/quiz/${entry.slug}`);
                    for (let i = 0; i < topicUrls.length; i += 4) {
                        await Promise.allSettled(
                            topicUrls.slice(i, i + 4).map((url) => cache.add(url)),
                        );
                    }
                } catch {
                    // Cache Storage warming is best-effort; localStorage decks remain immediately playable.
                }
            }
            if (result.synced > 0 && updated.size >= topics.length && topics.length > 0) {
                setOfflineStatusMsg(`Saved All ${updated.size} Quizzes For Full Offline Play.`);
            } else if (updated.size > 0) {
                setOfflineStatusMsg(`Saved ${updated.size} Of ${topics.length} Quizzes For Offline Play.`);
            } else {
                setOfflineStatusMsg('Offline Storage Is Unavailable In This Browser Mode.');
            }
        } catch {
            setOfflineStatusMsg('Could Not Save Offline Quiz Bundle Right Now.');
        } finally {
            setSavingAllOffline(false);
        }
    }, [refreshOfflinePlayableSlugs, savingAllOffline, topics.length]);

    const savedOfflineCount = useMemo(
        () => topics.filter((entry) => cachedPlayableSlugs.has(entry.slug)).length,
        [cachedPlayableSlugs, topics],
    );
    const allSavedOffline = topics.length > 0 && savedOfflineCount >= topics.length;

    const filteredTopics = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return topics.filter((t) => {
            if (selectedLevel !== 'All Levels' && t.educationalLevel !== selectedLevel) return false;
            if (!needle) return true;
            return `${t.title} ${t.heading} ${t.eyebrow} ${t.description}`.toLowerCase().includes(needle);
        });
    }, [searchQuery, selectedLevel, topics]);

    const handleRandomQuiz = () => {
        const basePool = filteredTopics.length > 0 ? filteredTopics : topics;
        const pool = isOffline
            ? basePool.filter((entry) => cachedPlayableSlugs.has(entry.slug))
            : basePool;
        if (pool.length === 0) return;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick?.slug) {
            if (isOffline && openOfflineRunner(pick.slug)) return;
            void router.push(`/hub/trivia/quiz/${pick.slug}`);
        }
    };

    const collectionJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CollectionPage',
                name: 'Free Interactive Poker Quizzes',
                url: 'https://smarter.poker/hub/trivia/quiz',
                description: `Browse ${topics.length} Free Five-Question Poker Strategy And Rules Quizzes Covering ICM Bubbles, Pot Odds, GTO Ranges, River Bluff Catching, Cash Games, And WSOP History.`,
            },
            {
                '@type': 'ItemList',
                name: 'Smarter.Poker Free Poker Quiz Library',
                numberOfItems: topics.length,
                itemListElement: topics.map((topic, index) => ({
                    '@type': 'ListItem',
                    position: index + 1,
                    name: topic.heading,
                    url: `https://smarter.poker/hub/trivia/quiz/${topic.slug}`,
                })),
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Hub', item: 'https://smarter.poker/hub' },
                    { '@type': 'ListItem', position: 2, name: 'Poker Trivia', item: 'https://smarter.poker/hub/trivia' },
                    { '@type': 'ListItem', position: 3, name: 'Free Poker Quizzes', item: 'https://smarter.poker/hub/trivia/quiz' },
                ],
            },
        ],
    };

    const ogImageUrl = `https://smarter.poker/api/og/tool-card?tool=trivia&badge=POKER+QUIZZES&title=${encodeURIComponent('Free Poker Strategy Quizzes')}&subtitle=${encodeURIComponent(`${topics.length} Verified 5-Question Interactive Topics`)}`;

    return (
        <>
            <SEOHead
                title="Free Poker Quizzes Library"
                description={`Browse ${topics.length} Free Five-Question Interactive Poker Quizzes Covering ICM Bubbles, Pot Odds, GTO 3-Bet Pots, River Bluff Catching, Cash Games, And Poker Rules.`}
                canonical="/hub/trivia/quiz"
                ogImage={ogImageUrl}
                jsonLd={collectionJsonLd}
            />
            <UniversalHeader pageDepth={2} />
            <main
                className="smarterdesign"
                data-public-quiz-index="true"
                style={{
                    minHeight: '100vh',
                    background: '#040d18',
                    color: '#f2f7ff',
                    padding: '24px 16px 12px',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
            >
                <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <nav aria-label="Breadcrumb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, color: '#bdd0e2' }}>
                        <Link href="/hub" style={{ color: '#86daff', textDecoration: 'none' }}>Hub</Link>
                        <span>/</span>
                        <Link href="/hub/trivia" style={{ color: '#86daff', textDecoration: 'none' }}>Poker Trivia</Link>
                        <span>/</span>
                        <span style={{ color: '#f2f7ff' }}>Free Poker Quizzes</span>
                    </nav>

                    <header
                        className="sd-panel"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>Free Interactive Poker Trivia Library</div>
                                <span
                                    data-offline-ready-badge="true"
                                    data-offline-saved-count={savedOfflineCount}
                                    style={{
                                        padding: '3px 10px',
                                        borderRadius: 999,
                                        border: `1px solid ${savedOfflineCount > 0 ? '#5b9dff' : '#445e77'}`,
                                        background: savedOfflineCount > 0 ? 'rgba(91, 157, 255, 0.12)' : '#040d18',
                                        color: savedOfflineCount > 0 ? '#5b9dff' : '#bdd0e2',
                                        fontSize: 12,
                                        fontWeight: 700,
                                    }}
                                >
                                    {`Saved For Offline Play (${savedOfflineCount} / ${topics.length})`}
                                </span>
                                <button
                                    type="button"
                                    data-save-all-offline-btn="true"
                                    disabled={savingAllOffline || allSavedOffline}
                                    onClick={() => void handleSaveAllOffline()}
                                    className="sd-button"
                                    style={{
                                        minHeight: 36,
                                        padding: '4px 12px',
                                        borderRadius: 999,
                                        border: `1px solid ${allSavedOffline ? '#5b9dff' : '#86daff'}`,
                                        background: allSavedOffline ? 'rgba(91, 157, 255, 0.14)' : '#040d18',
                                        color: allSavedOffline ? '#5b9dff' : '#86daff',
                                        fontSize: 12,
                                        fontWeight: 700,
                                        cursor: savingAllOffline || allSavedOffline ? 'default' : 'pointer',
                                    }}
                                >
                                    {savingAllOffline
                                        ? 'Saving Offline Decks...'
                                        : allSavedOffline
                                            ? `All ${topics.length} Saved Offline`
                                            : `Save All ${topics.length} Quizzes Offline`}
                                </button>
                            </div>
                            <span role="status" aria-live="polite" style={{ fontSize: 12, color: '#bdd0e2', fontWeight: 600 }}>
                                {offlineStatusMsg || `Showing ${filteredTopics.length} Of ${topics.length} Quizzes`}
                            </span>
                        </div>
                        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.2, color: '#f2f7ff' }}>Free Poker Quizzes</h1>
                        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: '#bdd0e2' }}>
                            Sharpen Your Edge With Verified Five-Question Poker Strategy, Math, Rules, And History Previews. No Account Required To Try Any Topic.
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            {LEVEL_FILTERS.map((level) => {
                                const active = selectedLevel === level;
                                return (
                                    <button
                                        key={level}
                                        type="button"
                                        aria-pressed={active}
                                        data-quiz-level-filter={level.toLowerCase().replace(/\s+/g, '_')}
                                        onClick={() => setSelectedLevel(level)}
                                        className={active ? 'sd-button sd-primary' : 'sd-button'}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 14px',
                                            borderRadius: 8,
                                            border: active ? '1px solid #86daff' : '1px solid #445e77',
                                            background: active ? '#0c4ea9' : '#040d18',
                                            color: '#f2f7ff',
                                            fontSize: 13,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {level}
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                data-random-quiz-cta="true"
                                onClick={handleRandomQuiz}
                                className="sd-button"
                                style={{
                                    minHeight: 44,
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #5b9dff',
                                    background: '#040d18',
                                    color: '#5b9dff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Pick A Random Quiz
                            </button>
                            <Link
                                href="/hub/trivia/group-quiz"
                                prefetch={false}
                                data-group-quiz-cta="true"
                                className="sd-button"
                                style={{
                                    minHeight: 44,
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #86daff',
                                    background: '#040d18',
                                    color: '#86daff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Challenge A Poker Group
                            </Link>
                            <Link
                                href="/hub/trivia/embeds"
                                prefetch={false}
                                data-trivia-embeds-cta="true"
                                className="sd-button"
                                style={{
                                    minHeight: 44,
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#040d18',
                                    color: '#f2f7ff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Embed On Your Site Or OBS Stream
                            </Link>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                            <label htmlFor="quiz-library-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0, 0, 0, 0)' }}>
                                Search Poker Quiz Topics
                            </label>
                            <input
                                id="quiz-library-search"
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                autoComplete="off"
                                spellCheck={false}
                                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                                placeholder={`Search ${topics.length} poker topics (ICM, GTO, overbets, bomb pots)...`}
                                data-quiz-library-search="true"
                                style={{
                                    flex: '1 1 240px',
                                    minHeight: 44,
                                    padding: '8px 14px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#050607',
                                    color: '#f2f7ff',
                                    fontSize: 16,
                                }}
                            />
                            <a
                                href="/api/trivia/quiz-feed.xml"
                                data-quiz-rss-feed="true"
                                style={{
                                    minHeight: 44,
                                    padding: '8px 12px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#050607',
                                    color: '#86daff',
                                    fontSize: 13,
                                    fontWeight: 600,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                RSS Feed
                            </a>
                            <a
                                href="/api/trivia/quiz-feed.json"
                                data-quiz-json-feed="true"
                                style={{
                                    minHeight: 44,
                                    padding: '8px 12px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#050607',
                                    color: '#86daff',
                                    fontSize: 13,
                                    fontWeight: 600,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                JSON Feed
                            </a>
                        </div>
                    </header>

                    {filteredTopics.length === 0 ? (
                        <section
                            className="sd-panel"
                            data-quiz-empty-state="true"
                            role="status"
                            style={{
                                padding: 24,
                                borderRadius: 12,
                                background: '#0a1829',
                                border: '1px solid #445e77',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'flex-start',
                                gap: 12,
                            }}
                        >
                            <h2 style={{ margin: 0, fontSize: 18, color: '#f2f7ff' }}>No Quizzes Match Your Current Filters</h2>
                            <p style={{ margin: 0, fontSize: 14, color: '#bdd0e2' }}>
                                Try Clearing Your Search Term Or Switching Back To All Levels To Browse All {topics.length} Verified Poker Quizzes.
                            </p>
                            <button
                                type="button"
                                className="sd-button sd-primary"
                                onClick={() => {
                                    setSearchQuery('');
                                    setSelectedLevel('All Levels');
                                }}
                                style={{
                                    minHeight: 44,
                                    padding: '8px 16px',
                                    borderRadius: 8,
                                    border: '1px solid #86daff',
                                    background: '#0c4ea9',
                                    color: '#f2f7ff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Reset Filters
                            </button>
                        </section>
                    ) : (
                        <section aria-label="Curated Poker Quiz Topics" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                            {filteredTopics.map((topic) => (
                                <article
                                    key={topic.slug}
                                    className="sd-panel"
                                    data-quiz-topic-card={topic.slug}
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
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, flexWrap: 'wrap' }}>
                                        <span style={{ color: '#86daff', fontWeight: 700 }}>{topic.eyebrow}</span>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                            {cachedPlayableSlugs.has(topic.slug) ? (
                                                <span
                                                    data-card-offline-badge="saved"
                                                    style={{
                                                        color: '#5b9dff',
                                                        padding: '2px 8px',
                                                        borderRadius: 999,
                                                        border: '1px solid #5b9dff',
                                                        background: 'rgba(91, 157, 255, 0.12)',
                                                        fontWeight: 700,
                                                    }}
                                                >
                                                    Offline Ready
                                                </span>
                                            ) : null}
                                            <span style={{ color: '#bdd0e2', padding: '2px 8px', borderRadius: 999, border: '1px solid #445e77', background: '#040d18' }}>
                                                {topic.educationalLevel}
                                            </span>
                                        </div>
                                    </div>
                                    <h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.3, color: '#f2f7ff' }}>{topic.heading}</h2>
                                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#bdd0e2', flexGrow: 1 }}>
                                        {topic.description}
                                    </p>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 6, flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: 12, color: '#bdd0e2' }}>{topic.questionCount} Verified Questions</span>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                            {cachedPlayableSlugs.has(topic.slug) ? (
                                                <button
                                                    type="button"
                                                    data-play-offline-quiz-btn={topic.slug}
                                                    onClick={() => openOfflineRunner(topic.slug)}
                                                    className="sd-button"
                                                    style={{
                                                        minHeight: 44,
                                                        padding: '8px 12px',
                                                        borderRadius: 8,
                                                        background: 'rgba(91, 157, 255, 0.12)',
                                                        border: '1px solid #5b9dff',
                                                        color: '#5b9dff',
                                                        fontSize: 13,
                                                        fontWeight: 700,
                                                        cursor: 'pointer',
                                                    }}
                                                >
                                                    Play Offline
                                                </button>
                                            ) : null}
                                            {isOffline && cachedPlayableSlugs.has(topic.slug) ? null : (
                                                <Link
                                                    href={`/hub/trivia/quiz/${topic.slug}`}
                                                    onClick={(event) => {
                                                        if (isOffline && cachedPlayableSlugs.has(topic.slug)) {
                                                            event.preventDefault();
                                                            openOfflineRunner(topic.slug);
                                                        }
                                                    }}
                                                    className="sd-button"
                                                    style={{
                                                        minHeight: 44,
                                                        padding: '8px 14px',
                                                        borderRadius: 8,
                                                        background: '#040d18',
                                                        border: '1px solid #86daff',
                                                        color: '#86daff',
                                                        fontSize: 13,
                                                        fontWeight: 700,
                                                        textDecoration: 'none',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                    }}
                                                >
                                                    Start Free Quiz
                                                </Link>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </section>
                    )}

                    <section
                        aria-label="Enter Full Trivia Arena"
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
                        <h2 style={{ margin: 0, fontSize: 20, color: '#f2f7ff' }}>Ready For The Live Poker Trivia Arena?</h2>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#bdd0e2' }}>
                            Play The Free Daily Poker Trivia Challenge Every Day, Or Compete At 1 PM Matinee &amp; 8 PM Nightly CT In Our Trivia Tournaments (First Event Free For New Accounts, Then 100 Diamonds Per Entry).
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            <Link
                                href="/hub/trivia/tournaments?ref=trivia_seo_quiz"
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
                                Enter 1 PM Matinee &amp; 8 PM Nightly
                            </Link>
                            <Link
                                href="/hub/trivia/daily?ref=trivia_seo_quiz"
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
                    <NextStepSessionChain
                        heading="Keep Testing Your Poker IQ On Smarter.Poker"
                        steps={[
                            { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
                            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
                            { href: '/freerolls', label: '5 Free Daily Poker Freerolls' },
                            { href: '/auth/signup?redirect=/hub/trivia/quiz&src=session-chain', label: 'Free Account + 500 Diamonds' },
                        ]}
                    />
                </div>
            </main>
            {offlineRunnerTopic ? (() => {
                const runnerQuestions = Array.isArray(offlineRunnerTopic.questions) ? offlineRunnerTopic.questions : [];
                const runnerAnswered = runnerQuestions.filter((q) => offlineRunnerAnswers[q.id] !== undefined).length;
                const runnerCorrect = runnerQuestions.reduce(
                    (acc, q) => (offlineRunnerAnswers[q.id] === q.correctIndex ? acc + 1 : acc),
                    0,
                );
                const runnerComplete = runnerQuestions.length > 0 && runnerAnswered === runnerQuestions.length;
                return (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="offline-quiz-runner-title"
                        data-offline-quiz-runner-modal="true"
                        data-offline-quiz-slug={offlineRunnerTopic.slug}
                        style={{
                            position: 'fixed',
                            inset: 0,
                            zIndex: 1200,
                            background: 'rgba(2, 8, 16, 0.88)',
                            padding: '16px',
                            overflowY: 'auto',
                            overflowX: 'clip',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'flex-start',
                        }}
                    >
                        <div
                            className="sd-panel"
                            style={{
                                width: '100%',
                                maxWidth: 760,
                                margin: '20px auto',
                                padding: 20,
                                borderRadius: 14,
                                background: '#0a1829',
                                border: '1px solid #86daff',
                                color: '#f2f7ff',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 14,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                                <div>
                                    <span
                                        style={{
                                            display: 'inline-block',
                                            padding: '2px 10px',
                                            borderRadius: 999,
                                            border: '1px solid #5b9dff',
                                            background: 'rgba(91, 157, 255, 0.14)',
                                            color: '#5b9dff',
                                            fontSize: 12,
                                            fontWeight: 700,
                                            marginBottom: 6,
                                        }}
                                    >
                                        Offline Mode - Local Deck
                                    </span>
                                    <h2 id="offline-quiz-runner-title" style={{ margin: 0, fontSize: 22, color: '#f2f7ff' }}>
                                        {offlineRunnerTopic.heading || offlineRunnerTopic.title}
                                    </h2>
                                </div>
                                <button
                                    type="button"
                                    className="sd-button"
                                    onClick={() => {
                                        setOfflineRunnerTopic(null);
                                        setOfflineRunnerAnswers({});
                                    }}
                                    style={{
                                        minHeight: 44,
                                        padding: '8px 14px',
                                        borderRadius: 8,
                                        border: '1px solid #445e77',
                                        background: '#040d18',
                                        color: '#f2f7ff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Close
                                </button>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 13, color: '#86daff', fontWeight: 700 }}>
                                <span>{`Answered: ${runnerAnswered} / ${runnerQuestions.length}`}</span>
                                <span>{`Score: ${runnerCorrect} / ${runnerQuestions.length}`}</span>
                                {runnerAnswered > 0 ? (
                                    <button
                                        type="button"
                                        onClick={() => setOfflineRunnerAnswers({})}
                                        style={{
                                            minHeight: 36,
                                            padding: '4px 12px',
                                            borderRadius: 8,
                                            border: '1px solid #86daff',
                                            background: '#040d18',
                                            color: '#86daff',
                                            fontSize: 12,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Reset Quiz
                                    </button>
                                ) : null}
                            </div>
                            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                                {runnerQuestions.map((q, qIdx) => {
                                    const picked = offlineRunnerAnswers[q.id];
                                    const answered = picked !== undefined;
                                    const isRight = picked === q.correctIndex;
                                    return (
                                        <li
                                            key={q.id}
                                            style={{
                                                padding: 14,
                                                borderRadius: 10,
                                                background: '#040d18',
                                                border: '1px solid #445e77',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 10,
                                            }}
                                        >
                                            <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>
                                                {`Question ${qIdx + 1} Of ${runnerQuestions.length}`}
                                            </div>
                                            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#f2f7ff', lineHeight: 1.4 }}>
                                                <TriviaCardText text={q.question} cardStyle="pill" />
                                            </p>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                {q.options.map((optText, optIdx) => {
                                                    const isSelected = picked === optIdx;
                                                    const showCorrect = answered && optIdx === q.correctIndex;
                                                    const showMiss = answered && isSelected && !showCorrect;
                                                    return (
                                                        <button
                                                            key={`${q.id}-${optIdx}`}
                                                            type="button"
                                                            disabled={answered}
                                                            onClick={() => handleOfflineAnswer(q.id, optIdx)}
                                                            style={{
                                                                minHeight: 44,
                                                                padding: '10px 12px',
                                                                borderRadius: 8,
                                                                textAlign: 'left',
                                                                fontSize: 14,
                                                                color: '#f2f7ff',
                                                                cursor: answered ? 'default' : 'pointer',
                                                                background: showCorrect
                                                                    ? 'rgba(91, 157, 255, 0.16)'
                                                                    : showMiss
                                                                        ? 'rgba(239, 68, 68, 0.16)'
                                                                        : '#0a1829',
                                                                border: showCorrect
                                                                    ? '1px solid #5b9dff'
                                                                    : showMiss
                                                                        ? '1px solid #ef4444'
                                                                        : '1px solid #445e77',
                                                            }}
                                                        >
                                                            <strong style={{ marginRight: 8, color: '#86daff' }}>
                                                                {`${String.fromCharCode(65 + optIdx)}.`}
                                                            </strong>
                                                            <TriviaCardText text={optText} cardStyle="pill" />
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {answered ? (
                                                <div
                                                    role="status"
                                                    style={{
                                                        padding: '8px 10px',
                                                        borderRadius: 8,
                                                        background: '#0a1829',
                                                        border: `1px solid ${isRight ? '#5b9dff' : '#ef4444'}`,
                                                        fontSize: 13,
                                                        color: '#bdd0e2',
                                                        lineHeight: 1.45,
                                                    }}
                                                >
                                                    <strong style={{ color: isRight ? '#5b9dff' : '#ef4444', marginRight: 6 }}>
                                                        {isRight ? 'Correct:' : 'Incorrect:'}
                                                    </strong>
                                                    <TriviaCardText text={q.explanation} cardStyle="pill" />
                                                </div>
                                            ) : null}
                                        </li>
                                    );
                                })}
                            </ol>
                            {runnerComplete ? (
                                <div
                                    role="status"
                                    style={{
                                        padding: 14,
                                        borderRadius: 10,
                                        border: '1px solid #5b9dff',
                                        background: 'rgba(91, 157, 255, 0.12)',
                                        fontSize: 14,
                                        fontWeight: 700,
                                        color: '#f2f7ff',
                                    }}
                                >
                                    {`Offline Quiz Complete: ${runnerCorrect} Of ${runnerQuestions.length} Correct. Your Score Is Saved Locally For When You Reconnect.`}
                                </div>
                            ) : null}
                        </div>
                    </div>
                );
            })() : null}
        </>
    );
}
