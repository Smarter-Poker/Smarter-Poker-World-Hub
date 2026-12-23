/**
 * PlayerNotes — Keep notes on opponents
 * ═══════════════════════════════════════════════════════════════════════════
 * Renders a note-taking UI overlaid on player profiles or the HUD.
 * Uses /api/poker/player-notes for CRUD operations.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback } from 'react';
import { useAvatar } from '../../contexts/AvatarContext';
import { sendKeptWrite } from '../../lib/refusedRequest.mjs';

const T = {
    bg: '#0a0a0a',
    card: '#18191a',
    border: '#3E4042',
    text: '#E4E6EB',
    textSec: '#B0B3B8',
    star: '#FFD700',
    accent: '#4facfe',
    danger: '#E74C3C',
};

function getAccessToken() {
    if (typeof window === 'undefined') return null;
    try {
        return JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token || null;
    } catch { return null; }
}

const COLOR_TAGS = [
    { color: '#B0B3B8', label: 'Neutral' },
    { color: '#E74C3C', label: 'Aggressive' },
    { color: '#2ECC71', label: 'Passive/Calling Station' },
    { color: '#F39C12', label: 'Unpredictable' },
    { color: '#9B59B6', label: 'Shark/Pro' },
    { color: '#3498DB', label: 'Tight/Nit' },
];

export default function PlayerNotes({ targetPlayerId, targetPlayerName }) {
    const { user } = useAvatar();
    const [note, setNote] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    
    // Editable state
    const [content, setContent] = useState('');
    const [colorTag, setColorTag] = useState('#B0B3B8');
    const [isEditing, setIsEditing] = useState(false);
    
    const fetchNote = useCallback(async () => {
        if (!targetPlayerId || !user?.id) return;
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
                    setColorTag(data.note.color_tag || '#B0B3B8');
                } else {
                    setNote(null);
                    setContent('');
                    setColorTag('#B0B3B8');
                }
            }
        } catch (e) {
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
                setSaveError(data?.error || 'Could Not Save This Note. Try Again.');
            }
        } catch (e) {
            console.warn('[PlayerNotes] Failed to save:', e);
            setSaveError('Could Not Save This Note. Try Again.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div style={{ color: T.textSec, fontSize: 12 }}>Loading Notes...</div>;

    const hasNote = !!note;
    const isEditingMode = isEditing || (!hasNote && isEditing);

    return (
        <div style={{
            background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: `1px solid ${T.border}`, padding: 16
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 16 }}></div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>
                        Notes On {targetPlayerName || 'Opponent'}
                    </div>
                </div>
                {!isEditingMode && (
                    <button
                        onClick={() => setIsEditing(true)}
                        style={{
                            background: 'none', border: 'none', color: T.accent, fontSize: 12, fontWeight: 700, cursor: 'pointer'
                        }}
                    >
                        {hasNote ? 'Edit' : '+ Add Note'}
                    </button>
                )}
            </div>

            {isEditingMode ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {/* Color Tag Picker */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {COLOR_TAGS.map(tag => (
                            <div
                                key={tag.color}
                                onClick={() => setColorTag(tag.color)}
                                title={tag.label}
                                style={{
                                    width: 24, height: 24, borderRadius: '50%', background: tag.color, cursor: 'pointer',
                                    border: colorTag === tag.color ? '2px solid #fff' : '2px solid transparent',
                                    boxShadow: colorTag === tag.color ? `0 0 10px ${tag.color}88` : 'none',
                                    opacity: colorTag === tag.color ? 1 : 0.6,
                                    transition: 'all 0.2s'
                                }}
                            />
                        ))}
                    </div>
                    
                    <textarea
                        value={content}
                        onChange={e => setContent(e.target.value)}
                        placeholder="e.g. Always 3-bets light from the SB..."
                        rows={4}
                        style={{
                            width: '100%', padding: 12, borderRadius: 8, background: 'rgba(0,0,0,0.3)',
                            border: `1px solid ${T.border}`, color: T.text, fontSize: 13, resize: 'vertical',
                            outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit'
                        }}
                    />
                    
                    {saveError && (
                        <div role="alert" style={{ color: T.text, fontSize: 13, lineHeight: 1.4 }}>{saveError}</div>
                    )}

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <button
                            onClick={() => {
                                setIsEditing(false);
                                setContent(note?.note_content || '');
                                setColorTag(note?.color_tag || '#B0B3B8');
                            }}
                            style={{
                                padding: '8px 16px', borderRadius: 8, background: 'none', border: 'none',
                                color: T.textSec, fontSize: 13, cursor: 'pointer'
                            }}
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={saving}
                            style={{
                                padding: '8px 16px', borderRadius: 8, background: 'rgba(79,172,254,0.1)', border: `1px solid ${T.accent}44`,
                                color: T.accent, fontSize: 13, fontWeight: 700, cursor: saving ? 'wait' : 'pointer'
                            }}
                        >
                            {saving ? 'Saving...' : 'Save Note'}
                        </button>
                    </div>
                </div>
            ) : (
                hasNote ? (
                    <div style={{
                        borderLeft: `4px solid ${note.color_tag}`, paddingLeft: 12, display: 'flex', flexDirection: 'column', gap: 8
                    }}>
                        <div style={{ fontSize: 14, color: '#fff', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                            {note.note_content}
                        </div>
                        <div style={{ fontSize: 11, color: T.textSec }}>
                            Last Updated {new Date(note.updated_at).toLocaleDateString()}
                        </div>
                    </div>
                ) : (
                    <div style={{ fontSize: 13, color: T.textSec, fontStyle: 'italic' }}>
                        No Notes Yet. Click "+ Add Note" To Record Reads On This Player.
                    </div>
                )
            )}
        </div>
    );
}
