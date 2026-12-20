// Announces a messenger continuity save to the account's other open surfaces
// and hears theirs, without hearing its own.
//
// A BroadcastChannel message reaches every OTHER channel object on that name,
// including one in the same tab. broadcastSync() opens a fresh object for each
// send, so the page that made a save also received it, and re-read the
// conversation from the server after every save: two requests for each one
// the person caused (2026-12-20, "Too many requests" root cause 3;
// MSGR-CONTINUITY-NO-SELF-ECHO-1). Every
// relay now stamps its announcements and ignores the ones carrying its stamp.

export const CONTINUITY_SYNC_CHANNEL = 'smarter_poker_continuity_sync';

const newOrigin = () => (globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `origin_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

export function createContinuityRelay({ actorId, workspace, broadcast, listen, origin = newOrigin() }) {
    return {
        origin,
        publish(conversationId, receipt) {
            broadcast(CONTINUITY_SYNC_CHANNEL, { actorId, conversationId, workspace, origin,
                receipt: { field: receipt.field, revision: receipt.revision, ...(receipt.field === 'saved' ? { value: receipt.value } : {}) } });
        },
        subscribe(onPeerSave) {
            return listen(CONTINUITY_SYNC_CHANNEL, event => {
                if (event?.actorId !== actorId || event.origin === origin) return;
                onPeerSave(event.conversationId, event.receipt, event.workspace);
            });
        },
    };
}
