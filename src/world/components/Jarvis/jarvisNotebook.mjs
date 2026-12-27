/**
 * The Tilt Journal and Opponent Profiler rows, in the shape the database keeps.
 *
 * Until 2026-12-26 both tools wrote fields these tables do not have, under ids
 * that are not UUIDs, so every save was refused and nothing was ever stored.
 * Scripts and tests check this mapping against scripts/ci/world-hub-schema-manifest.json.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMPTY_STATS = Object.freeze({ vpip: '?', pfr: '?', aggression: '?', foldToRaise: '?' });

/** Both tables key on a UUID. Older device entries used the clock. */
export function notebookId(id) {
    if (typeof id === 'string' && UUID_RE.test(id)) return id;
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function tiltEntryToRow(userId, entry) {
    return {
        id: notebookId(entry.id),
        user_id: userId,
        entry_type: 'tilt',
        trigger_event: entry.trigger,
        intensity: entry.intensity,
        reflection: entry.situation || null,
        action_taken: entry.response || null,
        created_at: entry.timestamp,
    };
}

export function rowToTiltEntry(row) {
    return {
        id: row.id,
        timestamp: row.created_at,
        trigger: row.trigger_event || '',
        intensity: row.intensity ?? 3,
        situation: row.reflection || '',
        response: row.action_taken || '',
        outcome: '',
    };
}

export function opponentToRow(userId, profile) {
    return {
        id: notebookId(profile.id),
        user_id: userId,
        opponent_name: profile.name,
        play_style: profile.style,
        notes: (profile.notes || []).join('\n') || null,
        tendencies: { position: profile.position, stats: profile.stats, tags: profile.tags || [], notes: profile.notes || [] },
        updated_at: new Date().toISOString(),
    };
}

export function rowToOpponent(row) {
    const t = row.tendencies || {};
    return {
        id: row.id,
        name: row.opponent_name || 'Villain',
        position: t.position || 'Unknown',
        notes: Array.isArray(t.notes) ? t.notes : String(row.notes || '').split('\n').filter(Boolean),
        style: row.play_style || 'unknown',
        stats: { ...EMPTY_STATS, ...(t.stats || {}) },
        tags: Array.isArray(t.tags) ? t.tags : [],
    };
}
