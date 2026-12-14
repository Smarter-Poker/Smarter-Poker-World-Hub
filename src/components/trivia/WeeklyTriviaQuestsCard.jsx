import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getFreshAccessToken } from '../../lib/authUtils';
import { formatTriviaDisplayNumber } from '../../lib/trivia/formatTriviaDisplayNumber';

const FALLBACK_QUEST_LINKS = Object.freeze({
    daily_grinder: { href: '/hub/trivia/daily', label: 'Play Daily Trivia' },
    leak_crusher: { href: '/hub/trivia/study', label: 'Drill Study Leaks' },
    double_header_competitor: { href: '/hub/trivia/tournaments', label: 'Enter Tournaments' },
    double_header: { href: '/hub/trivia/tournaments', label: 'Enter Tournaments' },
    head_to_head_shark: { href: '/hub/trivia/pvp', label: 'Play 1v1 PvP' },
    h2h_shark: { href: '/hub/trivia/pvp', label: 'Play 1v1 PvP' },
});

function resolveQuestHref(quest) {
    const rawHref = quest?.ctaHref || quest?.href || quest?.actionHref || '';
    if (typeof rawHref === 'string' && rawHref.startsWith('/')) return rawHref;
    const key = String(quest?.id || quest?.key || '').trim().toLowerCase();
    return FALLBACK_QUEST_LINKS[key]?.href || '/hub/trivia';
}

function resolveQuestCtaLabel(quest) {
    const rawLabel = quest?.ctaLabel || quest?.actionLabel || '';
    if (typeof rawLabel === 'string' && rawLabel.trim()) return rawLabel.trim();
    const key = String(quest?.id || quest?.key || '').trim().toLowerCase();
    return FALLBACK_QUEST_LINKS[key]?.label || 'Open Mode';
}

function normalizeQuestItem(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    const target = Math.max(1, Math.trunc(Number(raw.target ?? raw.goal ?? raw.required ?? 1) || 1));
    const current = Math.max(0, Math.trunc(Number(raw.current ?? raw.progress ?? raw.count ?? 0) || 0));
    const clampedCurrent = Math.min(current, target);
    const completed = Boolean(raw.completed === true || current >= target);
    const pct = Math.max(0, Math.min(100, Math.round((clampedCurrent / target) * 100)));
    return {
        id: String(raw.id || raw.key || `quest-${index}`),
        title: String(raw.title || raw.name || 'Weekly Quest'),
        description: String(raw.description || raw.subtitle || ''),
        current: clampedCurrent,
        target,
        completed,
        pct,
        ctaHref: resolveQuestHref(raw),
        ctaLabel: resolveQuestCtaLabel(raw),
    };
}

export default function WeeklyTriviaQuestsCard({ userId = null, className = '' }) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [quests, setQuests] = useState([]);
    const [doubleHeaderDays, setDoubleHeaderDays] = useState(0);
    const [weekLabel, setWeekLabel] = useState('');

    useEffect(() => {
        if (!userId) {
            setQuests([]);
            setDoubleHeaderDays(0);
            setWeekLabel('');
            setError('');
            setLoading(false);
            return undefined;
        }

        const controller = new AbortController();
        let active = true;
        setLoading(true);
        setError('');

        (async () => {
            try {
                const headers = { Accept: 'application/json' };
                try {
                    const fresh = typeof getFreshAccessToken === 'function'
                        ? await getFreshAccessToken()
                        : (typeof getAccessToken === 'function' ? getAccessToken() : null);
                    if (typeof fresh === 'string' && fresh.trim()) {
                        headers.Authorization = fresh.startsWith('Bearer ') ? fresh : `Bearer ${fresh.trim()}`;
                    }
                } catch {
                    const fallbackToken = typeof getAccessToken === 'function' ? getAccessToken() : null;
                    if (typeof fallbackToken === 'string' && fallbackToken.trim()) {
                        headers.Authorization = fallbackToken.startsWith('Bearer ') ? fallbackToken : `Bearer ${fallbackToken.trim()}`;
                    }
                }
                if (!active || controller.signal.aborted) return;

                const response = await fetch('/api/trivia/weekly-quests', {
                    method: 'GET',
                    headers,
                    credentials: 'same-origin',
                    cache: 'no-store',
                    signal: controller.signal,
                });
                const payload = await response.json().catch(() => null);
                if (!active || controller.signal.aborted) return;

                if (!response.ok || !payload || (payload.success === false && payload.ok !== true)) {
                    throw new Error(payload?.error || 'weekly_quests_unavailable');
                }

                const rawQuests = Array.isArray(payload.quests)
                    ? payload.quests
                    : Array.isArray(payload.items)
                        ? payload.items
                        : [];
                const normalized = rawQuests.map(normalizeQuestItem).filter(Boolean);
                const dhDays = Math.max(
                    0,
                    Math.trunc(
                        Number(
                            payload.doubleHeaderDays
                            ?? payload.summary?.doubleHeaderDays
                            ?? payload.doubleHeader?.days
                            ?? 0,
                        ) || 0,
                    ),
                );
                const label = String(
                    payload.weekLabel
                    || payload.windowLabel
                    || (payload.weekStart && payload.weekEnd
                        ? `${payload.weekStart} To ${payload.weekEnd}`
                        : payload.weekStart || ''),
                ).trim();

                setQuests(normalized);
                setDoubleHeaderDays(dhDays);
                setWeekLabel(label);
            } catch (err) {
                if (!active || err?.name === 'AbortError' || controller.signal.aborted) return;
                setError('Weekly Quests Could Not Be Loaded Right Now.');
            } finally {
                if (active && !controller.signal.aborted) {
                    setLoading(false);
                }
            }
        })();

        return () => {
            active = false;
            controller.abort();
        };
    }, [userId]);

    if (!userId) return null;

    const completedCount = quests.filter((q) => q.completed).length;

    return (
        <section
            className={`trivia-progress-section ${className}`.trim()}
            data-weekly-trivia-quests="true"
            aria-labelledby="weekly-trivia-quests-title"
            style={{
                border: '1px solid #445e77',
                borderRadius: '10px',
                background: '#0a1829',
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <h2 id="weekly-trivia-quests-title" className="trivia-progress-heading" style={{ margin: 0 }}>
                        Weekly Trivia Quests
                    </h2>
                    <span style={{ color: '#bdd0e2', fontSize: '12px' }}>
                        {weekLabel
                            ? `Server-Verified Weekly Goals - ${weekLabel}`
                            : 'Server-Verified 7-Day Poker Trivia Goals'}
                    </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {doubleHeaderDays > 0 ? (
                        <span
                            data-double-header-badge="true"
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                border: '1px solid #4ade80',
                                background: '#040d18',
                                color: '#4ade80',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`Double-Header Active: ${formatTriviaDisplayNumber(doubleHeaderDays)} ${doubleHeaderDays === 1 ? 'Day' : 'Days'}`}
                        </span>
                    ) : null}
                    {quests.length > 0 ? (
                        <span
                            style={{
                                padding: '4px 10px',
                                borderRadius: '999px',
                                border: '1px solid #86daff',
                                background: '#040d18',
                                color: '#86daff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`${formatTriviaDisplayNumber(completedCount)} / ${formatTriviaDisplayNumber(quests.length)} Complete`}
                        </span>
                    ) : null}
                </div>
            </div>

            {loading ? (
                <p role="status" style={{ margin: 0, color: '#bdd0e2', fontSize: '13px' }}>
                    Loading Weekly Quests...
                </p>
            ) : error ? (
                <p role="alert" style={{ margin: 0, color: '#ff5b6e', fontSize: '13px' }}>
                    {error}
                </p>
            ) : quests.length === 0 ? (
                <p style={{ margin: 0, color: '#bdd0e2', fontSize: '13px' }}>
                    Play Daily Trivia, Drill Study Leaks, Enter Tournaments, Or Play 1v1 PvP To Advance Weekly Quests.
                </p>
            ) : (
                <ul
                    aria-label="Weekly Trivia Quest Progress"
                    style={{
                        listStyle: 'none',
                        margin: 0,
                        padding: 0,
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '10px',
                    }}
                >
                    {quests.map((quest) => (
                        <li
                            key={quest.id}
                            data-weekly-quest-id={quest.id}
                            data-quest-completed={quest.completed ? 'true' : 'false'}
                            style={{
                                border: quest.completed ? '1px solid #4ade80' : '1px solid #445e77',
                                borderRadius: '8px',
                                background: '#040d18',
                                padding: '10px 12px',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: '8px',
                            }}
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                    <strong style={{ color: '#f2f7ff', fontSize: '14px' }}>{quest.title}</strong>
                                    <span
                                        style={{
                                            color: quest.completed ? '#4ade80' : '#86daff',
                                            fontSize: '12px',
                                            fontWeight: 700,
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {quest.completed
                                            ? '\u2713 Complete'
                                            : `${formatTriviaDisplayNumber(quest.current)} / ${formatTriviaDisplayNumber(quest.target)}`}
                                    </span>
                                </div>
                                {quest.description ? (
                                    <p style={{ margin: 0, color: '#bdd0e2', fontSize: '12px', lineHeight: 1.4 }}>
                                        {quest.description}
                                    </p>
                                ) : null}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <div
                                    role="progressbar"
                                    aria-label={`${quest.title} Progress`}
                                    aria-valuemin={0}
                                    aria-valuemax={quest.target}
                                    aria-valuenow={quest.current}
                                    style={{
                                        width: '100%',
                                        height: '8px',
                                        borderRadius: '999px',
                                        background: '#050607',
                                        border: '1px solid #445e77',
                                        overflow: 'hidden',
                                    }}
                                >
                                    <div
                                        style={{
                                            width: `${quest.pct}%`,
                                            height: '100%',
                                            borderRadius: '999px',
                                            background: quest.completed ? '#4ade80' : '#86daff',
                                        }}
                                    />
                                </div>
                                <Link
                                    href={quest.ctaHref}
                                    prefetch={false}
                                    className={`tc-word ${quest.completed ? 'tc-ink--green' : 'tc-ink--blue'}`}
                                    style={{
                                        minHeight: '44px',
                                        padding: '0 12px',
                                        borderRadius: '6px',
                                        border: quest.completed ? '1px solid #4ade80' : '1px solid #445e77',
                                        background: '#050607',
                                        color: quest.completed ? '#4ade80' : '#86daff',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        textDecoration: 'none',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                    }}
                                >
                                    {quest.ctaLabel}
                                </Link>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
