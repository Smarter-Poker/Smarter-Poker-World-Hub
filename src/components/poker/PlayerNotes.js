/**
 * PlayerNotes — Keep notes on opponents
 * ═══════════════════════════════════════════════════════════════════════════
 * The notes card on a player's profile, on #SMARTERDESIGN.
 * Uses /api/poker/player-notes for CRUD operations.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback } from 'react';
import { useAvatar } from '../../contexts/AvatarContext';
import { sendKeptWrite } from '../../lib/refusedRequest.mjs';
import { DEFAULT_NOTE_COLOR, NOTE_COLORS, noteColor } from '../../lib/poker/noteColors.mjs';
import { VipCrest, VipCta, VipGhost } from '../vip/VipKit';
import styles from './HandsAndNotes.module.css';

function getAccessToken() {
    if (typeof window === 'undefined') return null;
    try {
        return JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token || null;
    } catch { return null; }
}

export default function PlayerNotes({ targetPlayerId, targetPlayerName }) {
    const { user } = useAvatar();
    const [note, setNote] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [atLimit, setAtLimit] = useState(false); // the server refused a note past the free allowance
    const [loadFailed, setLoadFailed] = useState(false);

    // Editable state
    const [content, setContent] = useState('');
    const [colorTag, setColorTag] = useState(DEFAULT_NOTE_COLOR);
    const [isEditing, setIsEditing] = useState(false);
    
    const fetchNote = useCallback(async () => {
        if (!targetPlayerId || !user?.id) return;
        setLoadFailed(false);
        try {
            const token = getAccessToken();
            const res = await fetch(`/api/poker/player-notes?targetPlayerId=${targetPlayerId}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (res.ok) {
                const data = await res.json();
                if (data.note) {
                    setNote(data.note);
                    setContent(data.note.note_content || '');
                    setColorTag(data.note.color_tag || DEFAULT_NOTE_COLOR);
                } else {
                    setNote(null);
                    setContent('');
                    setColorTag(DEFAULT_NOTE_COLOR);
                }
            } else {
                // A failed read is not an empty note: writing over it would lose it.
                setLoadFailed(true);
            }
        } catch (e) {
            setLoadFailed(true);
            console.warn('[PlayerNotes] Failed to fetch:', e);
        } finally {
            setLoading(false);
        }
    }, [targetPlayerId, user?.id]);

    useEffect(() => {
        if (user?.id) fetchNote();
        else setLoading(false);
    }, [fetchNote, user?.id]);

    const handleSave = async () => {
        if (!content.trim() && !note) {
            setIsEditing(false);
            return;
        }

        setSaving(true);
        setSaveError(null);
        setAtLimit(false);
        try {
            const token = getAccessToken();
            const res = await sendKeptWrite('/api/poker/player-notes', { // REFUSED-WRITES-ARE-KEPT-AND-SENT-1
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    targetPlayerId,
                    targetPlayerName, // optional denormalization
                    noteContent: content.trim(),
                    colorTag
                })
            });
            
            if (res.ok) {
                const data = await res.json();
                setNote(data.note);
                setIsEditing(false);
            } else {
                // The draft stays on screen; the server's own words say why.
                const data = await res.json().catch(() => null);
                setAtLimit(data?.code === 'PLAYER_NOTES_LIMIT');
                setSaveError(data?.error || 'Could Not Save This Note. Try Again.');
            }
        } catch (e) {
            console.warn('[PlayerNotes] Failed to save:', e);
            setSaveError('Could Not Save This Note. Try Again.');
        } finally {
            setSaving(false);
        }
    };

    const cancel = () => {
        setIsEditing(false);
        setSaveError(null);
        setAtLimit(false);
        setContent(note?.note_content || '');
        setColorTag(note?.color_tag || DEFAULT_NOTE_COLOR);
    };

    const retry = () => {
        setLoading(true);
        fetchNote();
    };

    const tag = noteColor(colorTag);
    const savedTag = noteColor(note?.color_tag);

    return (
        <section className={styles.panel} aria-label="Player Notes" aria-busy={loading || undefined}>
            <div className={styles.bar}>
                <h3>Notes On {targetPlayerName || 'Opponent'}</h3>
                {!loading && !loadFailed && !isEditing && (
                    <VipGhost className={styles.fit} onClick={() => setIsEditing(true)}>{note ? 'Edit' : 'Add Note'}</VipGhost>
                )}
            </div>

            {loading ? (
                <div className={styles.state} role="status">
                    <span className={styles.scan} aria-hidden="true" />
                    <p>Loading Notes...</p>
                </div>
            ) : loadFailed ? (
                <div className={styles.state} role="alert">
                    <strong>Your Note Could Not Be Read</strong>
                    <p>Nothing Has Changed. Try Again In A Moment.</p>
                    <VipGhost className={styles.fit} onClick={retry}>Try Again</VipGhost>
                </div>
            ) : isEditing ? (
                <div className={styles.body}>
                    <div className={styles.tags} role="group" aria-label="Note Color">
                        {NOTE_COLORS.map(({ stored, ink, label }) => (
                            <button
                                key={stored}
                                type="button"
                                className={styles.tag}
                                style={{ '--led': ink }}
                                onClick={() => setColorTag(stored)}
                                title={label}
                                aria-label={label}
                                aria-pressed={tag.stored === stored}
                            >
                                <i />
                            </button>
                        ))}
                        <span className={styles.tagName}>{tag.label}</span>
                    </div>

                    <textarea
                        className={styles.field}
                        aria-label={`Your Note On ${targetPlayerName || 'Opponent'}`}
                        value={content}
                        onChange={e => setContent(e.target.value)}
                        placeholder="Always 3-Bets Light From The Small Blind"
                        rows={4}
                    />

                    {saveError && (atLimit ? (
                        <div className={styles.vipInset} role="alert" data-notes-limit="">
                            <VipCrest className={styles.crest} />
                            <div className={styles.vipCopy}><p>{saveError}</p></div>
                            {/* A new tab, so the note that was typed stays on this screen. */}
                            <VipCta className={styles.fit} href="/hub/vip-membership" target="_blank" rel="noopener" aria-label="Go VIP, Opens In A New Tab">Go VIP</VipCta>
                        </div>
                    ) : (
                        <p className={styles.error} role="alert">{saveError}</p>
                    ))}

                    <div className={styles.pair}>
                        <VipGhost className={styles.fit} onClick={cancel}>Cancel</VipGhost>
                        <VipCta className={styles.fit} onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Note'}</VipCta>
                    </div>
                </div>
            ) : note ? (
                <div className={styles.body}>
                    <div className={styles.note} style={{ '--led': savedTag.ink }}>
                        <p data-user-content="true">{note.note_content}</p>
                        <footer>
                            <span>{savedTag.label}</span>
                            <span>Last Updated {new Date(note.updated_at).toLocaleDateString()}</span>
                        </footer>
                    </div>
                </div>
            ) : (
                <div className={styles.state}>
                    <strong>No Notes Yet</strong>
                    <p>Add A Note To Record Your Reads On This Player.</p>
                </div>
            )}
        </section>
    );
}
