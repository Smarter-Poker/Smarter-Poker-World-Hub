/**
 * The Smarter.Poker Test in the reader: one shared state per issue for both
 * quiz pages (pp. 34-35) and the board panel under the flipbook.
 *
 * Before 2026-12-23 each quiz page kept its picks in its own React state, so
 * a reader who turned the page, reloaded or came back lost every answer.
 * Now:
 *   - On first use the reader asks /api/news/magazine-quiz for the issue's
 *     board. A signed-in player who already took the test gets their saved
 *     picks back, and the questions stay locked (first attempt counts).
 *   - When every question is answered, a signed-in player's picks are sent
 *     once; the server scores them from the issue's own answer key and keeps
 *     the first attempt. A guest sees their score, which is not saved, with a
 *     prompt to sign in.
 * The browser never sends a score. Pinned by
 * __tests__/magazine-quiz-hands.law.test.mjs.
 */
import { useCallback, useEffect, useState } from 'react';
import { authedFetch } from '../../lib/authUtils';
import { quizQuestionKey } from '../../lib/magazine/magazineQuiz.mjs';

const EVENT = 'sp_magazine_quiz_state';
const stores = new Map();

function blank() {
    return {
        answers: {},
        status: 'idle', // idle | loading | ready | unavailable
        signedIn: false,
        locked: false,
        saving: false,
        saved: false,
        firstAttemptKept: false,
        board: null,
        error: '',
        allKeys: [],
    };
}

function read(issueKey) {
    return stores.get(issueKey) || blank();
}

function write(issueKey, patch) {
    const next = { ...read(issueKey), ...patch };
    stores.set(issueKey, next);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: { issueKey } }));
    return next;
}

async function readJson(res) {
    try {
        return await res.json();
    } catch {
        return {};
    }
}

function applyBoard(issueKey, body) {
    const you = body?.you || null;
    const patch = {
        status: 'ready',
        signedIn: Boolean(body?.signedIn),
        board: {
            entries: Array.isArray(body?.entries) ? body.entries : [],
            you,
            players: Number(body?.players) || 0,
            monthLabel: String(body?.monthLabel || ''),
        },
    };
    if (you && you.answers && typeof you.answers === 'object') {
        patch.answers = { ...you.answers };
        patch.locked = true;
    }
    return write(issueKey, patch);
}

async function loadBoard(issueKey) {
    write(issueKey, { status: 'loading', error: '' });
    try {
        const res = await authedFetch(`/api/news/magazine-quiz?issue=${encodeURIComponent(issueKey)}`);
        const body = await readJson(res);
        if (!res.ok || body?.success === false) {
            write(issueKey, { status: 'unavailable' });
            return;
        }
        const next = applyBoard(issueKey, body);
        // Picks finished while the board was loading go up now.
        const keys = Array.isArray(next.allKeys) ? next.allKeys : [];
        if (next.signedIn && !next.locked && keys.length && keys.every((k) => next.answers[k])) submit(issueKey, next.answers);
    } catch {
        write(issueKey, { status: 'unavailable' });
    }
}

async function submit(issueKey, answers) {
    write(issueKey, { saving: true, error: '' });
    try {
        // Only the picks go up; the server scores them.
        const res = await authedFetch('/api/news/magazine-quiz', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ issue: issueKey, answers }),
        });
        const body = await readJson(res);
        if (res.status === 401) {
            write(issueKey, { saving: false, signedIn: false });
            return;
        }
        if (!res.ok || body?.success === false) {
            write(issueKey, { saving: false, error: body?.error || 'Your Score Could Not Be Saved.' });
            return;
        }
        applyBoard(issueKey, body);
        write(issueKey, { saving: false, saved: Boolean(body.saved), firstAttemptKept: Boolean(body.firstAttemptKept) });
    } catch {
        write(issueKey, { saving: false, error: 'Your Score Could Not Be Saved.' });
    }
}

/** The question keys and answers of an issue's test, from a quiz page. */
export function quizKeysFromPage(page) {
    const all = Array.isArray(page?.meta?.allQuestions) ? page.meta.allQuestions : Array.isArray(page?.items) ? page.items : [];
    return all.slice(0, 4).map((q, i) => ({ key: quizQuestionKey(q, i), answer: String(q?.answerKey || q?.correctKey || '') }));
}

/**
 * Shared quiz state for one issue. `issueKey` is the issue slug (or id);
 * pass '' to stay offline (print, or no issue).
 */
export function useMagazineQuiz(issueKey) {
    const key = String(issueKey || '');
    const [state, setState] = useState(() => (key ? read(key) : blank()));

    useEffect(() => {
        if (!key || typeof window === 'undefined') return undefined;
        const onChange = (e) => {
            if (e?.detail?.issueKey === key) setState(read(key));
        };
        window.addEventListener(EVENT, onChange);
        setState(read(key));
        if (read(key).status === 'idle') loadBoard(key);
        return () => window.removeEventListener(EVENT, onChange);
    }, [key]);

    const pick = useCallback(
        (questionKey, optionKey, allKeys = []) => {
            if (!key) return;
            const current = read(key);
            if (current.locked || current.answers[questionKey]) return;
            const answers = { ...current.answers, [questionKey]: String(optionKey) };
            write(key, { answers, allKeys });
            const complete = allKeys.length > 0 && allKeys.every((k) => answers[k]);
            if (complete && current.signedIn && !current.saving) submit(key, answers);
        },
        [key]
    );

    return [state, pick];
}
