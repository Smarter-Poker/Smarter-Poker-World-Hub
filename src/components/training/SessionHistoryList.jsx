/**
 * SESSION HISTORY LIST — Past Training Sessions
 * Fetches and displays recent sessions with GTOW score, hand count, and EV loss
 */

import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { authedFetch } from '../../lib/authUtils';
import { formatSignedScore, getArenaScoreColor } from '../../engines/GTOScoreEngine';
import { countLabel } from '../../lib/format/countLabel.mjs';

export default function SessionHistoryList({ gameId, userId, limit = 10 }) {
    const [sessions, setSessions] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchSessions = useCallback(async () => {
        if (!userId || !gameId) {
            setSessions(null);
            setError(null);
            setLoading(false);
            return;
        }
        setSessions(null);
        setError(null);
        setLoading(true);
        try {
            const params = new URLSearchParams({ gameId, limit: limit.toString() });
            const res = await authedFetch(`/api/training/get-sessions?${params}`);
            const data = await res.json();
            if (!res.ok || data?.success !== true || !Array.isArray(data.sessions)) {
                throw new Error(`session history unavailable (${res.status})`);
            }
            setSessions(data.sessions);
        } catch (err) {
            setSessions(null);
            setError('Session history is temporarily unavailable.');
            console.warn('[SessionHistory] Fetch error:', err.message);
        } finally {
            setLoading(false);
        }
    }, [gameId, userId, limit]);

    useEffect(() => { fetchSessions(); }, [fetchSessions]);

    if (!userId || !gameId) {
        return (
            <div style={styles.container} role="status">
                <div style={styles.title}>Session History</div>
                <div style={styles.empty}>
                    {!userId ? 'Sign In To View Session History.' : 'Choose A Training Game To View Session History.'}
                </div>
            </div>
        );
    }

    if (loading || (!error && sessions === null)) {
        return (
            <div style={styles.container}>
                <div style={styles.title}>Session History</div>
                <div style={styles.loading}>Loading Sessions...</div>
            </div>
        );
    }

    if (error || !Array.isArray(sessions)) {
        return (
            <div style={styles.container} role="alert">
                <div style={styles.title}>Session History</div>
                <div style={styles.error}>Session History Is Temporarily Unavailable.</div>
                <div style={styles.unavailableDetail}>No Empty History Was Assumed.</div>
                <button type="button" style={styles.retryButton} onClick={fetchSessions}>Retry</button>
            </div>
        );
    }

    if (sessions.length === 0) {
        return (
            <div style={styles.container}>
                <div style={styles.title}>Session History</div>
                <div style={styles.empty}>No Sessions Recorded Yet. Complete A Game To See Your History.</div>
            </div>
        );
    }

    return (
        <div style={styles.container}>
            <div style={styles.header}>
                <div style={styles.title}>Session History</div>
                <div style={styles.count}>{countLabel(sessions.length, 'Session')}</div>
            </div>

            <div style={styles.list}>
                {sessions.map((session, i) => {
                    // get-sessions owns legacy/current scale normalization and
                    // always returns the signed projection. Zero is a valid
                    // score, so it must never fall through to accuracy.
                    const signedScore = session.gtow_score_signed === null || session.gtow_score_signed === undefined
                        ? null
                        : Number(session.gtow_score_signed);
                    const hasSignedScore = signedScore !== null && Number.isFinite(signedScore);
                    const score = hasSignedScore ? formatSignedScore(signedScore) : '-';
                    const scoreColor = hasSignedScore ? getArenaScoreColor(signedScore) : '#64748b';
                    const measuredEvLoss = (Number(session.measured_ev_decisions) || 0) > 0
                        && session.total_ev_loss !== null
                        && session.total_ev_loss !== undefined
                        && Number.isFinite(Number(session.total_ev_loss))
                        ? Number(session.total_ev_loss)
                        : null;
                    const rawHandCount = session.hands_played ?? session.questions_answered;
                    const handCount = rawHandCount !== null
                        && rawHandCount !== undefined
                        && Number.isFinite(Number(rawHandCount))
                        ? Number(rawHandCount)
                        : null;
                    const date = new Date(session.created_at || session.completed_at);
                    const timeAgo = getTimeAgo(date);

                    return (
                        <motion.div
                            key={session.id || i}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.05 }}
                            style={styles.sessionRow}
                        >
                            {/* Score circle */}
                            <div style={{ ...styles.scoreCircle, borderColor: scoreColor }}>
                                <span style={{ color: scoreColor, fontWeight: 'bold', fontSize: 13 }}>
                                    {score}
                                </span>
                            </div>

                            {/* Session info */}
                            <div style={styles.sessionInfo}>
                                <div style={styles.sessionDate}>{timeAgo}</div>
                                <div style={styles.sessionMeta}>
                                    {handCount === null ? 'Hands Unavailable' : `${countLabel(handCount, 'Hand')}`}
                                    {measuredEvLoss !== null ? ` · ${measuredEvLoss.toFixed(3)} BB Measured EV Loss` : ' · EV Unmeasured'}
                                    {session.mistake_count ? ` · ${session.mistake_count} mistakes` : ''}
                                </div>
                            </div>

                            {/* Level / streak */}
                            <div style={styles.sessionRight}>
                                {session.level_passed !== undefined && (
                                    <span style={{
                                        ...styles.passBadge,
                                        background: session.level_passed ? 'rgba(56,189,248,0.15)' : 'rgba(239,68,68,0.15)',
                                        color: session.level_passed ? '#38bdf8' : '#ef4444',
                                        borderColor: session.level_passed ? 'rgba(56,189,248,0.3)' : 'rgba(239,68,68,0.3)',
                                    }}>
                                        {session.level_passed ? '✓' : '✕'}
                                    </span>
                                )}
                                {session.best_streak > 0 && (
                                    <span style={styles.streakBadge}>{session.best_streak}</span>
                                )}
                            </div>
                        </motion.div>
                    );
                })}
            </div>
        </div>
    );
}

function getTimeAgo(date) {
    const now = Date.now();
    const diff = now - date.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const styles = {
    container: {
        marginBottom: 16,
        padding: '12px 14px',
        background: 'rgba(0,0,0,0.15)',
        borderRadius: 0,
        border: '1px solid rgba(255,255,255,0.04)',
    },
    header: {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 10,
    },
    title: {
        fontSize: 12, fontWeight: 'bold', color: '#94a3b8',
        textTransform: 'uppercase', letterSpacing: 1,
    },
    count: { fontSize: 12, color: '#475569' },
    loading: { color: '#64748b', fontSize: 12, textAlign: 'center', padding: 16 },
    empty: { color: '#475569', fontSize: 12, textAlign: 'center', padding: 16, fontStyle: 'italic' },
    error: { color: '#86daff', fontSize: 12, fontWeight: 700, textAlign: 'center', padding: '16px 16px 4px' },
    unavailableDetail: { color: '#64748b', fontSize: 12, textAlign: 'center' },
    retryButton: {
        display: 'block', minHeight: 44, margin: '12px auto 4px', padding: '0 18px',
        border: '1px solid rgba(34, 211, 238, 0.55)', borderRadius: 8,
        background: 'rgba(34, 211, 238, 0.1)', color: '#e2e8f0',
        fontSize: 12, fontWeight: 700, cursor: 'pointer',
    },
    list: { display: 'flex', flexDirection: 'column', gap: 4 },
    sessionRow: {
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 10px', borderRadius: 8,
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.03)',
    },
    scoreCircle: {
        width: 38, height: 38, borderRadius: '50%',
        border: '2px solid', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.2)',
    },
    sessionInfo: { flex: 1 },
    sessionDate: { fontSize: 12, color: '#e2e8f0', fontWeight: 600 },
    sessionMeta: { fontSize: 12, color: '#64748b', marginTop: 1 },
    sessionRight: { display: 'flex', gap: 4, alignItems: 'center' },
    passBadge: {
        width: 22, height: 22, borderRadius: 6,
        border: '1px solid', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        fontSize: 12, fontWeight: 'bold',
    },
    streakBadge: { fontSize: 12, color: '#fca5a5' },
};
