/**
 * Durable Client Quiz Progress Store (`quizProgressStore.mjs`)
 *
 * Prevents mid-quiz abandonment when reloading or navigating away during Daily
 * or category Trivia runs:
 * - Checkpoints `{ sessionId, mode, dayKey, questions, currentIndex, answers, savedAt }`
 *   in `sessionStorage` for every mode, plus a same-day `localStorage` backup
 *   for `daily`.
 * - Expires automatically after 12 hours (and across Chicago midnight for `daily`).
 * - Account-scoped (`userId` + `mode`) and never persists answer keys (`correct_index`).
 * - Clears immediately upon submit/settlement or explicit restart ("Start Fresh").
 */

export const QUIZ_PROGRESS_VERSION = 1;
export const QUIZ_PROGRESS_PREFIX = 'sp.trivia.quiz-progress.v1';
export const QUIZ_PROGRESS_TTL_MS = 12 * 60 * 60 * 1000;

const chicagoDayFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function getChicagoDayKey(nowMs = Date.now()) {
    const date = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
    const parts = chicagoDayFormatter.formatToParts(date);
    const pick = (type) => parts.find((p) => p.type === type)?.value || '';
    const year = pick('year');
    const month = pick('month');
    const day = pick('day');
    return year && month && day ? `${year}-${month}-${day}` : '';
}

function cleanId(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function resolveSessionStorage(override) {
    if (override !== undefined) return override;
    try {
        return typeof window !== 'undefined' ? window.sessionStorage : null;
    } catch {
        return null;
    }
}

function resolveLocalStorage(override) {
    if (override !== undefined) return override;
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
}

export function quizProgressStorageKey({ userId, mode } = {}) {
    const uid = cleanId(userId);
    const cleanMode = cleanId(mode).toLowerCase();
    if (!uid || !cleanMode) return '';
    return `${QUIZ_PROGRESS_PREFIX}:${encodeURIComponent(uid)}:${encodeURIComponent(cleanMode)}`;
}

function sanitizeStoredQuestions(questions) {
    if (!Array.isArray(questions)) return [];
    return questions
        .filter((q) => q && typeof q === 'object' && typeof q.id === 'string' && Array.isArray(q.options))
        .map((q) => {
            const copy = {
                id: q.id,
                question: typeof q.question === 'string' ? q.question : '',
                options: q.options.map((opt) => String(opt ?? '')),
            };
            if (typeof q.category === 'string') copy.category = q.category;
            if (typeof q.difficulty === 'string') copy.difficulty = q.difficulty;
            if (typeof q.state === 'string') copy.state = q.state;
            if (q.context && typeof q.context === 'object') copy.context = q.context;
            if (q.answerState && typeof q.answerState === 'object') copy.answerState = q.answerState;
            return copy;
        });
}

function sanitizeVerdicts(verdicts) {
    if (!verdicts || typeof verdicts !== 'object' || Array.isArray(verdicts)) return {};
    const out = {};
    for (const [k, v] of Object.entries(verdicts)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && idx >= 0 && v && typeof v === 'object') {
            out[idx] = v;
        }
    }
    return out;
}

export function saveQuizProgress(
    {
        userId,
        sessionId = null,
        mode,
        dayKey = '',
        questions,
        currentIndex = 0,
        answers = [],
        verdicts = {},
        correctCount = 0,
        streak = 0,
        savedAt = Date.now(),
    } = {},
    { sessionStorage, localStorage } = {},
) {
    const key = quizProgressStorageKey({ userId, mode });
    if (!key) return null;

    const cleanQuestions = sanitizeStoredQuestions(questions);
    if (cleanQuestions.length === 0) return null;

    const cleanIndex = Number.isInteger(currentIndex)
        ? Math.min(Math.max(0, currentIndex), cleanQuestions.length - 1)
        : 0;
    const cleanMode = cleanId(mode).toLowerCase();
    const resolvedSavedAt = Number.isFinite(savedAt) ? Math.trunc(savedAt) : Date.now();
    const resolvedDayKey = cleanId(dayKey) || getChicagoDayKey(resolvedSavedAt);

    const record = {
        version: QUIZ_PROGRESS_VERSION,
        userId: cleanId(userId),
        sessionId: cleanId(sessionId) || null,
        mode: cleanMode,
        dayKey: resolvedDayKey,
        questions: cleanQuestions,
        currentIndex: cleanIndex,
        answers: Array.isArray(answers) ? answers.slice(0, cleanQuestions.length) : [],
        verdicts: sanitizeVerdicts(verdicts),
        correctCount: Math.max(0, Math.trunc(Number(correctCount) || 0)),
        streak: Math.max(0, Math.trunc(Number(streak) || 0)),
        savedAt: resolvedSavedAt,
    };

    const serialized = JSON.stringify(record);
    const sStore = resolveSessionStorage(sessionStorage);
    const lStore = resolveLocalStorage(localStorage);

    let wroteAny = false;
    if (sStore?.setItem) {
        try {
            sStore.setItem(key, serialized);
            wroteAny = true;
        } catch {
            // Ignore quota/storage errors.
        }
    }
    if (cleanMode === 'daily' && lStore?.setItem) {
        try {
            lStore.setItem(key, serialized);
            wroteAny = true;
        } catch {
            // Ignore quota/storage errors.
        }
    }
    return wroteAny ? record : null;
}

export function clearQuizProgress({ userId, mode } = {}, { sessionStorage, localStorage } = {}) {
    const key = quizProgressStorageKey({ userId, mode });
    if (!key) return false;
    const sStore = resolveSessionStorage(sessionStorage);
    const lStore = resolveLocalStorage(localStorage);
    let cleared = false;
    if (sStore?.removeItem) {
        try {
            sStore.removeItem(key);
            cleared = true;
        } catch {
            // Ignore storage errors.
        }
    }
    if (lStore?.removeItem) {
        try {
            lStore.removeItem(key);
            cleared = true;
        } catch {
            // Ignore storage errors.
        }
    }
    return cleared;
}

function parseRawRecord(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function loadQuizProgress(
    {
        userId,
        mode,
        currentDayKey = '',
        nowMs = Date.now(),
    } = {},
    { sessionStorage, localStorage } = {},
) {
    const key = quizProgressStorageKey({ userId, mode });
    if (!key) return null;

    const cleanUid = cleanId(userId);
    const cleanMode = cleanId(mode).toLowerCase();
    const sStore = resolveSessionStorage(sessionStorage);
    const lStore = resolveLocalStorage(localStorage);

    let parsed = parseRawRecord(sStore?.getItem?.(key));
    if (!parsed && cleanMode === 'daily') {
        parsed = parseRawRecord(lStore?.getItem?.(key));
    }
    if (!parsed) return null;

    const invalidate = () => {
        clearQuizProgress({ userId: cleanUid, mode: cleanMode }, { sessionStorage: sStore, localStorage: lStore });
        return null;
    };

    if (
        parsed.version !== QUIZ_PROGRESS_VERSION
        || parsed.userId !== cleanUid
        || parsed.mode !== cleanMode
        || !Number.isFinite(parsed.savedAt)
    ) {
        return invalidate();
    }

    const ageMs = nowMs - parsed.savedAt;
    if (ageMs < -60_000 || ageMs > QUIZ_PROGRESS_TTL_MS) {
        return invalidate();
    }

    const expectedDay = cleanId(currentDayKey) || getChicagoDayKey(nowMs);
    if (cleanMode === 'daily' && expectedDay && parsed.dayKey !== expectedDay) {
        return invalidate();
    }

    const cleanQuestions = sanitizeStoredQuestions(parsed.questions);
    if (cleanQuestions.length === 0) {
        return invalidate();
    }

    const cleanIndex = Number(parsed.currentIndex);
    if (!Number.isInteger(cleanIndex) || cleanIndex < 0 || cleanIndex >= cleanQuestions.length) {
        return invalidate();
    }

    const answers = Array.isArray(parsed.answers) ? parsed.answers.slice(0, cleanQuestions.length) : [];
    const answeredCount = answers.filter((a) => Number.isInteger(a)).length;
    if (answeredCount >= cleanQuestions.length && cleanIndex >= cleanQuestions.length - 1) {
        return invalidate();
    }

    return {
        version: QUIZ_PROGRESS_VERSION,
        userId: cleanUid,
        sessionId: cleanId(parsed.sessionId) || null,
        mode: cleanMode,
        dayKey: cleanId(parsed.dayKey) || expectedDay,
        questions: cleanQuestions,
        currentIndex: cleanIndex,
        answers,
        verdicts: sanitizeVerdicts(parsed.verdicts),
        correctCount: Math.max(0, Math.trunc(Number(parsed.correctCount) || 0)),
        streak: Math.max(0, Math.trunc(Number(parsed.streak) || 0)),
        savedAt: Math.trunc(parsed.savedAt),
        resumeLabel: `Resumed At Question ${cleanIndex + 1} Of ${cleanQuestions.length}`,
        canStartFresh: cleanMode !== 'daily',
    };
}

export const DAILY_SEAT_TICKET_EARN_NOTE =
    'Score 7+/10 On Daily Trivia (Or Complete 3 Dailies In 7 Days) To Earn A Free Tournament Seat Ticket.';
