import BankrollHeaderAdd from './BankrollHeaderAdd';
/**
 * LIVE PLAYER NOTES
 * Track opponents with photos, bios, and gameplay notes
 */

import { isNotesLimit, NOTES_LIMIT_MESSAGE } from '../../lib/poker/playerNotesLimit.mjs';
import { GRADIENTS, METAL } from './metalStyles';
import { useState, useEffect, useRef, useMemo } from 'react';
import { usePendingDeletes, scheduleDelete } from './usePendingDeletes';
import { withoutHidden } from '../../lib/bankroll/pendingDeletes.mjs';
import { useModalHistory } from '../../hooks/useModalHistory';
import { useScrimDismiss } from '../../hooks/useScrimDismiss';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../../lib/supabase';
import toast from '../../stores/toastStore';
import { filterPlayers, playerNoteRecord } from '../../lib/bankroll/playerNotesSearch.mjs';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../lib/resolveAvatarDisplay';

const PLAYER_TYPE_LABELS = {
    unknown: 'Unknown',
    fish: 'Fish (Recreational)',
    reg: 'Regular',
    shark: 'Shark (Expert)',
    whale: 'Whale (Big Spender)',
    nit: 'Nit (Ultra-Tight)',
    lag: 'Loose Aggressive (LAG)',
    tag: 'Tight Aggressive (TAG)',
    maniac: 'Maniac',
};

export default function PlayerNotes({ userId }) {
    const [loadedPlayers, setPlayers] = useState([]);
    // Deleting a player waits out an undo window (usePendingDeletes).
    const { hidden } = usePendingDeletes(userId);
    const players = useMemo(() => withoutHidden(loadedPlayers, hidden, 'player_note'), [loadedPlayers, hidden]);
    const [isLoading, setIsLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [selectedPlayer, setSelectedPlayer] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [loadError, setLoadError] = useState(null);

    useEffect(() => {
        if (!userId) {
            setIsLoading(false);
            return;
        }
        loadPlayers();
    }, [userId]);

    async function loadPlayers() {
        setIsLoading(true);
        setLoadError(null);
        try {
            const { data, error } = await supabase
                .from('player_notes')
                .select('*')
                .eq('user_id', userId)
                .order('updated_at', { ascending: false });

            if (error) throw error;
            setPlayers(data || []);
        } catch (err) {
            // A failed read is not an empty notebook: say so and offer a retry.
            console.warn('[PlayerNotes] Load error:', err);
            setLoadError('Could Not Load Your Player Notes');
        }
        setIsLoading(false);
    }

    const filteredPlayers = filterPlayers(players, searchQuery, PLAYER_TYPE_LABELS);
    const searching = searchQuery.trim().length > 0;

    function getPlayerTypeColor(type) {
        switch (type) {
            case 'fish': return '#22c55e';
            case 'reg': return '#61d0e8';
            case 'shark': return '#ef4444';
            case 'unknown': return '#666';
            default: return '#2374e1';
        }
    }

    return (
        <div className="sd-panel">
            <div style={styles.header}>
                <h2 style={styles.title}>Player Notes</h2>
                <BankrollHeaderAdd label="Add Player Note" onClick={() => setShowAddModal(true)}>
                    <button onClick={() => setShowAddModal(true)} style={styles.addBtn}>
                        + Add Player
                    </button>
                </BankrollHeaderAdd>
            </div>

            {/* Search */}
            <input
                type="text"
                aria-label="Search Players"
                placeholder="Search Players..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                style={styles.searchInput}
            />

            {/* Player List */}
            {isLoading ? (
                <div style={styles.loading} role="status">Loading Players...</div>
            ) : loadError ? (
                <div style={styles.empty} role="alert">
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#ef9a9a' }}>{loadError}</span>
                    <p style={{ margin: '8px 0 0' }}>
                        <button type="button" onClick={loadPlayers} style={styles.cancelBtn}>Retry</button>
                    </p>
                </div>
            ) : filteredPlayers.length === 0 ? (
                <div style={styles.empty} role="status">
                    <span style={{ fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,0.4)' }}>{searching ? 'No Players Match' : 'No Players Yet'}</span>
                        <p style={{ margin: '8px 0 0', fontSize: 14, opacity: 0.6 }}>
                        {searching ? 'Search Covers Names, Notes, Tells, Tendencies, Venue And Stakes' : "Add Notes On Opponents You've Played Against"}
                    </p>
                </div>
            ) : (
                <div style={styles.playerList}>
                    {filteredPlayers.map(player => (
                        <button type="button"
                            key={player.id}
                            style={styles.playerCard}
                            onClick={() => setSelectedPlayer(player)}
                        >
                            <div style={styles.playerAvatar}>
                                <img
                                    src={resolveAvatarDisplay(player.photo_url, player.nickname || player.real_name)}
                                    alt=""
                                    style={styles.avatarImg}
                                    onError={handleAvatarImageError}
                                />
                            </div>
                            <div style={styles.playerInfo}>
                                <div style={styles.playerName}>
                                    {player.nickname || player.real_name || 'Unknown'}
                                </div>
                                {player.real_name && player.nickname && (
                                    <div style={styles.playerRealName}>{player.real_name}</div>
                                )}
                                <div style={styles.playerMeta}>
                                    <span style={{
                                        ...styles.playerType,
                                        color: getPlayerTypeColor(player.player_type)
                                    }}>
                                        {PLAYER_TYPE_LABELS[player.player_type] || player.player_type || 'Unknown'}
                                    </span>
                                    {player.stakes && <span style={styles.playerStakes}>{player.stakes}</span>}
                                </div>
                            </div>
                            <span style={styles.playerArrow} aria-hidden="true">›</span>
                        </button>
                    ))}
                </div>
            )}

            {/* Add/Edit Modal */}
            <AnimatePresence>
                {(showAddModal || selectedPlayer) && (
                    <PlayerModal
                        player={selectedPlayer}
                        userId={userId}
                        onClose={() => {
                            setShowAddModal(false);
                            setSelectedPlayer(null);
                        }}
                        onSave={() => {
                            loadPlayers();
                            setShowAddModal(false);
                            setSelectedPlayer(null);
                        }}
                        onDelete={() => {
                            loadPlayers();
                            setSelectedPlayer(null);
                        }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}

function PlayerModal({ player, userId, onClose, onSave, onDelete }) {
    const dialog = useRef(null);
    useModalHistory(true, onClose);
    const scrim = useScrimDismiss(onClose);
    useEffect(() => {
        const node = dialog.current;
        const opener = document.activeElement;
        node.showModal();
        return () => {
            node.close();
            opener?.focus?.({ preventScroll: true });
        };
    }, []);

    const [formData, setFormData] = useState({
        nickname: player?.nickname || '',
        real_name: player?.real_name || '',
        photo_url: player?.photo_url || '',
        player_type: player?.player_type || 'unknown',
        stakes: player?.stakes || '',
        venue: player?.venue || '',
        notes: player?.notes || '',
        tells: player?.tells || '',
        tendencies: player?.tendencies || '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef(null);
    const [savedStakes, setSavedStakes] = useState([]);
    const [savedVenues, setSavedVenues] = useState([]);
    const [customStakes, setCustomStakes] = useState(true);
    const [customVenue, setCustomVenue] = useState(true);

    // Load saved stakes from bankroll_ledger and venues from bankroll_locations
    useEffect(() => {
        if (!userId) return;
        (async () => {
            try {
                // Fetch unique stakes
                const { data: stakesData } = await supabase
                    .from('bankroll_ledger')
                    .select('stakes')
                    .eq('user_id', userId)
                    .eq('is_revision', false)
                    .not('stakes', 'is', null);
                if (stakesData) {
                    const unique = [...new Set(stakesData.map(d => d.stakes).filter(Boolean))].sort();
                    // Include player's current value if not in the list
                    if (player?.stakes && !unique.includes(player.stakes)) {
                        unique.push(player.stakes);
                        unique.sort();
                    }
                    setSavedStakes(unique);
                    // Switch to dropdown mode since we have saved values
                    if (unique.length > 0) setCustomStakes(false);
                }
                // Fetch locations
                const { data: locData } = await supabase
                    .from('bankroll_locations')
                    .select('name')
                    .eq('user_id', userId)
                    .order('name');
                if (locData) {
                    const venues = locData.map(l => l.name).filter(Boolean);
                    // Include player's current venue if not in the list
                    if (player?.venue && !venues.includes(player.venue)) {
                        venues.push(player.venue);
                        venues.sort();
                    }
                    setSavedVenues(venues);
                    if (venues.length > 0) setCustomVenue(false);
                }
            } catch (err) {
                console.warn('[PlayerModal] Failed to load saved fields:', err);
            }
        })();
    }, [userId]);

    async function handlePhotoUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file
        if (!file.type.startsWith('image/')) {
            toast.error('Please Select An Image File');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast.error('Image Must Be Under 5MB');
            return;
        }

        setIsUploading(true);
        try {
            const ext = file.name.split('.').pop();
            const fileName = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

            const { data, error } = await supabase.storage
                .from('player-photos')
                .upload(fileName, file, {
                    cacheControl: '31536000',
                    upsert: false,
                });

            if (error) throw error;

            const { data: urlData } = supabase.storage
                .from('player-photos')
                .getPublicUrl(data.path);

            setFormData(prev => ({ ...prev, photo_url: urlData.publicUrl }));
        } catch (err) {
            console.warn('[PlayerModal] Upload error:', err);
            toast.error('Upload Failed: ' + (err.message || 'Unknown Error'));
        }
        setIsUploading(false);
        // Reset file input so same file can be re-selected
        if (fileInputRef.current) fileInputRef.current.value = '';
    }

    // A failed write keeps the sheet open with the player's text intact. It
    // used to log the error, close the sheet and reload, so the notes were
    // simply gone with nothing on screen to say so.
    async function handleSave() {
        if (isSaving) return;
        const { record, error: invalid } = playerNoteRecord(formData);
        if (invalid) { setSaveError(invalid); return; }

        setIsSaving(true);
        setSaveError(null);
        try {
            const { error } = player?.id
                ? await supabase
                    .from('player_notes')
                    .update({ ...record, updated_at: new Date().toISOString() })
                    .eq('id', player.id)
                    .eq('user_id', userId)
                : await supabase
                    .from('player_notes')
                    .insert({ user_id: userId, ...record });
            if (error) throw error;
            setIsSaving(false);
            onSave();
            return;
        } catch (err) {
            console.warn('[PlayerModal] Save error:', err);
            setSaveError(isNotesLimit(err) ? NOTES_LIMIT_MESSAGE : 'Could Not Save This Player. Your Notes Are Still Here. Try Again.');
        }
        setIsSaving(false);
    }

    async function handleDelete() {
        if (!player?.id) return;
        if (!confirm('Delete this player?')) return;

        setSaveError(null);
        // Hidden now with Undo; the one delete call is sent when the window
        // closes. A failure brings the player back with the error.
        scheduleDelete(userId, 'player_note', player.id, 'Player Deleted');
        onDelete();
    }

    return (
        <dialog ref={dialog} className="sd-panel" style={styles.modal} aria-labelledby="bankroll-player-note-title"
            onCancel={event => { event.preventDefault(); onClose(); }} {...scrim}>
            <div style={styles.modalContent}>
                <div style={styles.modalHeader}>
                    <h3 id="bankroll-player-note-title" style={styles.modalTitle}>
                        {player ? 'Edit Player' : 'Add Player'}
                    </h3>
                    <button type="button" aria-label="Close Player Note" onClick={onClose} style={styles.closeBtn}>×</button>
                </div>

                <div style={styles.modalBody}>
                    {/* Basic Info */}
                    <div style={styles.formRow}>
                        <div style={styles.formGroup}>
                            <label style={styles.label}>Nickname</label>
                            <input
                                type="text"
                                aria-label="Nickname"
                                value={formData.nickname}
                                onChange={e => setFormData({ ...formData, nickname: e.target.value })}
                                placeholder="e.g. 'Tight Mike'"
                                style={styles.input}
                            />
                        </div>
                        <div style={styles.formGroup}>
                            <label style={styles.label}>Real Name</label>
                            <input
                                type="text"
                                aria-label="Real Name"
                                value={formData.real_name}
                                onChange={e => setFormData({ ...formData, real_name: e.target.value })}
                                placeholder="Optional"
                                style={styles.input}
                            />
                        </div>
                    </div>

                    {/* Photo Upload */}
                    <div style={styles.formGroup}>
                        <label style={styles.label}>Player Photo</label>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoUpload}
                            style={{ display: 'none' }}
                        />
                        {formData.photo_url ? (
                            <div style={styles.photoPreviewRow}>
                                <img
                                    src={formData.photo_url}
                                    alt="Player"
                                    style={styles.photoPreview}
                                />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        style={styles.changePhotoBtn}
                                    >
                                        Change Photo
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, photo_url: '' })}
                                        style={styles.removePhotoBtn}
                                    >
                                        ✕ Remove
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                style={styles.uploadBtn}
                            >
                                {isUploading ? 'Uploading...' : 'Upload Photo'}
                            </button>
                        )}
                    </div>

                    {/* Type & Stakes */}
                    <div style={styles.formRow}>
                        <div style={styles.formGroup}>
                            <label style={styles.label}>Player Type</label>
                            <select
                                value={formData.player_type}
                                onChange={e => setFormData({ ...formData, player_type: e.target.value })}
                                style={styles.select}
                            >
                                {Object.entries(PLAYER_TYPE_LABELS || {}).map(([val, label]) => (
                                    <option key={val} value={val}>{label}</option>
                                ))}
                            </select>
                        </div>
                        <div style={styles.formGroup}>
                            <label style={styles.label}>Typical Stakes</label>
                            {savedStakes.length > 0 && !customStakes ? (
                                <select
                                    value={formData.stakes}
                                    onChange={e => {
                                        if (e.target.value === '__custom__') {
                                            setCustomStakes(true);
                                            setFormData({ ...formData, stakes: '' });
                                        } else {
                                            setFormData({ ...formData, stakes: e.target.value });
                                        }
                                    }}
                                    style={styles.select}
                                >
                                    <option value="">Select Stakes...</option>
                                    {savedStakes.map(s => (
                                        <option key={s} value={s}>{s}</option>
                                    ))}
                                    <option value="__custom__">+ Custom Stakes</option>
                                </select>
                            ) : (
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                        type="text"
                                        value={formData.stakes}
                                        onChange={e => setFormData({ ...formData, stakes: e.target.value })}
                                        placeholder="e.g. 2/5 NL"
                                        style={{ ...styles.input, flex: 1 }}
                                    />
                                    {savedStakes.length > 0 && (
                                        <button type="button" aria-label="Choose From Saved Stakes" onClick={() => setCustomStakes(false)} style={{ ...styles.input, flex: 'none', width: 44, minHeight: 44, cursor: 'pointer', textAlign: 'center', padding: 0, fontSize: 16 }}>{'\u21A9'}</button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Venue */}
                    <div style={styles.formGroup}>
                        <label style={styles.label}>Usually Plays At</label>
                        {savedVenues.length > 0 && !customVenue ? (
                            <select
                                value={formData.venue}
                                onChange={e => {
                                    if (e.target.value === '__custom__') {
                                        setCustomVenue(true);
                                        setFormData({ ...formData, venue: '' });
                                    } else {
                                        setFormData({ ...formData, venue: e.target.value });
                                    }
                                }}
                                style={styles.select}
                            >
                                <option value="">Select Venue...</option>
                                {savedVenues.map(v => (
                                    <option key={v} value={v}>{v}</option>
                                ))}
                                <option value="__custom__">+ Custom Venue</option>
                            </select>
                        ) : (
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input
                                    type="text"
                                    value={formData.venue}
                                    onChange={e => setFormData({ ...formData, venue: e.target.value })}
                                    placeholder="e.g. Rivers Casino"
                                    style={{ ...styles.input, flex: 1 }}
                                />
                                {savedVenues.length > 0 && (
                                    <button type="button" aria-label="Choose From Saved Venues" onClick={() => setCustomVenue(false)} style={{ ...styles.input, flex: 'none', width: 44, minHeight: 44, cursor: 'pointer', textAlign: 'center', padding: 0, fontSize: 16 }}>{'\u21A9'}</button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Notes */}
                    <div style={styles.formGroup}>
                        <label style={styles.label}>General Notes</label>
                        <textarea
                            aria-label="General Notes"
                                value={formData.notes}
                            onChange={e => setFormData({ ...formData, notes: e.target.value })}
                            placeholder="Physical Description, Personality, Any General Observations..."
                            style={styles.textarea}
                        />
                    </div>

                    {/* Tells */}
                    <div style={styles.formGroup}>
                        <label style={styles.label}>Tells</label>
                        <textarea
                            aria-label="Tells"
                                value={formData.tells}
                            onChange={e => setFormData({ ...formData, tells: e.target.value })}
                            placeholder="Physical Tells, Timing Tells, Bet Sizing Tells..."
                            style={styles.textarea}
                        />
                    </div>

                    {/* Tendencies */}
                    <div style={styles.formGroup}>
                        <label style={styles.label}>Tendencies</label>
                        <textarea
                            aria-label="Tendencies"
                                value={formData.tendencies}
                            onChange={e => setFormData({ ...formData, tendencies: e.target.value })}
                            placeholder="3-bets Light, Folds To River Raises, Overplays Top Pair..."
                            style={styles.textarea}
                        />
                    </div>
                </div>

                {saveError && (
                    <p role="alert" style={{ margin: '0 16px 8px', color: '#ef9a9a', fontSize: 14, fontWeight: 600 }}>{saveError}</p>
                )}
                <div style={styles.modalFooter}>
                    {player && (
                        <button type="button" onClick={handleDelete} style={styles.deleteBtn}>
                            Delete
                        </button>
                    )}
                    <button type="button" onClick={onClose} style={styles.cancelBtn}>Cancel</button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isSaving}
                        style={styles.saveBtn}
                    >
                        {isSaving ? 'Saving...' : 'Save Player'}
                    </button>
                </div>
            </div>
        </dialog>
    );
}

const styles = {
    header: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    title: {
        fontSize: 20,
        fontWeight: 700,
        color: '#fff',
        margin: 0,
    },
    addBtn: {
        padding: '10px 16px',
        background: GRADIENTS.cyanAction,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: '#edf6ff',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    searchInput: {
        width: '100%',
        padding: '12px 16px',
        background: 'rgba(255, 255, 255, 0.05)',
        border: '2px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 10,
        color: '#fff',
        fontSize: 16,
        marginBottom: 16,
        outline: 'none',
        boxSizing: 'border-box',
    },
    loading: {
        padding: 40,
        textAlign: 'center',
        color: 'rgba(255, 255, 255, 0.5)',
        fontSize: 14,
    },
    empty: {
        padding: 40,
        textAlign: 'center',
        color: 'rgba(255, 255, 255, 0.5)',
        fontSize: 14,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
    },
    playerList: {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    playerCard: {
        width: '100%',
        textAlign: 'left',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: 14,
        background: GRADIENTS.darkPanel,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 12,
        cursor: 'pointer',
        transition: 'all 0.2s ease',
    },
    playerAvatar: {
        width: 48,
        height: 48,
        borderRadius: '50%',
        background: 'rgba(0, 212, 255, 0.2)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
    },
    avatarImg: {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
    },
    avatarPlaceholder: {
        fontSize: 20,
        fontWeight: 700,
        color: '#92cfff',
    },
    playerInfo: {
        flex: 1,
        minWidth: 0,
    },
    playerName: {
        fontSize: 15,
        fontWeight: 600,
        color: '#fff',
        marginBottom: 2,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    playerRealName: {
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.5)',
        marginBottom: 4,
    },
    playerMeta: {
        display: 'flex',
        gap: 10,
        alignItems: 'center',
    },
    playerType: {
        fontSize: 14,
        fontWeight: 600,
        textTransform: 'uppercase',
    },
    playerStakes: {
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.5)',
    },
    playerArrow: {
        fontSize: 20,
        color: 'rgba(255, 255, 255, 0.3)',
    },
    modal: {
        position: 'fixed',
        inset: 0,
        margin: 'auto',
        padding: 0,
        width: 'min(500px, calc(100% - 32px))',
        maxHeight: 'calc(100dvh - 40px)',
        color: '#edf6ff',
        backgroundColor: '#081626',
    },
    modalContent: {
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'calc(100dvh - 48px)',
        overflow: 'hidden',
    },
    modalHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '16px 20px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 700,
        color: '#fff',
        margin: 0,
    },
    closeBtn: {
        width: 32,
        height: 32,
        background: 'transparent',
        border: 'none',
        color: '#a1b4c7',
        fontSize: 24,
        cursor: 'pointer',
    },
    modalBody: {
        padding: 20,
        overflowY: 'auto',
        flex: 1,
    },
    formRow: {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 12,
    },
    formGroup: {
        marginBottom: 14,
    },
    label: {
        display: 'block',
        fontSize: 14,
        color: 'rgba(255, 255, 255, 0.6)',
        marginBottom: 6,
        textTransform: 'uppercase',
    },
    input: {
        width: '100%',
        padding: '10px 12px',
        background: 'rgba(255, 255, 255, 0.05)',
        border: '2px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 8,
        color: '#fff',
        fontSize: 14,
        outline: 'none',
        boxSizing: 'border-box',
    },
    select: {
        width: '100%',
        padding: '10px 12px',
        background: 'rgba(255, 255, 255, 0.05)',
        border: '2px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 8,
        color: '#fff',
        fontSize: 14,
        outline: 'none',
        cursor: 'pointer',
        boxSizing: 'border-box',
    },
    textarea: {
        width: '100%',
        padding: '10px 12px',
        background: 'rgba(255, 255, 255, 0.05)',
        border: '2px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 8,
        color: '#fff',
        fontSize: 14,
        outline: 'none',
        minHeight: 70,
        resize: 'vertical',
        boxSizing: 'border-box',
    },
    modalFooter: {
        display: 'flex',
        gap: 10,
        padding: '16px 20px',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
    },
    deleteBtn: {
        padding: '12px 16px',
        background: 'rgba(239, 68, 68, 0.2)',
        border: '2px solid rgba(239, 68, 68, 0.3)',
        borderRadius: 8,
        color: '#ef4444',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    cancelBtn: {
        flex: 1,
        padding: '12px 16px',
        background: GRADIENTS.metalButton,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: '#edf6ff',
        fontSize: 14,
        cursor: 'pointer',
    },
    saveBtn: {
        flex: 1,
        padding: '12px 16px',
        background: GRADIENTS.cyanAction,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: '#edf6ff',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
    },
    uploadBtn: {
        width: '100%',
        padding: '14px 16px',
        background: 'rgba(35, 116, 225, 0.12)',
        border: '2px dashed rgba(35, 116, 225, 0.35)',
        borderRadius: 10,
        color: '#92cfff',
        fontSize: 14,
        fontWeight: 600,
        cursor: 'pointer',
        textAlign: 'center',
    },
    photoPreviewRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 14,
    },
    photoPreview: {
        width: 72,
        height: 72,
        borderRadius: 10,
        objectFit: 'cover',
        border: '2px solid rgba(255,255,255,0.1)',
    },
    changePhotoBtn: {
        padding: '8px 14px',
        background: GRADIENTS.metalButton,
        border: `1px solid ${METAL.highlight}`,
        borderRadius: 8,
        color: '#edf6ff',
        fontSize: 14,
        fontWeight: 500,
        cursor: 'pointer',
    },
    removePhotoBtn: {
        padding: '8px 14px',
        background: 'rgba(239, 68, 68, 0.1)',
        border: '2px solid rgba(239, 68, 68, 0.2)',
        borderRadius: 8,
        color: '#ef4444',
        fontSize: 14,
        fontWeight: 500,
        cursor: 'pointer',
    },
};
