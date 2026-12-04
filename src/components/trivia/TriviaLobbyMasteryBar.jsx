import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { authedFetch } from '../../lib/authUtils';
import { formatTriviaDisplayNumber } from '../../lib/trivia/formatTriviaDisplayNumber';
import { toTitleCase } from '../../lib/trivia/titleCase';
import styles from './TriviaLobbyMasteryBar.module.css';

export const REVENGE_QUEUE_STORAGE_KEY = 'sp.trivia.revenge-queue.v1';
const MASTERY_CACHE_TTL_MS = 20_000;
const masteryFetchCache = new Map();

export const CATEGORY_MODE_ROUTES = Object.freeze({
    gto_scenarios: Object.freeze({ label: 'GTO Scenarios', route: '/hub/trivia/gto' }),
    gto_theory: Object.freeze({ label: 'GTO Theory', route: '/hub/trivia/gto' }),
    icm_chip_ev: Object.freeze({ label: 'ICM And Chip EV', route: '/hub/trivia/icm' }),
    mtt_situations: Object.freeze({ label: 'MTT Strategy', route: '/hub/trivia/mtt' }),
    cash_game_situations: Object.freeze({ label: 'Cash Games', route: '/hub/trivia/cash' }),
    rule_knowledge: Object.freeze({ label: 'Poker Rules', route: '/hub/trivia/rules' }),
    poker_history: Object.freeze({ label: 'Poker History', route: '/hub/trivia/history' }),
    famous_hands: Object.freeze({ label: 'Famous Hands', route: '/hub/trivia/history' }),
    player_profiles: Object.freeze({ label: 'Player Profiles', route: '/hub/trivia/pro' }),
    tournament_facts: Object.freeze({ label: 'Tournament Facts', route: '/hub/trivia/pro' }),
});

function categoryMeta(category) {
    const key = typeof category === 'string' ? category.trim() : '';
    if (key && Object.prototype.hasOwnProperty.call(CATEGORY_MODE_ROUTES, key)) {
        return CATEGORY_MODE_ROUTES[key];
    }
    return {
        label: toTitleCase(key.replaceAll('_', ' ')) || 'Poker Trivia',
        route: '/hub/trivia/mixed',
    };
}

export function readLocalRevengeMap(userId, storage = null) {
    const store = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store || typeof store.getItem !== 'function') return {};
    try {
        const raw = store.getItem(REVENGE_QUEUE_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
        if (!cleanUserId) return {};
        const scoped = parsed[cleanUserId];
        if (scoped && typeof scoped === 'object' && !Array.isArray(scoped)) {
            return scoped;
        }
        return {};
    } catch (_err) {
        return {};
    }
}

/**
 * Pure helper computing top answered categories and the #1 Leak (lowest accuracy
 * category with at least 3 answered questions) with zero fabricated numbers.
 */
export function computeLobbyMasteryRadar(categoryRows, { revengeCount = 0 } = {}) {
    const normalized = [];
    for (const row of Array.isArray(categoryRows) ? categoryRows : []) {
        if (!row || typeof row !== 'object') continue;
        const category = typeof row.category === 'string' ? row.category.trim() : '';
        if (!category) continue;
        const total = Math.max(0, Math.floor(Number(row.total_answered ?? row.total) || 0));
        if (total < 1) continue;
        const correct = Math.min(total, Math.max(0, Math.floor(Number(row.correct_count ?? row.correct) || 0)));
        const accuracyPct = Math.round((correct / total) * 100);
        const meta = categoryMeta(category);
        normalized.push({
            category,
            label: meta.label,
            route: meta.route,
            total,
            correct,
            accuracyPct,
        });
    }

    const topCategories = normalized
        .slice()
        .sort((a, b) => {
            if (b.total !== a.total) return b.total - a.total;
            if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
            return a.category.localeCompare(b.category);
        })
        .slice(0, 3);

    const leakCandidates = normalized
        .filter((item) => item.total >= 3)
        .sort((a, b) => {
            if (a.accuracyPct !== b.accuracyPct) return a.accuracyPct - b.accuracyPct;
            if (b.total !== a.total) return b.total - a.total;
            return a.category.localeCompare(b.category);
        });

    return {
        hasData: normalized.length > 0,
        topCategories,
        primaryLeak: leakCandidates[0] || null,
        revengeCount: Math.max(0, Math.floor(Number(revengeCount) || 0)),
    };
}

function fetchDeduplicatedMastery(userId) {
    const cacheKey = String(userId || '');
    const now = Date.now();
    const cached = masteryFetchCache.get(cacheKey);
    if (cached && cached.promise) return cached.promise;
    if (cached && cached.receivedAt && (now - cached.receivedAt) < MASTERY_CACHE_TTL_MS) {
        return Promise.resolve(cached.data);
    }

    const promise = Promise.allSettled([
        supabase
            .from('trivia_category_mastery')
            .select('category, total_answered, correct_count')
            .eq('user_id', userId)
            .order('total_answered', { ascending: false })
            .limit(12),
        authedFetch('/api/trivia/study-misses?limit=50', {
            method: 'GET',
            cache: 'no-store',
        }).then(async (resp) => {
            if (!resp.ok) return null;
            return resp.json().catch(() => null);
        }),
    ])
        .then(([masteryRes, missesRes]) => {
            const categoryRows = masteryRes.status === 'fulfilled' && !masteryRes.value?.error && Array.isArray(masteryRes.value?.data)
                ? masteryRes.value.data
                : [];
            const missesPayload = missesRes.status === 'fulfilled' && missesRes.value?.success === true
                ? missesRes.value
                : null;
            const revengeMap = readLocalRevengeMap(userId);
            let revengeCount = 0;
            if (missesPayload && Array.isArray(missesPayload.items) && missesPayload.items.length > 0) {
                revengeCount = missesPayload.items.filter((item) => {
                    const entry = revengeMap[item?.questionId];
                    return !(entry && Number(entry.consecutiveCorrect) >= 2);
                }).length;
            } else if (missesPayload && Number.isFinite(Number(missesPayload.totalMissed))) {
                revengeCount = Math.max(0, Math.floor(Number(missesPayload.totalMissed)));
            }
            const data = { categoryRows, revengeCount };
            masteryFetchCache.set(cacheKey, { data, receivedAt: Date.now(), promise: null });
            return data;
        })
        .catch(() => {
            masteryFetchCache.delete(cacheKey);
            return { categoryRows: [], revengeCount: 0 };
        });

    masteryFetchCache.set(cacheKey, { data: null, receivedAt: 0, promise });
    return promise;
}

/**
 * Compact #SMARTERDESIGN Leak Finder & Mastery Radar rail mounted on the Trivia
 * Lobby. Highlights real top categories, #1 Leak (with >=3 answers) + 1-tap
 * "Fix Your Leak" link, and waiting "Revenge Queue" hands with zero fake numbers.
 */
export default function TriviaLobbyMasteryBar({ userId = null, authLoading = false }) {
    const [rawRows, setRawRows] = useState([]);
    const [revengeCount, setRevengeCount] = useState(0);
    const [status, setStatus] = useState('idle');

    useEffect(() => {
        if (authLoading) return undefined;
        if (!userId) {
            setRawRows([]);
            setRevengeCount(0);
            setStatus('guest');
            return undefined;
        }
        let cancelled = false;
        setRawRows([]);
        setRevengeCount(0);
        setStatus('loading');
        fetchDeduplicatedMastery(userId).then((result) => {
            if (cancelled) return;
            setRawRows(result.categoryRows || []);
            setRevengeCount(result.revengeCount || 0);
            setStatus('ready');
        });
        return () => {
            cancelled = true;
        };
    }, [authLoading, userId]);

    const summary = useMemo(
        () => computeLobbyMasteryRadar(rawRows, { revengeCount }),
        [rawRows, revengeCount],
    );

    if (authLoading || status === 'loading') {
        return null;
    }

    if (!summary.hasData && summary.revengeCount === 0) {
        return (
            <section
                className={styles.wrap}
                aria-label="Leak Finder And Mastery Radar"
                data-lobby-mastery-bar="true"
                data-mastery-state="empty"
            >
                <div className={styles.emptyRail}>
                    <div className={styles.emptyCopy}>
                        <span className={styles.eyebrow}>Leak Finder And Mastery Radar</span>
                        <p className={styles.emptyText}>Play A Round To Unlock Your Leak Radar</p>
                    </div>
                    <Link href="/hub/trivia/daily" className={styles.actionLink}>
                        Play Daily Trivia
                    </Link>
                </div>
            </section>
        );
    }

    return (
        <section
            className={styles.wrap}
            aria-label="Leak Finder And Mastery Radar"
            data-lobby-mastery-bar="true"
            data-mastery-state="active"
        >
            <div className={styles.rail}>
                <div className={styles.head}>
                    <span className={styles.eyebrow}>Leak Finder And Mastery Radar</span>
                    {summary.primaryLeak ? (
                        <span className={styles.leakBadge} data-primary-leak={summary.primaryLeak.category}>
                            {`#1 Leak: ${summary.primaryLeak.label} (${summary.primaryLeak.accuracyPct}%)`}
                        </span>
                    ) : null}
                </div>

                {summary.topCategories.length > 0 ? (
                    <div className={styles.categories} role="list" aria-label="Top Mastery Categories">
                        {summary.topCategories.map((cat) => {
                            const isWeak = cat.accuracyPct < 60;
                            const isStrong = cat.accuracyPct >= 80;
                            const toneClass = isStrong
                                ? styles.fillGreen
                                : isWeak
                                    ? styles.fillRed
                                    : styles.fillBlue;
                            return (
                                <div key={cat.category} className={styles.catChip} role="listitem">
                                    <div className={styles.catTop}>
                                        <span className={styles.catLabel}>{cat.label}</span>
                                        <span className={styles.catPct}>{cat.accuracyPct}%</span>
                                    </div>
                                    <div className={styles.track} aria-hidden="true">
                                        <div
                                            className={`${styles.fill} ${toneClass}`}
                                            style={{ width: `${Math.max(6, Math.min(100, cat.accuracyPct))}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : null}

                <div className={styles.actions}>
                    {summary.primaryLeak ? (
                        <Link
                            href={summary.primaryLeak.route}
                            prefetch={false}
                            className={`${styles.actionLink} ${styles.actionPrimary}`}
                            data-fix-leak-link="true"
                        >
                            Fix Your Leak
                        </Link>
                    ) : null}
                    {summary.primaryLeak ? (
                        <Link
                            href={`/hub/trivia/study?category=${encodeURIComponent(summary.primaryLeak.category)}&drill=1`}
                            prefetch={false}
                            className={styles.actionLink}
                            data-recommended-next-drill="true"
                        >
                            {`Recommended Drill: ${summary.primaryLeak.label}`}
                        </Link>
                    ) : null}
                    {summary.revengeCount > 0 ? (
                        <Link
                            href="/hub/trivia/study?queue=revenge"
                            prefetch={false}
                            className={`${styles.actionLink} ${styles.actionRevenge}`}
                            data-revenge-queue-link="true"
                        >
                            {`Revenge Queue (${formatTriviaDisplayNumber(summary.revengeCount)})`}
                        </Link>
                    ) : null}
                    <Link href="/hub/trivia/stats" prefetch={false} className={styles.actionLink}>
                        Full Mastery Report
                    </Link>
                </div>
            </div>
        </section>
    );
}
