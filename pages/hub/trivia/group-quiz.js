/**
 * Challenge Your Poker Group — Shareable Mini-Quiz Builder & Player
 * Route: /hub/trivia/group-quiz
 *
 * Creator mode: select 1-3 poker topics (PLO, ICM, GTO, Pot Odds, etc.), pick
 * 5 or 10 questions, name the group challenge, and copy a spoiler-free share link
 * (`/hub/trivia/group-quiz?q=...`).
 *
 * Player mode: deterministically resolves the exact 5- or 10-question deck from
 * PUBLIC_QUIZ_TOPICS (zero answer keys in the URL), renders crisp vector playing
 * cards and formula pills, reveals instant explanations, breaks down topic scores,
 * and lets players challenge their group back.
 *
 * Zero DB writes, zero Diamond mutations, zero window.alert.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import TriviaErrorBoundary from '../../../src/components/trivia/TriviaErrorBoundary';
import TriviaConsole, { TriviaGlassAction } from '../../../src/components/trivia/console/TriviaConsole';
import TriviaAnswerOption from '../../../src/components/trivia/TriviaAnswerOption';
import TriviaCardText from '../../../src/components/trivia/TriviaCardText';
import TriviaFormulaPill from '../../../src/components/trivia/TriviaFormulaPill';
import TriviaNetworkBanner from '../../../src/components/trivia/TriviaNetworkBanner';
import TriviaQuestionProgress from '../../../src/components/trivia/TriviaQuestionProgress';
import useTriviaKeyboardControls, { TRIVIA_SHORTCUTS_EVENT } from '../../../src/hooks/useTriviaKeyboardControls';

const TriviaKeyboardShortcutsModal = dynamic(
    () => import('../../../src/components/trivia/TriviaKeyboardShortcutsModal'),
    { ssr: false },
);
import { listPublicQuizTopics } from '../../../src/lib/trivia/publicQuizTopics.mjs';
import {
    buildGroupQuizShareUrl,
    encodeGroupQuizConfig,
    GROUP_QUIZ_MAX_TOPICS,
    resolveGroupQuizDeck,
} from '../../../src/lib/trivia/groupQuizCodec.mjs';
import { toTitleCase } from '../../../src/lib/trivia/titleCase';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';

const DEFAULT_SELECTED_TOPICS = ['gto-preflop-fundamentals', 'plo-omaha-basics'];
const QUESTION_COUNTS = [5, 10];

function generateSeed() {
    const nowPart = Date.now().toString(36).slice(-5);
    const randPart = Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');
    return `gq${nowPart}${randPart}`;
}

export default function GroupQuizPage() {
    const router = useRouter();
    const allTopics = useMemo(() => listPublicQuizTopics(), []);

    // Creator mode state
    const [selectedTopics, setSelectedTopics] = useState(DEFAULT_SELECTED_TOPICS);
    const [questionCount, setQuestionCount] = useState(5);
    const [groupTitle, setGroupTitle] = useState('Friday Home Game Quiz');
    const [creatorName, setCreatorName] = useState('');
    const [seed, setSeed] = useState('sp2026');
    const [copyNotice, setCopyNotice] = useState('');
    const [creatorError, setCreatorError] = useState('');

    // Player mode state
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedAnswer, setSelectedAnswer] = useState(null);
    const [answersByIndex, setAnswersByIndex] = useState({});
    const [finished, setFinished] = useState(false);
    const [challengeCopyNotice, setChallengeCopyNotice] = useState('');
    const copyTimerRef = useRef(null);

    useEffect(() => () => {
        if (copyTimerRef.current) {
            window.clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
    }, []);

    const rawToken = typeof router.query?.q === 'string' ? router.query.q.trim() : '';
    const resolvedDeck = useMemo(
        () => (rawToken ? resolveGroupQuizDeck(rawToken) : null),
        [rawToken],
    );
    const isPlayerMode = Boolean(rawToken && resolvedDeck?.ok);
    const hasInvalidToken = Boolean(router.isReady && rawToken && !resolvedDeck?.ok);

    // Reset player state whenever the active quiz token changes
    useEffect(() => {
        setCurrentIndex(0);
        setSelectedAnswer(null);
        setAnswersByIndex({});
        setFinished(false);
        setChallengeCopyNotice('');
    }, [rawToken]);

    const questions = isPlayerMode ? resolvedDeck.questions : [];
    const currentQuestion = isPlayerMode && !finished ? (questions[currentIndex] || null) : null;
    const isRevealed = selectedAnswer !== null;

    const totalAvailableForSelection = useMemo(
        () => selectedTopics.reduce((sum, slug) => {
            const topic = allTopics.find((item) => item.slug === slug);
            return sum + (topic?.questions?.length || 0);
        }, 0),
        [allTopics, selectedTopics],
    );

    const effectiveCreatorCount = questionCount === 10 && totalAvailableForSelection < 10 ? 5 : questionCount;

    useEffect(() => {
        if (totalAvailableForSelection < questionCount) {
            const clamped = totalAvailableForSelection >= 10
                ? 10
                : Math.min(5, Math.max(1, totalAvailableForSelection));
            if (clamped !== questionCount) {
                setQuestionCount(clamped);
            }
        }
    }, [questionCount, totalAvailableForSelection]);

    const previewToken = useMemo(() => {
        if (selectedTopics.length === 0) return '';
        return encodeGroupQuizConfig({
            topics: selectedTopics,
            count: effectiveCreatorCount,
            title: groupTitle,
            creatorName,
            seed,
        });
    }, [creatorName, effectiveCreatorCount, groupTitle, seed, selectedTopics]);

    const [shareOrigin, setShareOrigin] = useState('https://smarter.poker');

    useEffect(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            setShareOrigin(window.location.origin);
        }
    }, []);

    const generatedShareUrl = useMemo(() => {
        if (!previewToken) return '';
        return `${shareOrigin}/hub/trivia/group-quiz?q=${encodeURIComponent(previewToken)}`;
    }, [previewToken, shareOrigin]);

    const handleToggleTopic = useCallback((slug) => {
        setCreatorError('');
        setCopyNotice('');
        setSelectedTopics((prev) => {
            if (prev.includes(slug)) {
                if (prev.length === 1) {
                    setCreatorError('Select At Least One Poker Topic.');
                    return prev;
                }
                return prev.filter((item) => item !== slug);
            }
            if (prev.length >= GROUP_QUIZ_MAX_TOPICS) {
                setCreatorError(`Select Up To ${GROUP_QUIZ_MAX_TOPICS} Topics Per Group Quiz.`);
                return prev;
            }
            return [...prev, slug];
        });
    }, []);

    const handleCopyText = useCallback(async (text, setter, message) => {
        if (!text) return;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setter(message);
                if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
                copyTimerRef.current = window.setTimeout(() => {
                    copyTimerRef.current = null;
                    setter('');
                }, 2800);
                return;
            }
        } catch {
            // Fall through to inline status
        }
        setter('Link Ready Below To Copy.');
    }, []);

    const handleCopyGeneratedLink = useCallback(() => {
        if (selectedTopics.length === 0) {
            setCreatorError('Select At Least One Poker Topic.');
            return;
        }
        if (questionCount === 10 && totalAvailableForSelection < 10) {
            setCreatorError('Pick At Least Two Topics To Build A 10-Question Quiz.');
            return;
        }
        setCreatorError('');
        void handleCopyText(generatedShareUrl, setCopyNotice, 'Shareable Group Quiz Link Copied.');
    }, [generatedShareUrl, handleCopyText, questionCount, selectedTopics.length, totalAvailableForSelection]);

    const handleLaunchQuiz = useCallback(() => {
        if (selectedTopics.length === 0) {
            setCreatorError('Select At Least One Poker Topic.');
            return;
        }
        if (questionCount === 10 && totalAvailableForSelection < 10) {
            setCreatorError('Pick At Least Two Topics To Build A 10-Question Quiz.');
            return;
        }
        setCreatorError('');
        void router.push(`/hub/trivia/group-quiz?q=${encodeURIComponent(previewToken)}`);
    }, [previewToken, questionCount, router, selectedTopics.length, totalAvailableForSelection]);

    const handleSelectOption = useCallback((optionIdx) => {
        if (!currentQuestion || selectedAnswer !== null) return;
        setSelectedAnswer(optionIdx);
        const wasCorrect = optionIdx === currentQuestion.correctIndex;
        setAnswersByIndex((prev) => ({
            ...prev,
            [currentIndex]: {
                selectedIndex: optionIdx,
                wasCorrect,
                topicSlug: currentQuestion.topicSlug,
                topicTitle: currentQuestion.topicTitle,
            },
        }));
        try {
            triviaAudio.playCardSnap();
            if (wasCorrect) triviaAudio.dramaticRevealCorrect(1);
            else triviaAudio.dramaticRevealWrong();
        } catch {
            // Audio optional
        }
    }, [currentIndex, currentQuestion, selectedAnswer]);

    const handleAdvance = useCallback(() => {
        if (!isPlayerMode || selectedAnswer === null) return;
        if (currentIndex + 1 >= questions.length) {
            setFinished(true);
            try { triviaAudio.playFinalTableSting(); } catch { /* audio optional */ }
            return;
        }
        try { triviaAudio.playChipRiffle(); } catch { /* audio optional */ }
        setCurrentIndex((prev) => prev + 1);
        setSelectedAnswer(null);
    }, [currentIndex, isPlayerMode, questions.length, selectedAnswer]);

    useTriviaKeyboardControls({
        enabled: isPlayerMode && !finished && Boolean(currentQuestion),
        optionCount: currentQuestion?.options?.length || 0,
        canSelect: isPlayerMode && !finished && Boolean(currentQuestion) && selectedAnswer === null,
        canAdvance: isPlayerMode && !finished && selectedAnswer !== null,
        onSelectOption: handleSelectOption,
        onAdvance: handleAdvance,
    });

    const outcomes = useMemo(
        () => questions.map((_, idx) => {
            const entry = answersByIndex[idx];
            if (!entry) return null;
            return entry.wasCorrect ? 'correct' : 'wrong';
        }),
        [answersByIndex, questions],
    );

    const correctCount = useMemo(
        () => Object.values(answersByIndex).filter((entry) => entry?.wasCorrect).length,
        [answersByIndex],
    );

    const topicBreakdown = useMemo(() => {
        const map = new Map();
        for (const q of questions) {
            if (!map.has(q.topicSlug)) {
                map.set(q.topicSlug, { slug: q.topicSlug, title: q.topicTitle, total: 0, correct: 0 });
            }
            map.get(q.topicSlug).total += 1;
        }
        Object.values(answersByIndex).forEach((entry) => {
            if (entry?.topicSlug && map.has(entry.topicSlug) && entry.wasCorrect) {
                map.get(entry.topicSlug).correct += 1;
            }
        });
        return Array.from(map.values());
    }, [answersByIndex, questions]);

    const handleChallengeFriendsBack = useCallback(() => {
        if (!resolvedDeck?.config) return;
        const shareUrl = buildGroupQuizShareUrl(resolvedDeck.config, shareOrigin);
        const challengeText = `I Scored ${correctCount}/${questions.length} On "${resolvedDeck.config.title}" On Smarter.Poker. Can You Beat It? ${shareUrl}`;
        void handleCopyText(challengeText, setChallengeCopyNotice, 'Challenge Link Copied To Send Back To Your Group.');
    }, [correctCount, handleCopyText, questions.length, resolvedDeck?.config, shareOrigin]);

    return (
        <TriviaErrorBoundary pageName="Group Poker Quiz">
            <>
                <SEOHead
                    title="Challenge Your Poker Group Mini-Quiz"
                    description="Build And Share A Spoiler-Free 5- Or 10-Question Poker Trivia Quiz Across GTO, ICM, PLO, And Pot Odds With Your Poker Group."
                    canonical="/hub/trivia/group-quiz"
                />
                <PageTransition>
                    <div
                        className="smarterdesign trivia-progress-page trivia-group-quiz-page"
                        data-trivia-surface="group-quiz"
                        data-group-quiz-mode={isPlayerMode ? (finished ? 'results' : 'player') : 'creator'}
                    >
                        <UniversalHeader pageDepth={2} />
                        <main className="trivia-progress-shell" aria-labelledby="group-quiz-title">
                            <TriviaConsole
                                className="trivia-progress-console"
                                eyebrow={isPlayerMode ? `Hosted By ${resolvedDeck.config.creatorName}` : 'Shareable Group Quiz'}
                                title={isPlayerMode ? resolvedDeck.config.title : 'Challenge Your Poker Group'}
                                titleAs="h1"
                                titleId="group-quiz-title"
                                subtitle={isPlayerMode
                                    ? `${questions.length} Deterministic Questions | Spoiler-Free Link`
                                    : 'Pick 1 To 3 Topics And Share One Clean Link With Your Table'}
                                pill={isPlayerMode
                                    ? (finished ? `${correctCount} / ${questions.length}` : `Q${currentIndex + 1} / ${questions.length}`)
                                    : `${effectiveCreatorCount} Questions`}
                                pillInk={finished ? (correctCount >= Math.ceil(questions.length * 0.7) ? 'green' : 'blue') : 'blue'}
                                headerAction={(
                                    <button
                                        type="button"
                                        className="sd-button"
                                        data-group-quiz-shortcuts-btn="true"
                                        aria-label="Keyboard Shortcuts"
                                        title="Keyboard Shortcuts (?)"
                                        onClick={() => {
                                            if (typeof window !== 'undefined') {
                                                window.dispatchEvent(new CustomEvent(TRIVIA_SHORTCUTS_EVENT));
                                            }
                                        }}
                                        style={{
                                            minWidth: '44px',
                                            minHeight: '44px',
                                            padding: '0 12px',
                                            borderRadius: '8px',
                                            border: '1px solid #445e77',
                                            background: '#0a1829',
                                            color: '#86daff',
                                            fontSize: '15px',
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        ?
                                    </button>
                                )}
                                secondaryAction={isPlayerMode
                                    ? { label: 'Build New Quiz', onClick: () => router.push('/hub/trivia/group-quiz') }
                                    : { label: 'Trivia Lobby', onClick: () => router.push('/hub/trivia') }}
                                primaryAction={isPlayerMode
                                    ? (finished
                                        ? { label: 'Challenge Friends Back', ink: 'green', onClick: handleChallengeFriendsBack }
                                        : isRevealed
                                            ? {
                                                label: currentIndex + 1 >= questions.length ? 'View Score Breakdown' : 'Next Question',
                                                ink: 'green',
                                                onClick: handleAdvance,
                                            }
                                            : undefined)
                                    : { label: 'Copy Shareable Link', ink: 'green', onClick: handleCopyGeneratedLink }}
                            >
                                <TriviaNetworkBanner />
                                {hasInvalidToken ? (
                                    <div
                                        role="alert"
                                        style={{
                                            padding: '12px 14px',
                                            borderRadius: '10px',
                                            border: '1px solid #f02849',
                                            background: '#0a1829',
                                            marginBottom: '12px',
                                        }}
                                    >
                                        <p className="trivia-console-copy tc-ink--red" style={{ margin: 0 }}>
                                            That Group Quiz Link Was Incomplete Or Expired. Build A Fresh Poker Group Quiz Below.
                                        </p>
                                    </div>
                                ) : null}

                                {!isPlayerMode ? (
                                    <div className="gq-creator" data-group-quiz-creator="true">
                                        <div className="gq-field-grid">
                                            <label className="gq-label">
                                                <span>Group Or Quiz Title</span>
                                                <input
                                                    type="text"
                                                    className="gq-input"
                                                    value={groupTitle}
                                                    onChange={(e) => setGroupTitle(e.target.value)}
                                                    maxLength={48}
                                                    placeholder="Friday Home Game Quiz"
                                                />
                                            </label>
                                            <label className="gq-label">
                                                <span>Your Name (Optional)</span>
                                                <input
                                                    type="text"
                                                    className="gq-input"
                                                    value={creatorName}
                                                    onChange={(e) => setCreatorName(e.target.value)}
                                                    maxLength={32}
                                                    placeholder="Host Name"
                                                />
                                            </label>
                                        </div>

                                        <div className="gq-row-controls">
                                            <fieldset className="gq-fieldset">
                                                <legend className="tc-label">Question Count</legend>
                                                <div className="gq-count-pills" role="group" aria-label="Question Count">
                                                    {QUESTION_COUNTS.map((count) => {
                                                        const active = questionCount === count;
                                                        const needsMoreTopics = count === 10 && totalAvailableForSelection < 10;
                                                        return (
                                                            <button
                                                                key={count}
                                                                type="button"
                                                                className={`sd-button gq-pill${active ? ' sd-primary gq-pill--active' : ''}`}
                                                                aria-pressed={active}
                                                                disabled={needsMoreTopics}
                                                                onClick={() => {
                                                                    setQuestionCount(count);
                                                                    setCopyNotice('');
                                                                }}
                                                            >
                                                                {count} Questions
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </fieldset>

                                            <div className="gq-seed-actions">
                                                <TriviaGlassAction
                                                    label="Shuffle Seed"
                                                    ink="blue"
                                                    onClick={() => {
                                                        setSeed(generateSeed());
                                                        setCopyNotice('Fresh Question Order Ready.');
                                                    }}
                                                />
                                                <TriviaGlassAction
                                                    label="Play This Quiz"
                                                    ink="green"
                                                    data-group-quiz-play="true"
                                                    onClick={handleLaunchQuiz}
                                                />
                                            </div>
                                        </div>

                                        <fieldset className="gq-fieldset">
                                            <legend className="tc-label">
                                                Select 1 To {GROUP_QUIZ_MAX_TOPICS} Topics ({selectedTopics.length} Selected)
                                            </legend>
                                            <div className="gq-topics-grid" data-group-quiz-topics="true">
                                                {allTopics.map((topic) => {
                                                    const isSelected = selectedTopics.includes(topic.slug);
                                                    return (
                                                        <button
                                                            key={topic.slug}
                                                            type="button"
                                                            aria-pressed={isSelected}
                                                            data-topic-slug={topic.slug}
                                                            className={`gq-topic-chip${isSelected ? ' gq-topic-chip--active' : ''}`}
                                                            onClick={() => handleToggleTopic(topic.slug)}
                                                        >
                                                            <span className="gq-topic-chip__title">{topic.title}</span>
                                                            <span className="gq-topic-chip__meta">
                                                                {topic.educationalLevel || 'Intermediate'} · {topic.questions.length} Qs
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </fieldset>

                                        {creatorError ? (
                                            <p role="alert" className="trivia-console-copy tc-ink--red" style={{ margin: 0 }}>
                                                {creatorError}
                                            </p>
                                        ) : null}

                                        <section className="gq-share-box" aria-label="Shareable Group Quiz Link">
                                            <span className="tc-label">Spoiler-Free Shareable Link</span>
                                            <code className="gq-share-url" data-group-quiz-share-url="true">
                                                {generatedShareUrl}
                                            </code>
                                            <div className="gq-share-actions">
                                                <TriviaGlassAction
                                                    label="Copy Shareable Link"
                                                    ink="green"
                                                    data-group-quiz-copy="true"
                                                    onClick={handleCopyGeneratedLink}
                                                />
                                                <TriviaGlassAction
                                                    label="Open Quiz Preview"
                                                    ink="blue"
                                                    onClick={handleLaunchQuiz}
                                                />
                                            </div>
                                            {copyNotice ? (
                                                <p role="status" aria-live="polite" className="tc-ink--green" style={{ margin: 0, fontSize: '13px', fontWeight: 700 }}>
                                                    {copyNotice}
                                                </p>
                                            ) : null}
                                        </section>
                                    </div>
                                ) : finished ? (
                                    <section className="gq-results" data-group-quiz-results="true" aria-label="Group Quiz Score Breakdown">
                                        <div className="gq-results__hero">
                                            <span className="tc-label">Final Group Quiz Score</span>
                                            <h2 className="gq-results__score">
                                                {correctCount} Of {questions.length} Correct ({Math.round((correctCount / Math.max(1, questions.length)) * 100)}%)
                                            </h2>
                                            <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                                                Every Player Using This Link Sees The Exact Same {questions.length} Questions With Zero Answer Keys In The URL.
                                            </p>
                                        </div>

                                        <div className="gq-breakdown">
                                            <span className="tc-label">Topic Breakdown</span>
                                            <ul className="tc-rows" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                {topicBreakdown.map((row) => {
                                                    const pct = Math.round((row.correct / Math.max(1, row.total)) * 100);
                                                    const ink = pct >= 75 ? 'green' : pct >= 50 ? 'blue' : 'red';
                                                    return (
                                                        <li key={row.slug} className="gq-breakdown__row">
                                                            <span className="tc-ink--white" style={{ fontWeight: 700 }}>{row.title}</span>
                                                            <strong className={`tc-ink--${ink}`}>
                                                                {row.correct} / {row.total} ({pct}%)
                                                            </strong>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>

                                        <div className="gq-share-actions">
                                            <TriviaGlassAction
                                                label="Challenge Friends Back"
                                                ink="green"
                                                data-challenge-friends-back="true"
                                                onClick={handleChallengeFriendsBack}
                                            />
                                            <TriviaGlassAction
                                                label="Play Again"
                                                ink="blue"
                                                onClick={() => {
                                                    setCurrentIndex(0);
                                                    setSelectedAnswer(null);
                                                    setAnswersByIndex({});
                                                    setFinished(false);
                                                }}
                                            />
                                            <Link href="/hub/trivia/daily" className="tc-word tc-ink--cyan gq-inline-link">
                                                Play Daily Trivia
                                            </Link>
                                        </div>

                                        {challengeCopyNotice ? (
                                            <p role="status" aria-live="polite" className="tc-ink--green" style={{ margin: 0, fontSize: '13px', fontWeight: 700 }}>
                                                {challengeCopyNotice}
                                            </p>
                                        ) : null}
                                    </section>
                                ) : currentQuestion ? (
                                    <section className="gq-player" data-group-quiz-player="true" aria-label="Active Group Quiz Question">
                                        <div className="trivia-play-topbar">
                                            <div className="trivia-play-topbar__row">
                                                <span className="trivia-play-topbar__count">
                                                    Question {currentIndex + 1} Of {questions.length}
                                                </span>
                                                <div className="trivia-play-topbar__badges">
                                                    <span className="trivia-play-topbar__badge tc-ink--cyan">
                                                        {currentQuestion.topicTitle}
                                                    </span>
                                                    <span className="trivia-play-topbar__badge tc-ink--green">
                                                        {correctCount} Correct
                                                    </span>
                                                </div>
                                            </div>
                                            <TriviaQuestionProgress
                                                total={questions.length}
                                                currentIndex={currentIndex}
                                                outcomes={outcomes}
                                                label={`Question ${currentIndex + 1} Of ${questions.length}`}
                                            />
                                        </div>

                                        <h2 className="gq-question">
                                            <TriviaCardText text={currentQuestion.question} formatText={toTitleCase} structured />
                                        </h2>

                                        <div className="gq-options" role="group" aria-label="Answer Options">
                                            {currentQuestion.options.map((option, idx) => (
                                                <TriviaAnswerOption
                                                    key={`${currentQuestion.id}-${idx}`}
                                                    index={idx}
                                                    option={toTitleCase(option)}
                                                    rawOption={option}
                                                    formatText={toTitleCase}
                                                    selectedAnswer={selectedAnswer}
                                                    correctIndex={isRevealed ? currentQuestion.correctIndex : -1}
                                                    showResult={isRevealed}
                                                    disabled={isRevealed}
                                                    onSelect={handleSelectOption}
                                                    announceResult
                                                />
                                            ))}
                                        </div>

                                        {isRevealed ? (
                                            <section className="gq-reveal" aria-label="Answer Explanation">
                                                <strong className={selectedAnswer === currentQuestion.correctIndex ? 'tc-ink--green' : 'tc-ink--red'}>
                                                    {selectedAnswer === currentQuestion.correctIndex ? 'Correct!' : 'Missed - Review The Breakdown'}
                                                </strong>
                                                {currentQuestion.explanation ? (
                                                    <>
                                                        <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                                                            <TriviaCardText text={currentQuestion.explanation} formatText={toTitleCase} cardStyle="mini" />
                                                        </p>
                                                        <TriviaFormulaPill
                                                            question={currentQuestion.question}
                                                            explanation={currentQuestion.explanation}
                                                            category={currentQuestion.topicSlug}
                                                        />
                                                    </>
                                                ) : null}
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
                                                    <TriviaGlassAction
                                                        label={currentIndex + 1 >= questions.length ? 'View Score Breakdown' : 'Next Question'}
                                                        ink="green"
                                                        onClick={handleAdvance}
                                                    />
                                                </div>
                                            </section>
                                        ) : null}
                                    </section>
                                ) : null}
                            </TriviaConsole>
                        </main>
                    </div>
                </PageTransition>
                <TriviaKeyboardShortcutsModal />

                <style jsx>{`
                    .gq-creator,
                    .gq-player,
                    .gq-results {
                        display: flex;
                        flex-direction: column;
                        gap: 16px;
                    }
                    .gq-field-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
                        gap: 12px;
                    }
                    .gq-label {
                        display: flex;
                        flex-direction: column;
                        gap: 6px;
                        font-size: 13px;
                        font-weight: 700;
                        color: #bdd0e2;
                    }
                    .gq-input {
                        width: 100%;
                        min-height: 44px;
                        padding: 10px 12px;
                        border-radius: 8px;
                        border: 1px solid #445e77;
                        background: #040d18;
                        color: #f2f7ff;
                        font-size: 14px;
                    }
                    .gq-row-controls {
                        display: flex;
                        flex-wrap: wrap;
                        align-items: flex-end;
                        justify-content: space-between;
                        gap: 12px;
                    }
                    .gq-fieldset {
                        border: none;
                        margin: 0;
                        padding: 0;
                        display: flex;
                        flex-direction: column;
                        gap: 8px;
                    }
                    .gq-count-pills,
                    .gq-seed-actions,
                    .gq-share-actions {
                        display: flex;
                        flex-wrap: wrap;
                        gap: 8px;
                        align-items: center;
                    }
                    .gq-pill {
                        min-height: 44px;
                        padding: 8px 16px;
                        border-radius: 8px;
                        font-size: 14px;
                        font-weight: 700;
                        cursor: pointer;
                    }
                    .gq-topics-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
                        gap: 8px;
                        max-height: 300px;
                        overflow-y: auto;
                        padding: 4px 2px;
                    }
                    .gq-topic-chip {
                        min-height: 52px;
                        padding: 8px 10px;
                        border-radius: 8px;
                        border: 1px solid #445e77;
                        background: #0a1829;
                        color: #bdd0e2;
                        display: flex;
                        flex-direction: column;
                        align-items: flex-start;
                        justify-content: center;
                        gap: 3px;
                        text-align: left;
                        cursor: pointer;
                    }
                    .gq-topic-chip--active {
                        border-color: #86daff;
                        background: #0c4ea9;
                        color: #f2f7ff;
                    }
                    .gq-topic-chip__title {
                        font-size: 13px;
                        font-weight: 700;
                        line-height: 1.25;
                    }
                    .gq-topic-chip__meta {
                        font-size: 11px;
                        opacity: 0.85;
                    }
                    .gq-share-box,
                    .gq-reveal,
                    .gq-results__hero,
                    .gq-breakdown {
                        display: flex;
                        flex-direction: column;
                        gap: 10px;
                        padding: 14px;
                        border-radius: 10px;
                        border: 1px solid #445e77;
                        background: #0a1829;
                    }
                    .gq-share-url {
                        display: block;
                        padding: 10px 12px;
                        border-radius: 6px;
                        border: 1px solid #243951;
                        background: #040d18;
                        color: #86daff;
                        font-size: 12px;
                        word-break: break-all;
                    }
                    .gq-question {
                        margin: 0;
                        font-size: clamp(17px, 2.5vw, 21px);
                        line-height: 1.45;
                        color: #f2f7ff;
                    }
                    .gq-options {
                        display: flex;
                        flex-direction: column;
                        gap: 10px;
                    }
                    .gq-results__score {
                        margin: 0;
                        font-size: clamp(22px, 4vw, 30px);
                        color: #f2f7ff;
                    }
                    .gq-breakdown__row {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        gap: 10px;
                        padding: 10px 12px;
                        border-radius: 8px;
                        border: 1px solid #243951;
                        background: #040d18;
                    }
                    .gq-inline-link {
                        min-height: 44px;
                        display: inline-flex;
                        align-items: center;
                        padding: 0 14px;
                        border-radius: 8px;
                        border: 1px solid #445e77;
                        background: #040d18;
                        text-decoration: none;
                        font-weight: 700;
                    }
                    @media (max-width: 480px) {
                        .gq-topics-grid {
                            grid-template-columns: 1fr;
                        }
                    }
                `}</style>
            </>
        </TriviaErrorBoundary>
    );
}
