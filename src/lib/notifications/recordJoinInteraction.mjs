// The caller-scoped write already succeeded. Reporting an interaction
// cannot invalidate it or cause the client to retry a completed mutation.
export async function recordJoinInteraction(db, viewer, rows, action) {
    try {
        const { error } = await db.rpc('record_club_join_interaction', {
            p_viewer: viewer, p_ids: rows.map(row => row.id), p_action: action,
        });
        if (error) throw error;
    } catch (error) {
        console.warn('[Notifications] Join Interaction Unavailable', action, error?.code);
    }
}
