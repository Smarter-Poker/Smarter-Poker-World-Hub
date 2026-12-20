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

// `rereadDelayMs` batches what a peer's saves cost this surface: every notice
// is answered by a re-read of that conversation from the server, so ten quick
// saves in another tab used to mean ten re-reads here. Notices for one
// conversation are now held for the delay and answered once, with the newest
// receipt. A "saved message" notice carries the item itself and is delivered
// at once. MSGR-PEER-REREADS-ARE-BATCHED-1
export function createContinuityRelay({ actorId, workspace, broadcast, listen, origin = newOrigin(), rereadDelayMs = 0,
    setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id) }) {
    return {
        origin,
        publish(conversationId, receipt) {
            broadcast(CONTINUITY_SYNC_CHANNEL, { actorId, conversationId, workspace, origin,
                receipt: { field: receipt.field, revision: receipt.revision, ...(receipt.field === 'saved' ? { value: receipt.value } : {}) } });
        },
        subscribe(onPeerSave) {
            const held = new Map();
            const stop = listen(CONTINUITY_SYNC_CHANNEL, event => {
                if (event?.actorId !== actorId || event.origin === origin) return;
                if (!(rereadDelayMs > 0) || event.receipt?.field === 'saved') {
                    onPeerSave(event.conversationId, event.receipt, event.workspace);
                    return;
                }
                const key = `${JSON.stringify(event.workspace ?? null)}:${event.conversationId}`;
                const waiting = held.get(key);
                if (waiting) { waiting.event = event; return; }
                const entry = { event, timer: null };
                entry.timer = setTimer(() => {
                    held.delete(key);
                    onPeerSave(entry.event.conversationId, entry.event.receipt, entry.event.workspace);
                }, rereadDelayMs);
                held.set(key, entry);
            });
            return () => {
                for (const entry of held.values()) clearTimer(entry.timer);
                held.clear();
                stop();
            };
        },
    };
}
