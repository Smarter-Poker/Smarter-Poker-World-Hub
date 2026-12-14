import { useEffect, useMemo, useState } from 'react';
import { getAccessToken, getAuthUser } from '../../../lib/authUtils';
import { useAvatar } from '../../../contexts/AvatarContext';
import { formatTriviaDisplayNumber } from '../../../lib/trivia/formatTriviaDisplayNumber';
import { isValidTriviaUuid } from '../../../lib/trivia/socialGrowthHelpers.mjs';
import {
    loadStudyBookmarks,
    saveStudyBookmarks,
    toggleStudyBookmark,
} from '../../../lib/trivia/studySpacedRepetition.mjs';
import { buildSpoilerFreeSpotShareText } from '../../../lib/trivia/referralAttribution.mjs';

export default function Phase9RunReview({ questions = [], settlement, title = 'Missed Questions' }) {
    const { user: avatarUser } = useAvatar();
    const activeUserId = avatarUser?.id || getAuthUser()?.id || null;
    const [open, setOpen] = useState(false);
    const [bookmarkedIds, setBookmarkedIds] = useState(() => new Set());
    const [copiedSpotId, setCopiedSpotId] = useState('');

    useEffect(() => {
        if (!activeUserId) {
            setBookmarkedIds(new Set());
            return;
        }
        const saved = loadStudyBookmarks(activeUserId);
        setBookmarkedIds(new Set(saved.map((entry) => entry.questionId)));
    }, [activeUserId]);

    const missed = useMemo(() => {
        const roster = new Map((Array.isArray(questions) ? questions : []).map(question => [question?.id, question]));
        return (Array.isArray(settlement?.perQuestion) ? settlement.perQuestion : [])
            .filter(verdict => verdict && verdict.wasCorrect !== true && verdict.outcome !== 'voided')
            .map((verdict, index) => {
                const question = roster.get(verdict.questionId);
                const correctIndex = Number(verdict.correctDisplayIndex);
                const options = Array.isArray(question?.options) ? question.options : [];
                return {
                    id: verdict.questionId || `missed-${index}`,
                    question: question?.question || 'Question Text Unavailable',
                    options,
                    correctIndex: Number.isInteger(correctIndex) ? correctIndex : -1,
                    category: question?.category || 'general',
                    difficulty: question?.difficulty || 'medium',
                    correctAnswer: options.length > 0 && Number.isInteger(correctIndex)
                        ? options[correctIndex]
                        : 'Answer Unavailable',
                    explanation: verdict.explanation || question?.explanation || null,
                };
            });
    }, [questions, settlement]);

    const handleToggleBookmark = (item) => {
        const uid = activeUserId || getAuthUser()?.id;
        if (!uid || !item?.id || !Array.isArray(item.options) || item.options.length < 2 || item.correctIndex < 0) return;
        const existing = loadStudyBookmarks(uid);
        const { items: next } = toggleStudyBookmark(existing, {
            questionId: item.id,
            question: item.question,
            options: item.options,
            correctIndex: item.correctIndex,
            category: item.category,
            difficulty: item.difficulty,
            explanation: item.explanation || '',
        });
        saveStudyBookmarks(uid, next);
        const isNowBookmarked = next.some((entry) => entry.questionId === item.id);
        setBookmarkedIds(new Set(next.map((entry) => entry.questionId)));
        if (isValidTriviaUuid(item.id)) {
            const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
            const headers = { 'Content-Type': 'application/json' };
            if (typeof token === 'string' && token.trim()) {
                headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token.trim()}`;
            }
            fetch('/api/trivia/study-srs', {
                method: 'POST',
                headers,
                credentials: 'same-origin',
                body: JSON.stringify({
                    action: 'bookmark',
                    questionId: item.id,
                    bookmarked: isNowBookmarked,
                }),
            }).catch(() => {});
        }
    };

    const handleShareSpot = async (item) => {
        const text = buildSpoilerFreeSpotShareText({
            question: item.question,
            options: item.options,
            categoryLabel: 'Poker Trivia',
        });
        if (!text) return;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setCopiedSpotId(item.id);
                window.setTimeout(() => setCopiedSpotId(''), 2200);
            }
        } catch {
            setCopiedSpotId('');
        }
    };

    if (missed.length === 0) return null;
    return (
        <section className="trivia-challenge-review" aria-labelledby="phase9-run-review-title">
            <h3 id="phase9-run-review-title">{title}</h3>
            <button
                type="button"
                className="trivia-challenge-action"
                onClick={() => setOpen(value => !value)}
                aria-expanded={open}
                aria-controls="phase9-run-review-list"
            >
                {open ? 'Hide Review' : `Review ${formatTriviaDisplayNumber(missed.length)} Missed`}
            </button>
            {open && (
                <ol id="phase9-run-review-list" className="trivia-challenge-list phase9-review-list">
                    {missed.map(item => {
                        const isSaved = bookmarkedIds.has(item.id);
                        return (
                            <li key={item.id}>
                                <p>{item.question}</p>
                                <p><strong>Correct Answer:</strong> {item.correctAnswer}</p>
                                {item.explanation && <p>{item.explanation}</p>}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                                    {item.options.length >= 2 && item.correctIndex >= 0 ? (
                                        <button
                                            type="button"
                                            data-bookmark-question="true"
                                            className="trivia-challenge-action"
                                            style={{ minHeight: 44, padding: '6px 12px', fontSize: 12 }}
                                            onClick={() => handleToggleBookmark(item)}
                                        >
                                            {isSaved ? 'Saved In Study Deck' : 'Save To Study Deck'}
                                        </button>
                                    ) : null}
                                    {item.options.length >= 2 ? (
                                        <button
                                            type="button"
                                            data-share-poker-spot="true"
                                            className="trivia-challenge-action"
                                            style={{ minHeight: 44, padding: '6px 12px', fontSize: 12 }}
                                            onClick={() => void handleShareSpot(item)}
                                        >
                                            {copiedSpotId === item.id ? 'Spot Copied' : 'Share This Poker Spot'}
                                        </button>
                                    ) : null}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}
