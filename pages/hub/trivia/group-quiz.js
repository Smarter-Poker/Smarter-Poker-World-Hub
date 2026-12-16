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
import { hubWebPageSchema } from '../../../src/lib/seo/hubPageSchema';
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
import { TRAINING_SPOT_MAP } from '../../../src/lib/trivia/trainingSpotMap.mjs';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import { authedFetch, getAuthUser } from '../../../src/lib/authUtils';
import { toTitleCase } from '../../../src/lib/trivia/titleCase';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';

const DEFAULT_SELECTED_TOPICS = ['gto-preflop-fundamentals', 'plo-omaha-basics'];
const QUESTION_COUNTS = [5, 10];
const COACH_DECK_COUNTS = [5, 10, 15];
const COACH_DECK_DIFFICULTIES = [
    { id: 'all', label: 'All Difficulties' },
    { id: 'easy', label: 'Easy' },
    { id: 'medium', label: 'Medium' },
    { id: 'hard', label: 'Hard' },
];

function formatElapsedSeconds(ms) {
    if (!Number.isFinite(Number(ms)) || Number(ms) <= 0) return '-';
    const totalSec = Math.round(Number(ms) / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function generateSeed() {
    const nowPart = Date.now().toString(36).slice(-5);
    const randPart = Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');
    return `gq${nowPart}${randPart}`;
}

export default function GroupQuizPage() {
    const router = useRouter();
    const { user: avatarUser } = useAvatar();
    const signedInUser = avatarUser || getAuthUser();
    const allTopics = useMemo(() => listPublicQuizTopics(), []);

    // Creator mode state
    const [selectedTopics, setSelectedTopics] = useState(DEFAULT_SELECTED_TOPICS);
    const [questionCount, setQuestionCount] = useState(5);
    const [groupTitle, setGroupTitle] = useState('Friday Home Game Quiz');
    const [creatorName, setCreatorName] = useState('');
    const [seed, setSeed] = useState('sp2026');
    const [copyNotice, setCopyNotice] = useState('');
    const [creatorError, setCreatorError] = useState('');

    // Persistent Coach Deck creator state
    const [coachDescription, setCoachDescription] = useState('');
    const [coachCategory, setCoachCategory] = useState('all');
    const [coachDifficulty, setCoachDifficulty] = useState('all');
    const [coachCount, setCoachCount] = useState(10);
    const [savingCoachDeck, setSavingCoachDeck] = useState(false);
    const [coachDeckSaveError, setCoachDeckSaveError] = useState('');
    const [savedCoachDeck, setSavedCoachDeck] = useState(null);
    const [coachCopyNotice, setCoachCopyNotice] = useState('');

    // Persistent Coach Deck player state (?deck=<slug>)
    const [coachDeckLoading, setCoachDeckLoading] = useState(false);
    const [coachDeckError, setCoachDeckError] = useState('');
    const [activeCoachDeck, setActiveCoachDeck] = useState(null);
    const [coachDeckQuestions, setCoachDeckQuestions] = useState([]);
    const [coachDeckLeaderboard, setCoachDeckLeaderboard] = useState([]);
    const [coachStudentName, setCoachStudentName] = useState('');
    const [coachCurrentIndex, setCoachCurrentIndex] = useState(0);
    const [coachAnswersById, setCoachAnswersById] = useState({});
    const [coachSubmitting, setCoachSubmitting] = useState(false);
    const [coachSubmitError, setCoachSubmitError] = useState('');
    const [coachResult, setCoachResult] = useState(null);
    const coachStartMsRef = useRef(0);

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
    const rawDeckSlug = typeof router.query?.deck === 'string' ? router.query.deck.trim().toLowerCase() : '';
    const isCoachDeckMode = Boolean(rawDeckSlug);
    const resolvedDeck = useMemo(
        () => (!isCoachDeckMode && rawToken ? resolveGroupQuizDeck(rawToken) : null),
        [isCoachDeckMode, rawToken],
    );
    const isPlayerMode = Boolean(!isCoachDeckMode && rawToken && resolvedDeck?.ok);
    const hasInvalidToken = Boolean(router.isReady && !isCoachDeckMode && rawToken && !resolvedDeck?.ok);

    // Hydrate persistent Coach Deck when ?deck=<slug> is present
    useEffect(() => {
        if (!router.isReady || !rawDeckSlug) {
            setActiveCoachDeck(null);
            setCoachDeckQuestions([]);
            setCoachDeckLeaderboard([]);
            setCoachDeckError('');
            setCoachDeckLoading(false);
            setCoachCurrentIndex(0);
            setCoachAnswersById({});
            setCoachResult(null);
            setCoachSubmitError('');
            return undefined;
        }
        const controller = new AbortController();
        let active = true;
        setCoachDeckLoading(true);
        setCoachDeckError('');
        setCoachResult(null);
        setCoachSubmitError('');
        setCoachCurrentIndex(0);
        setCoachAnswersById({});

        (async () => {
            try {
                const resp = await fetch(`/api/trivia/coach-decks?slug=${encodeURIComponent(rawDeckSlug)}`, {
                    method: 'GET',
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                    cache: 'no-store',
                    signal: controller.signal,
                });
                const payload = await resp.json().catch(() => null);
                if (!active || controller.signal.aborted) return;
                if (!resp.ok || !payload?.ok || !payload?.deck) {
                    setCoachDeckError(
                        resp.status === 404
                            ? 'That Coach Deck Could Not Be Found. Ask Your Coach For A Fresh Link Or Build A New Quiz Below.'
                            : 'We Could Not Load This Coach Deck Right Now. Please Try Again.',
                    );
                    setActiveCoachDeck(null);
                    setCoachDeckQuestions([]);
                    setCoachDeckLeaderboard([]);
                    return;
                }
                setActiveCoachDeck(payload.deck);
                setCoachDeckQuestions(Array.isArray(payload.questions) ? payload.questions : []);
                setCoachDeckLeaderboard(Array.isArray(payload.leaderboard) ? payload.leaderboard : []);
                coachStartMsRef.current = Date.now();
            } catch (err) {
                if (!active || err?.name === 'AbortError' || controller.signal.aborted) return;
                setCoachDeckError('We Could Not Load This Coach Deck Right Now. Please Try Again.');
            } finally {
                if (active && !controller.signal.aborted) {
                    setCoachDeckLoading(false);
                }
            }
        })();

        return () => {
            active = false;
            controller.abort();
        };
    }, [rawDeckSlug, router.isReady]);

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

    const handleSaveAsCoachDeck = useCallback(async () => {
        if (savingCoachDeck) return;
        const cleanTitle = String(groupTitle || '').trim();
        if (cleanTitle.length < 3) {
            setCoachDeckSaveError('Enter A Deck Title Of At Least 3 Characters.');
            return;
        }
        setSavingCoachDeck(true);
        setCoachDeckSaveError('');
        setCoachCopyNotice('');
        try {
            const resp = await authedFetch('/api/trivia/coach-decks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                    action: 'create',
                    title: cleanTitle,
                    description: String(coachDescription || '').trim(),
                    category: coachCategory,
                    difficulty: coachDifficulty,
                    count: coachCount,
                }),
            });
            const payload = await resp.json().catch(() => null);
            if (!resp.ok || !payload?.ok || !payload?.deck) {
                if (resp.status === 401) {
                    setCoachDeckSaveError('Sign In Required To Save A Permanent Coach Deck.');
                } else {
                    setCoachDeckSaveError('Could Not Save Coach Deck Right Now. Please Check Your Selection And Try Again.');
                }
                return;
            }
            setSavedCoachDeck(payload.deck);
            const fullShareUrl = `${shareOrigin}${payload.shareUrl || payload.deck.shareUrl}`;
            void handleCopyText(fullShareUrl, setCoachCopyNotice, 'Permanent Coach Deck Link Copied.');
        } catch {
            setCoachDeckSaveError('Could Not Save Coach Deck Right Now. Please Try Again.');
        } finally {
            setSavingCoachDeck(false);
        }
    }, [coachCategory, coachCount, coachDescription, coachDifficulty, groupTitle, handleCopyText, savingCoachDeck, shareOrigin]);

    const currentCoachQuestion = isCoachDeckMode && !coachResult && coachDeckQuestions.length > 0
        ? (coachDeckQuestions[coachCurrentIndex] || null)
        : null;
    const currentCoachSelected = currentCoachQuestion
        ? (coachAnswersById[currentCoachQuestion.id] ?? null)
        : null;

    const handleSelectCoachOption = useCallback((optionIdx) => {
        if (!currentCoachQuestion || coachSubmitting || coachResult) return;
        setCoachSubmitError('');
        setCoachAnswersById((prev) => ({
            ...prev,
            [currentCoachQuestion.id]: optionIdx,
        }));
        try { triviaAudio.playCardSnap(); } catch { /* audio optional */ }
    }, [coachResult, coachSubmitting, currentCoachQuestion]);

    const handleSubmitCoachDeck = useCallback(async (answersMapOverride = null) => {
        if (!activeCoachDeck?.slug || coachSubmitting || coachDeckQuestions.length === 0) return;
        const map = answersMapOverride || coachAnswersById;
        const answers = coachDeckQuestions.map((q) => ({
            questionId: q.id,
            selectedIndex: Number.isInteger(map[q.id]) ? map[q.id] : -1,
        }));
        const elapsedMs = coachStartMsRef.current > 0
            ? Math.max(0, Date.now() - coachStartMsRef.current)
            : null;
        setCoachSubmitting(true);
        setCoachSubmitError('');
        try {
            const resp = await authedFetch('/api/trivia/coach-decks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                    action: 'submit',
                    slug: activeCoachDeck.slug,
                    displayName: String(coachStudentName || '').trim() || undefined,
                    answers,
                    elapsedMs,
                }),
            });
            const payload = await resp.json().catch(() => null);
            if (!resp.ok || !payload?.ok) {
                setCoachSubmitError('Could Not Grade Your Coach Deck Submission. Please Try Again.');
                return;
            }
            setCoachResult(payload);
            if (Array.isArray(payload.leaderboard)) {
                setCoachDeckLeaderboard(payload.leaderboard);
            }
            try { triviaAudio.playFinalTableSting(); } catch { /* audio optional */ }
        } catch {
            setCoachSubmitError('Could Not Grade Your Coach Deck Submission. Please Try Again.');
        } finally {
            setCoachSubmitting(false);
        }
    }, [activeCoachDeck?.slug, coachAnswersById, coachDeckQuestions, coachStudentName, coachSubmitting]);

    const handleAdvanceCoachQuestion = useCallback(() => {
        if (!currentCoachQuestion || currentCoachSelected === null) return;
        if (coachCurrentIndex + 1 >= coachDeckQuestions.length) {
            void handleSubmitCoachDeck();
            return;
        }
        try { triviaAudio.playChipRiffle(); } catch { /* audio optional */ }
        setCoachCurrentIndex((prev) => prev + 1);
    }, [coachCurrentIndex, coachDeckQuestions.length, currentCoachQuestion, currentCoachSelected, handleSubmitCoachDeck]);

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
                    jsonLd={hubWebPageSchema('/hub/trivia/group-quiz', 'Challenge Your Poker Group Mini-Quiz')}
                />
                <PageTransition>
                    <div
                        className="smarterdesign trivia-progress-page trivia-group-quiz-page"
                        data-trivia-surface="group-quiz"
                        data-group-quiz-mode={isCoachDeckMode ? (coachResult ? 'coach_results' : 'coach_player') : isPlayerMode ? (finished ? 'results' : 'player') : 'creator'}
                    >
                        <UniversalHeader pageDepth={2} />
                        <main className="trivia-progress-shell" aria-labelledby="group-quiz-title">
                            <TriviaConsole
                                className="trivia-progress-console"
                                eyebrow={isCoachDeckMode
                                    ? (activeCoachDeck ? `Coach Deck By ${activeCoachDeck.creatorName}` : 'Coach Study Deck')
                                    : isPlayerMode
                                        ? `Hosted By ${resolvedDeck.config.creatorName}`
                                        : 'Shareable Group Quiz'}
                                title={isCoachDeckMode
                                    ? (activeCoachDeck?.title || 'Coach Study Deck')
                                    : isPlayerMode
                                        ? resolvedDeck.config.title
                                        : 'Challenge Your Poker Group'}
                                titleAs="h1"
                                titleId="group-quiz-title"
                                subtitle={isCoachDeckMode
                                    ? (activeCoachDeck?.description || 'Server-Graded Coach Deck With Persistent Class Leaderboard')
                                    : isPlayerMode
                                        ? `${questions.length} Deterministic Questions | Spoiler-Free Link`
                                        : 'Pick 1 To 3 Topics Or Save A Persistent Coach Deck With Class Leaderboard'}
                                pill={isCoachDeckMode
                                    ? (coachResult
                                        ? `${coachResult.correctCount} / ${coachResult.totalQuestions}`
                                        : coachDeckQuestions.length > 0
                                            ? `Q${coachCurrentIndex + 1} / ${coachDeckQuestions.length}`
                                            : 'Coach Deck')
                                    : isPlayerMode
                                        ? (finished ? `${correctCount} / ${questions.length}` : `Q${currentIndex + 1} / ${questions.length}`)
                                        : `${effectiveCreatorCount} Questions`}
                                pillInk={coachResult
                                    ? (coachResult.correctCount >= Math.ceil(coachResult.totalQuestions * 0.7) ? 'green' : 'blue')
                                    : finished
                                        ? (correctCount >= Math.ceil(questions.length * 0.7) ? 'green' : 'blue')
                                        : 'blue'}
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
                                secondaryAction={(isPlayerMode || isCoachDeckMode)
                                    ? { label: 'Build New Quiz', onClick: () => router.push('/hub/trivia/group-quiz') }
                                    : { label: 'Trivia Lobby', onClick: () => router.push('/hub/trivia') }}
                                primaryAction={isCoachDeckMode
                                    ? (coachResult
                                        ? {
                                            label: 'Copy Coach Deck Link',
                                            ink: 'green',
                                            onClick: () => {
                                                const url = `${shareOrigin}/hub/trivia/group-quiz?deck=${encodeURIComponent(activeCoachDeck?.slug || rawDeckSlug)}`;
                                                void handleCopyText(url, setCoachCopyNotice, 'Coach Deck Link Copied.');
                                            },
                                        }
                                        : currentCoachQuestion && currentCoachSelected !== null
                                            ? {
                                                label: coachSubmitting
                                                    ? 'Grading Deck...'
                                                    : coachCurrentIndex + 1 >= coachDeckQuestions.length
                                                        ? 'Submit Deck For Grading'
                                                        : 'Next Question',
                                                ink: 'green',
                                                disabled: coachSubmitting,
                                                onClick: handleAdvanceCoachQuestion,
                                            }
                                            : undefined)
                                    : isPlayerMode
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

                                {isCoachDeckMode ? (
                                    <div className="gq-player" data-coach-deck-view="true">
                                        {coachDeckLoading ? (
                                            <p role="status" className="trivia-console-copy tc-ink--silver">
                                                Loading Coach Study Deck...
                                            </p>
                                        ) : coachDeckError ? (
                                            <div role="alert" className="gq-share-box" style={{ borderColor: '#ff5b6e' }}>
                                                <p className="trivia-console-copy tc-ink--red" style={{ margin: 0 }}>
                                                    {coachDeckError}
                                                </p>
                                                <div className="gq-share-actions">
                                                    <TriviaGlassAction
                                                        label="Build New Group Quiz"
                                                        ink="blue"
                                                        onClick={() => router.push('/hub/trivia/group-quiz')}
                                                    />
                                                </div>
                                            </div>
                                        ) : coachResult ? (
                                            <section className="gq-results" data-coach-deck-results="true" aria-label="Coach Deck Graded Results">
                                                <div className="gq-results__hero">
                                                    <span className="tc-label">Server-Graded Coach Deck Score</span>
                                                    <h2 className="gq-results__score">
                                                        {`${coachResult.correctCount} Of ${coachResult.totalQuestions} Correct (${Math.round((coachResult.correctCount / Math.max(1, coachResult.totalQuestions)) * 100)}%)`}
                                                    </h2>
                                                    <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                                                        {`Submitted As ${coachResult.displayName || 'Player'}${coachResult.elapsedMs ? ` - Time ${formatElapsedSeconds(coachResult.elapsedMs)}` : ''}`}
                                                    </p>
                                                </div>

                                                <section
                                                    className="gq-breakdown"
                                                    data-coach-deck-leaderboard="true"
                                                    aria-label="Class Leaderboard"
                                                >
                                                    <span className="tc-label">Class Leaderboard</span>
                                                    {coachDeckLeaderboard.length > 0 ? (
                                                        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                            {coachDeckLeaderboard.map((entry) => (
                                                                <li key={`lb-${entry.rank}-${entry.displayName}-${entry.createdAt || ''}`} className="gq-breakdown__row">
                                                                    <span style={{ color: '#f2f7ff', fontWeight: 700 }}>
                                                                        {`#${entry.rank} ${entry.displayName}`}
                                                                    </span>
                                                                    <span style={{ color: '#86daff', fontWeight: 700 }}>
                                                                        {`${entry.correctCount} / ${entry.totalQuestions} (${formatElapsedSeconds(entry.elapsedMs)})`}
                                                                    </span>
                                                                </li>
                                                            ))}
                                                        </ol>
                                                    ) : (
                                                        <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                                                            You Are First On This Class Leaderboard.
                                                        </p>
                                                    )}
                                                </section>

                                                {Array.isArray(coachResult.review) && coachResult.review.length > 0 ? (
                                                    <section className="gq-breakdown" aria-label="Answer Key And Explanations">
                                                        <span className="tc-label">Verified Answer Key</span>
                                                        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                                            {coachResult.review.map((item, idx) => (
                                                                <li
                                                                    key={item.questionId || idx}
                                                                    style={{
                                                                        padding: '10px 12px',
                                                                        borderRadius: '8px',
                                                                        border: item.wasCorrect ? '1px solid #4ade80' : '1px solid #ff5b6e',
                                                                        background: '#040d18',
                                                                        display: 'flex',
                                                                        flexDirection: 'column',
                                                                        gap: '6px',
                                                                    }}
                                                                >
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                                                        <span className="tc-label">{`Question ${idx + 1}`}</span>
                                                                        <strong className={item.wasCorrect ? 'tc-ink--green' : 'tc-ink--red'}>
                                                                            {item.wasCorrect ? 'Correct' : 'Missed'}
                                                                        </strong>
                                                                    </div>
                                                                    <p style={{ margin: 0, color: '#f2f7ff', fontWeight: 700, fontSize: '14px' }}>
                                                                        <TriviaCardText text={item.question} formatText={toTitleCase} cardStyle="mini" />
                                                                    </p>
                                                                    <p style={{ margin: 0, color: '#4ade80', fontSize: '13px', fontWeight: 700 }}>
                                                                        {`Correct Answer: ${item.options?.[item.correctIndex] || ''}`}
                                                                    </p>
                                                                    {item.explanation ? (
                                                                        <>
                                                                            <p style={{ margin: 0, color: '#bdd0e2', fontSize: '13px' }}>
                                                                                <TriviaCardText text={item.explanation} formatText={toTitleCase} cardStyle="mini" />
                                                                            </p>
                                                                            <TriviaFormulaPill
                                                                                question={item.question}
                                                                                explanation={item.explanation}
                                                                                category={item.category}
                                                                            />
                                                                        </>
                                                                    ) : null}
                                                                </li>
                                                            ))}
                                                        </ol>
                                                    </section>
                                                ) : null}

                                                <div className="gq-share-actions">
                                                    <TriviaGlassAction
                                                        label="Copy Coach Deck Link"
                                                        ink="green"
                                                        onClick={() => {
                                                            const url = `${shareOrigin}/hub/trivia/group-quiz?deck=${encodeURIComponent(activeCoachDeck?.slug || rawDeckSlug)}`;
                                                            void handleCopyText(url, setCoachCopyNotice, 'Coach Deck Link Copied.');
                                                        }}
                                                    />
                                                    <TriviaGlassAction
                                                        label="Retake Coach Deck"
                                                        ink="blue"
                                                        onClick={() => {
                                                            setCoachResult(null);
                                                            setCoachAnswersById({});
                                                            setCoachCurrentIndex(0);
                                                            setCoachSubmitError('');
                                                            coachStartMsRef.current = Date.now();
                                                        }}
                                                    />
                                                </div>
                                                {coachCopyNotice ? (
                                                    <p role="status" aria-live="polite" className="tc-ink--green" style={{ margin: 0, fontSize: '13px', fontWeight: 700 }}>
                                                        {coachCopyNotice}
                                                    </p>
                                                ) : null}
                                            </section>
                                        ) : currentCoachQuestion ? (
                                            <section className="gq-player" data-coach-deck-player="true" aria-label="Active Coach Deck Question">
                                                {!signedInUser ? (
                                                    <label className="gq-label">
                                                        <span>Your Name For The Class Leaderboard (Optional)</span>
                                                        <input
                                                            type="text"
                                                            className="gq-input"
                                                            value={coachStudentName}
                                                            onChange={(e) => setCoachStudentName(e.target.value)}
                                                            maxLength={32}
                                                            placeholder="Student Or Table Name"
                                                        />
                                                    </label>
                                                ) : null}
                                                <div className="trivia-play-topbar">
                                                    <div className="trivia-play-topbar__row">
                                                        <span className="trivia-play-topbar__count">
                                                            {`Question ${coachCurrentIndex + 1} Of ${coachDeckQuestions.length}`}
                                                        </span>
                                                        <div className="trivia-play-topbar__badges">
                                                            <span className="trivia-play-topbar__badge tc-ink--cyan">
                                                                {TRAINING_SPOT_MAP[currentCoachQuestion.category]?.categoryLabel || toTitleCase(String(currentCoachQuestion.category || 'Poker').replace(/_/g, ' '))}
                                                            </span>
                                                            <span className="trivia-play-topbar__badge tc-ink--blue">
                                                                {`${Object.keys(coachAnswersById).length} Answered`}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <TriviaQuestionProgress
                                                        total={coachDeckQuestions.length}
                                                        currentIndex={coachCurrentIndex}
                                                        outcomes={coachDeckQuestions.map((q) => (coachAnswersById[q.id] !== undefined ? 'answered' : null))}
                                                        label={`Question ${coachCurrentIndex + 1} Of ${coachDeckQuestions.length}`}
                                                    />
                                                </div>

                                                <h2 className="gq-question">
                                                    <TriviaCardText text={currentCoachQuestion.question} formatText={toTitleCase} structured />
                                                </h2>

                                                <div className="gq-options" role="group" aria-label="Coach Deck Answer Options">
                                                    {currentCoachQuestion.options.map((option, idx) => (
                                                        <TriviaAnswerOption
                                                            key={`${currentCoachQuestion.id}-${idx}`}
                                                            index={idx}
                                                            option={toTitleCase(option)}
                                                            rawOption={option}
                                                            formatText={toTitleCase}
                                                            selectedAnswer={currentCoachSelected}
                                                            correctIndex={-1}
                                                            showResult={false}
                                                            disabled={coachSubmitting}
                                                            onSelect={handleSelectCoachOption}
                                                        />
                                                    ))}
                                                </div>

                                                {coachSubmitError ? (
                                                    <p role="alert" className="trivia-console-copy tc-ink--red" style={{ margin: 0 }}>
                                                        {coachSubmitError}
                                                    </p>
                                                ) : null}

                                                <div className="gq-share-actions">
                                                    {coachCurrentIndex > 0 ? (
                                                        <TriviaGlassAction
                                                            label="Previous Question"
                                                            ink="blue"
                                                            disabled={coachSubmitting}
                                                            onClick={() => setCoachCurrentIndex((prev) => Math.max(0, prev - 1))}
                                                        />
                                                    ) : null}
                                                    {currentCoachSelected !== null ? (
                                                        <TriviaGlassAction
                                                            label={coachSubmitting
                                                                ? 'Grading Deck...'
                                                                : coachCurrentIndex + 1 >= coachDeckQuestions.length
                                                                    ? 'Submit Deck For Grading'
                                                                    : 'Next Question'}
                                                            ink="green"
                                                            disabled={coachSubmitting}
                                                            onClick={handleAdvanceCoachQuestion}
                                                        />
                                                    ) : null}
                                                </div>

                                                <section
                                                    className="gq-breakdown"
                                                    data-coach-deck-leaderboard="true"
                                                    aria-label="Class Leaderboard"
                                                >
                                                    <span className="tc-label">Class Leaderboard</span>
                                                    {coachDeckLeaderboard.length > 0 ? (
                                                        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                            {coachDeckLeaderboard.slice(0, 10).map((entry) => (
                                                                <li key={`pre-lb-${entry.rank}-${entry.displayName}-${entry.createdAt || ''}`} className="gq-breakdown__row">
                                                                    <span style={{ color: '#f2f7ff', fontWeight: 700 }}>
                                                                        {`#${entry.rank} ${entry.displayName}`}
                                                                    </span>
                                                                    <span style={{ color: '#86daff', fontWeight: 700 }}>
                                                                        {`${entry.correctCount} / ${entry.totalQuestions} (${formatElapsedSeconds(entry.elapsedMs)})`}
                                                                    </span>
                                                                </li>
                                                            ))}
                                                        </ol>
                                                    ) : (
                                                        <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0 }}>
                                                            Complete This Deck To Post The First Score On The Class Leaderboard.
                                                        </p>
                                                    )}
                                                </section>
                                            </section>
                                        ) : null}
                                    </div>
                                ) : !isPlayerMode ? (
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

                                        <section className="gq-share-box" data-save-coach-deck="true" aria-label="Save Persistent Coach Study Deck">
                                            <span className="tc-label">Persistent Coach & Study-Group Deck</span>
                                            <p className="trivia-console-copy tc-ink--silver" style={{ margin: 0, fontSize: '13px' }}>
                                                Save A Permanent Server-Graded Study Deck With Its Own Short Link And Persistent Class Leaderboard.
                                            </p>
                                            <div className="gq-field-grid">
                                                <label className="gq-label">
                                                    <span>Deck Description (Optional)</span>
                                                    <input
                                                        type="text"
                                                        className="gq-input"
                                                        value={coachDescription}
                                                        onChange={(e) => setCoachDescription(e.target.value)}
                                                        maxLength={240}
                                                        placeholder="Weekly Study Group Assignment"
                                                    />
                                                </label>
                                                <label className="gq-label">
                                                    <span>Category Focus</span>
                                                    <select
                                                        className="gq-input"
                                                        value={coachCategory}
                                                        onChange={(e) => setCoachCategory(e.target.value)}
                                                    >
                                                        <option value="all">All Verified Categories</option>
                                                        {Object.entries(TRAINING_SPOT_MAP).map(([catKey, meta]) => (
                                                            <option key={catKey} value={catKey}>{meta.categoryLabel}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                            </div>
                                            <div className="gq-field-grid">
                                                <label className="gq-label">
                                                    <span>Difficulty</span>
                                                    <select
                                                        className="gq-input"
                                                        value={coachDifficulty}
                                                        onChange={(e) => setCoachDifficulty(e.target.value)}
                                                    >
                                                        {COACH_DECK_DIFFICULTIES.map((diff) => (
                                                            <option key={diff.id} value={diff.id}>{diff.label}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                                <label className="gq-label">
                                                    <span>Deck Length</span>
                                                    <select
                                                        className="gq-input"
                                                        value={coachCount}
                                                        onChange={(e) => setCoachCount(Number(e.target.value) || 10)}
                                                    >
                                                        {COACH_DECK_COUNTS.map((cnt) => (
                                                            <option key={cnt} value={cnt}>{`${cnt} Questions`}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                            </div>
                                            {coachDeckSaveError ? (
                                                <p role="alert" className="trivia-console-copy tc-ink--red" style={{ margin: 0, fontSize: '13px' }}>
                                                    {coachDeckSaveError}
                                                </p>
                                            ) : null}
                                            <div className="gq-share-actions">
                                                {signedInUser ? (
                                                    <TriviaGlassAction
                                                        label={savingCoachDeck ? 'Saving Coach Deck...' : 'Save As Coach Deck'}
                                                        ink="green"
                                                        disabled={savingCoachDeck}
                                                        data-save-coach-deck-btn="true"
                                                        onClick={() => void handleSaveAsCoachDeck()}
                                                    />
                                                ) : (
                                                    <Link
                                                        href="/auth/login?redirect=/hub/trivia/group-quiz"
                                                        className="tc-word tc-ink--cyan gq-inline-link"
                                                    >
                                                        Sign In To Save Coach Deck
                                                    </Link>
                                                )}
                                            </div>
                                            {savedCoachDeck ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                    <code className="gq-share-url" data-coach-deck-share-url="true">
                                                        {`${shareOrigin}${savedCoachDeck.shareUrl}`}
                                                    </code>
                                                    <div className="gq-share-actions">
                                                        <TriviaGlassAction
                                                            label="Copy Coach Link"
                                                            ink="blue"
                                                            onClick={() => void handleCopyText(
                                                                `${shareOrigin}${savedCoachDeck.shareUrl}`,
                                                                setCoachCopyNotice,
                                                                'Permanent Coach Deck Link Copied.',
                                                            )}
                                                        />
                                                        <TriviaGlassAction
                                                            label="Open Coach Deck"
                                                            ink="green"
                                                            onClick={() => router.push(savedCoachDeck.shareUrl)}
                                                        />
                                                    </div>
                                                </div>
                                            ) : null}
                                            {coachCopyNotice ? (
                                                <p role="status" aria-live="polite" className="tc-ink--green" style={{ margin: 0, fontSize: '13px', fontWeight: 700 }}>
                                                    {coachCopyNotice}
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
