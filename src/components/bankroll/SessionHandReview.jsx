/**
 * SESSION HAND REVIEW
 * Futuristic Metal UI - Link analyzed hands to bankroll sessions
 */

import { useState, useEffect } from 'react';
import { Link2, ExternalLink, Search, Loader2, CheckCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { METAL, GRADIENTS, ANIMATIONS } from './metalStyles';
import { parseLedgerDay } from '../../lib/bankroll/localDates.mjs';
import { formatUsd, SESSION_CATEGORIES } from '../../lib/bankroll/ledgerReport.mjs';
import { describeAction } from '../../lib/bankroll/handActions.mjs';
import { formatCurrencyWithSign } from '../../lib/bankroll/currencyUtils';
import { Z_INDEX } from '../../lib/zIndexAuthority';


export default function SessionHandReview({ userId, displayEUR = false }) {
    const [recentHands, setRecentHands] = useState([]);
    const [recentSessions, setRecentSessions] = useState([]);
    const [linkingHand, setLinkingHand] = useState(null);
    const [selectedSession, setSelectedSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [loadError, setLoadError] = useState(null);
    const [linkError, setLinkError] = useState(null);

    // Signed out there is nothing to read: say so instead of sitting on
    // "Loading Hands" forever (?view=hand-review is a public address).
    useEffect(() => {
        if (userId) loadData();
        else setLoading(false);
    }, [userId]);

    const loadData = async () => {
        setLoading(true);
        setLoadError(null);

        // Fetch recent analyzed hands from Training Hub
        // 2026-08-15 CHECK 13 fix: this selected hand_id, created_at and
        // action — none exist on training_hand_history (real: hand_number,
        // played_at, action_sequence) — so the query 42703'd and the recent
        // hands list was empty forever. Rows are mapped back to the names the
        // render code uses, same pattern as the bankroll_ledger fix below.
        const { data: handsRaw, error: handsError } = await supabase
            .from('training_hand_history')
            .select('id, hand_number, played_at, position, action_sequence, result, notes, session_id')
            .eq('user_id', userId)
            .order('played_at', { ascending: false })
            .limit(20);
        const hands = (handsRaw || []).map(h => ({
            ...h,
            hand_id: h.hand_number != null ? String(h.hand_number) : null,
            created_at: h.played_at,
            action: describeAction(h.action_sequence),
        }));

        // Fetch recent bankroll sessions.
        // CHECK 13 (2026-08-14): this selected result/date/venue — none exist on
        // bankroll_ledger (real: net_result/entry_date/location_id) — so the
        // query 42703'd and the session list was empty forever. Venue name
        // comes through the location_id FK embed; render fields keep the old
        // names via the map below.
        // Gaming sessions only, current rows only: a deposit, an expense or a
        // superseded revision is not a session a hand can be played in.
        const { data: sessions, error: sessionsError } = await supabase
            .from('bankroll_ledger')
            .select('id, net_result, entry_date, category, game_type, stakes, location:bankroll_locations(name)')
            .eq('user_id', userId)
            .eq('is_revision', false)
            // in-list: bounded by the five built-in session categories
            .in('category', SESSION_CATEGORIES)
            .order('entry_date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(20);

        if (handsError || sessionsError) {
            console.warn('[SessionHandReview] Load error:', handsError || sessionsError);
            setLoadError('Could Not Load Your Hands And Sessions');
        }

        setRecentHands(hands || []);
        setRecentSessions((sessions || []).map(s => ({
            id: s.id,
            result: s.net_result,
            date: s.entry_date,
            game_type: s.game_type,
            stakes: s.stakes,
            venue: s.location?.name || null,
        })));
        setLoading(false);
    };

    const handleLinkHand = async () => {
        if (!linkingHand || !selectedSession) return;
        setSaving(true);
        setLinkError(null);

        const { error } = await supabase
            .from('training_hand_history')
            .update({ session_id: selectedSession })
            .eq('id', linkingHand)
            .eq('user_id', userId);

        if (error) {
            // Keep the sheet open: the hand is not linked and must not say so.
            console.warn('[SessionHandReview] Link failed:', error.message);
            setLinkError('Could Not Link This Hand. Try Again.');
            setSaving(false);
            return;
        }

        setRecentHands(prev => prev.map(h =>
            h.id === linkingHand ? { ...h, session_id: selectedSession } : h
        ));

        setLinkingHand(null);
        setSelectedSession(null);
        setSaving(false);
    };

    const closeLink = () => { setLinkingHand(null); setSelectedSession(null); setLinkError(null); };

    const query = searchQuery.trim().toLowerCase();
    const filteredHands = recentHands.filter(h =>
        !query ||
        [h.hand_id, h.position, h.action, h.notes].some(field => String(field || '').toLowerCase().includes(query))
    );

    const getPositionColor = (position) => {
        const pos = (position || '').toUpperCase();
        if (['BTN', 'CO'].includes(pos)) return METAL.success;
        if (['SB', 'BB'].includes(pos)) return METAL.danger;
        return METAL.cyan;
    };

    if (!userId) {
        return (
            <div className="sd-panel" style={styles.loadingContainer} role="status">
                <span>SIGN IN TO LINK YOUR HANDS TO SESSIONS</span>
            </div>
        );
    }

    if (loading) {
        return (
            <div style={styles.loadingContainer}>
                <Loader2 size={24} style={{ animation: 'spin 1s linear infinite', color: METAL.cyan }} />
                <span>LOADING HANDS...</span>
                <style>{ANIMATIONS}</style>
            </div>
        );
    }

    return (
        <div className="sd-panel" style={styles.container}>
            {/* LED Strip */}
            <div style={styles.ledStrip} />

            {/* Header */}
            <div style={styles.header}>
                <div style={styles.headerTitle}>
                    <img src="/images/jarvis-avatar.webp" alt="Jarvis" style={{ width: 20, height: 20, borderRadius: '50%' }} />
                    <span>AI HAND REVIEW</span>
                </div>
                <a
                    href="/hub/training"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={styles.trainingLink}
                >
                    <ExternalLink size={12} />
                    TRAINING HUB
                </a>
            </div>

            {/* Search */}
            <div style={styles.searchSection}>
                <Search size={14} style={styles.searchIcon} />
                <input
                    aria-label="Search Hands"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                    placeholder="Search Hands..."
                    style={styles.searchInput}
                />
            </div>

            {/* Hands List */}
            <div style={styles.handsList}>
                {loadError ? (
                    <div style={styles.emptyState} role="alert">
                        <p style={styles.emptyTitle}>{loadError}</p>
                        <button type="button" onClick={loadData} style={styles.linkBtn}>RETRY</button>
                    </div>
                ) : filteredHands.length === 0 && query ? (
                    <div style={styles.emptyState} role="status">
                        <p style={styles.emptyTitle}>NO HANDS MATCH</p>
                        <p style={styles.emptyHintText}>Search Covers Hand Number, Position, Action And Notes</p>
                    </div>
                ) : filteredHands.length === 0 ? (
                    <div style={styles.emptyState}>
                        <div style={styles.emptyIconContainer}>
                            <img src="/images/jarvis-avatar.webp" alt="Jarvis" style={{ width: 36, height: 36, borderRadius: '50%' }} />
                        </div>
                        <p style={styles.emptyTitle}>NO ANALYZED HANDS</p>
                        <p style={styles.emptyHintText}>Complete Hand Analysis In Training Hub To See Hands Here</p>
                    </div>
                ) : (
                    filteredHands.map(hand => (
                        <div key={hand.id} style={styles.handCard}>
                            <div style={styles.handHeader}>
                                <div style={styles.handId}>
                                    <span style={styles.handIdLabel}>HAND</span>
                                    <span style={styles.handIdValue}>{hand.hand_id || `#${String(hand.id ?? '').slice(0, 6)}`}</span>
                                </div>
                                <span style={{
                                    ...styles.positionBadge,
                                    color: getPositionColor(hand.position),
                                    borderColor: getPositionColor(hand.position),
                                }}>
                                    {hand.position || 'N/A'}
                                </span>
                            </div>

                            <div style={styles.handInfo}>
                                <span>{hand.action || 'No action logged'}</span>
                                <span style={styles.handDate}>
                                    {new Date(hand.created_at).toLocaleDateString()}
                                </span>
                            </div>

                            {hand.notes && (
                                <div style={styles.handNotes}>{hand.notes}</div>
                            )}

                            <div style={styles.handFooter}>
                                {hand.session_id ? (
                                    <span style={styles.linkedBadge}>
                                        <CheckCircle size={10} /> LINKED
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setLinkingHand(hand.id)}
                                        style={styles.linkBtn}
                                    >
                                        <Link2 size={12} /> LINK TO SESSION
                                    </button>
                                )}
                            </div>
                        </div>
                    ))
                )}
            </div>

            {/* Link Modal */}
            {linkingHand && (
                <div style={styles.modalOverlay} onClick={closeLink}>
                    <div className="sd-panel" style={styles.modal} role="dialog" aria-modal="true" aria-label="Link To Session" onClick={e => e.stopPropagation()}>
                        <div style={styles.modalLed} />
                        <h3 style={styles.modalTitle}>
                            <Link2 size={16} style={{ color: METAL.cyan }} />
                            LINK TO SESSION
                        </h3>

                        <div style={styles.sessionList}>
                            {recentSessions.length === 0 ? (
                                <div style={styles.noSessions}>No Recent Sessions</div>
                            ) : (
                                recentSessions.map(session => (
                                    <button
                                        type="button"
                                        key={session.id}
                                        aria-pressed={selectedSession === session.id}
                                        onClick={() => setSelectedSession(session.id)}
                                        style={{
                                            ...styles.sessionOption,
                                            ...(selectedSession === session.id ? styles.sessionOptionSelected : {}),
                                        }}
                                    >
                                        <div style={styles.sessionInfo}>
                                            <span style={styles.sessionVenue}>
                                                {session.venue || session.game_type || 'Session'}
                                            </span>
                                            <span style={styles.sessionMeta}>
                                                {[session.stakes, parseLedgerDay(session.date).toLocaleDateString()].filter(Boolean).join(' • ')}
                                            </span>
                                        </div>
                                        <span style={{
                                            ...styles.sessionResult,
                                            color: (session.result || 0) >= 0 ? METAL.success : METAL.danger
                                        }}>
                                            {session.result == null ? '-' : displayEUR ? formatCurrencyWithSign(Number(session.result), true) : ((Number(session.result) > 0 ? '+' : '') + formatUsd(session.result))}
                                        </span>
                                    </button>
                                ))
                            )}
                        </div>

                        {linkError && <p role="alert" style={{ color: METAL.danger, fontSize: 13, margin: '0 0 10px' }}>{linkError}</p>}
                        <div style={styles.modalActions}>
                            <button type="button" onClick={closeLink} style={styles.cancelBtn}>
                                CANCEL
                            </button>
                            <button
                                type="button"
                                onClick={handleLinkHand}
                                disabled={!selectedSession || saving}
                                style={{
                                    ...styles.confirmBtn,
                                    opacity: (!selectedSession || saving) ? 0.5 : 1
                                }}
                            >
                                {saving ? (
                                    <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> LINKING...</>
                                ) : (
                                    <><Link2 size={14} /> LINK</>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{ANIMATIONS}</style>
        </div>
    );
}

const styles = {
    container: {
        position: 'relative',

        overflow: 'hidden',
    },
    ledStrip: {
        position: 'absolute',
        top: 0,
        left: '10%',
        right: '10%',
        height: 2,
        background: METAL.cyan,
        boxShadow: `0 0 10px ${METAL.primaryGlow}`,
    },
    loadingContainer: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        padding: 48,
        background: GRADIENTS.darkPanel,
        border: `2px solid ${METAL.mid}`,
        borderRadius: 12,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.5)',
        letterSpacing: '0.15em',
    },
    header: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '14px 16px',
        borderBottom: `1px solid ${METAL.mid}`,
    },
    headerTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: '0.15em',
        color: '#fff',
    },
    trainingLink: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 12px',
        background: 'rgba(169, 198, 230,0.15)',
        border: `2px solid ${METAL.cyan}`,
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: '0.1em',
        color: METAL.cyan,
        textDecoration: 'none',
    },
    searchSection: {
        position: 'relative',
        padding: '12px 16px',
        borderBottom: `1px solid ${METAL.mid}`,
    },
    searchIcon: {
        position: 'absolute',
        left: 28,
        top: '50%',
        transform: 'translateY(-50%)',
        color: 'rgba(255,255,255,0.3)',
    },
    searchInput: {
        width: '100%',
        padding: '10px 12px 10px 36px',
        background: METAL.darkest,
        border: `2px solid ${METAL.mid}`,
        borderRadius: 8,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 16,
        color: '#fff',
        boxSizing: 'border-box',
    },
    handsList: {
        padding: 16,
        maxHeight: 400,
        overflowY: 'auto',
    },
    emptyState: {
        padding: 40,
        textAlign: 'center',
    },
    emptyIconContainer: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 56,
        height: 56,
        margin: '0 auto 16px',
        background: 'rgba(169, 198, 230,0.15)',
        border: `1px dashed ${METAL.cyan}`,
        borderRadius: '50%',
        animation: 'float 3s ease-in-out infinite',
    },
    emptyTitle: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 600,
        color: 'rgba(255,255,255,0.5)',
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
        margin: '0 0 6px',
    },
    emptyHintText: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.35)',
        margin: 0,
    },
    handCard: {
        padding: 14,
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        marginBottom: 10,
    },
    handHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    handId: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
    },
    handIdLabel: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.4)',
        letterSpacing: '0.1em',
    },
    handIdValue: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: '#fff',
    },
    positionBadge: {
        padding: '4px 10px',
        border: '2px solid',
        borderRadius: 4,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: '0.1em',
    },
    handInfo: {
        display: 'flex',
        justifyContent: 'space-between',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.7)',
        marginBottom: 8,
    },
    handDate: {
        color: 'rgba(255,255,255,0.4)',
        fontSize: 14,
    },
    handNotes: {
        padding: '8px 10px',
        background: 'rgba(255,255,255,0.1)',
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.6)',
        fontStyle: 'italic',
        marginBottom: 10,
    },
    handFooter: {
        display: 'flex',
        justifyContent: 'flex-end',
    },
    linkedBadge: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '6px 10px',
        background: 'rgba(56,189,248,0.15)',
        border: `2px solid ${METAL.success}`,
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.success,
        letterSpacing: '0.1em',
    },
    linkBtn: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '8px 14px',
        background: 'rgba(169, 198, 230,0.15)',
        border: `2px solid ${METAL.cyan}`,
        borderRadius: 6,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: METAL.cyan,
        letterSpacing: '0.1em',
        cursor: 'pointer',
    },
    modalOverlay: {
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.92)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: Z_INDEX.ABOVE_GLOBAL_HEADER,
        padding: 16,
    },
    modal: {
        position: 'relative',
        width: '100%',
        maxWidth: 400,

        borderRadius: 16,
        padding: 24,
    },
    modalLed: {
        position: 'absolute',
        top: 0,
        left: '20%',
        right: '20%',
        height: 2,
        background: METAL.cyan,
        boxShadow: `0 0 10px ${METAL.primaryGlow}`,
    },
    modalTitle: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: '0.15em',
        color: '#fff',
        marginBottom: 20,
    },
    sessionList: {
        maxHeight: 250,
        overflowY: 'auto',
        marginBottom: 20,
    },
    noSessions: {
        padding: 24,
        textAlign: 'center',
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.4)',
    },
    sessionOption: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 14px',
        background: 'rgba(0,0,0,0.2)',
        border: `2px solid ${METAL.mid}`,
        borderRadius: 8,
        marginBottom: 8,
        cursor: 'pointer',
        transition: 'border-color 0.2s',
        width: '100%',
        boxSizing: 'border-box',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        gap: 10,
    },
    sessionOptionSelected: {
        borderColor: METAL.cyan,
        background: 'rgba(169, 198, 230,0.1)',
    },
    sessionInfo: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
    },
    sessionVenue: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 600,
        color: '#fff',
    },
    sessionMeta: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        color: 'rgba(255,255,255,0.4)',
    },
    sessionResult: {
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
    },
    modalActions: {
        display: 'flex',
        gap: 12,
    },
    cancelBtn: {
        flex: 1,
        padding: 14,
        background: GRADIENTS.metalButton,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 600,
        color: '#edf6ff',
        letterSpacing: '0.1em',
        cursor: 'pointer',
    },
    confirmBtn: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: 14,
        background: GRADIENTS.cyanAction,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 10,
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 14,
        fontWeight: 700,
        color: '#edf6ff',
        letterSpacing: '0.1em',
        cursor: 'pointer',
    },
};
