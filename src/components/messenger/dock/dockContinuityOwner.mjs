import { createContinuityController, continuityWorkspaceKey } from './messengerContinuity.mjs';
import { DOCK_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS } from '../../../lib/messenger/continuityBudget.mjs';
import { classifySave, isDeferredSave } from '../../../lib/messenger/continuityDeferral.mjs';
import { createContinuityRelay } from '../../../lib/messenger/continuityRelay.mjs';
import { createSaveBatcher } from '../../../lib/messenger/continuitySaveBatch.mjs';
import { beginSentDraft, settleSentDraft } from '../../../lib/messenger/sentDraft.mjs';

// The strip above a dock composer. Quiet: a draft or reading position that
// differs on another device, and an automatic save the server asked to wait
// for (it is sent again here, see `request` below). MSGR-DOCK-SYNC-QUIET-1
export const dockSyncNeedsAttention = (controller, conversationId) => [...controller.errors.values()].some(item => !isDeferredSave(item)
    && !(['draft', 'position'].includes(item.field) && controller.state(item.conversationId || conversationId)[item.field]?.conflict));

// One account/workspace owner survives native panel minimize/restore. The
// established controller then sees every newer edit before any delayed receipt.
//
// The owner also holds what belongs to that controller rather than to one
// open chat (2026-12-20, the same behaviour as the full-page messenger in
// src/hooks/useMessengerContinuity.js):
//   - the relay: saves are announced with this controller's stamp and its own
//     announcements are ignored, so a chat never re-reads the conversation in
//     answer to its own save; a peer's saves are answered once per
//     conversation per PEER_REREAD_DELAY_MS;
//   - the pending saves: a draft is saved DOCK_DRAFT_SAVE_DELAY_MS after
//     typing pauses, the reading position only on flush (closing or
//     minimising the chat, hiding the tab, leaving the page);
//   - a refused automatic save: nothing is shown and it is sent again after
//     the server's wait, a bounded number of times.
export function createDockContinuityOwner({ getIdentity, notify, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id) }) {
    const controllers = new Map();
    const surfaces = new Map();
    let generation = 0;
    const schedule = (controller, conversationId, field, delayMs) => {
        const surface = surfaces.get(controller);
        if (!surface) return;
        const key = `${conversationId}:${field}`;
        clearTimer(surface.pending.get(key)?.timer);
        // `delayMs` null means "no timer": the save waits for the next flush.
        const timer = delayMs == null ? null : setTimer(() => { surface.pending.delete(key); void controller.write(conversationId, field); }, delayMs);
        surface.pending.set(key, { timer, conversationId, field });
    };
    const unschedule = (controller, conversationId, field) => {
        const pending = surfaces.get(controller)?.pending;
        const key = `${conversationId}:${field}`;
        if (!pending?.has(key)) return;
        clearTimer(pending.get(key).timer); pending.delete(key);
    };
    return {
        clear() {
            generation++;
            for (const surface of surfaces.values()) for (const waiting of surface.pending.values()) clearTimer(waiting.timer);
            surfaces.clear(); controllers.clear();
        },
        get(actorId, workspace, options) {
            const key = `${actorId}:${continuityWorkspaceKey(workspace)}`;
            if (!controllers.has(key)) {
                const epoch = generation;
                const { broadcast = () => {}, listen = () => () => {}, request, ...rest } = options;
                // A draft and a reading position leaving together travel as
                // one request (continuitySaveBatch.mjs).
                const send = createSaveBatcher(request);
                const surface = { pending: new Map(), deferrals: new Map(),
                    relay: createContinuityRelay({ actorId, workspace, broadcast, listen, rereadDelayMs: PEER_REREAD_DELAY_MS, setTimer, clearTimer }) };
                const controller = createContinuityController({ ...rest, actorId, workspace,
                    isCurrent: () => generation === epoch && getIdentity() === actorId,
                    changed: notify,
                    committed: (conversationId, receipt) => surface.relay.publish(conversationId, receipt),
                    request: async body => {
                        const result = await send(body);
                        const verdict = classifySave(surface.deferrals, body, result.status, result.body);
                        if (!verdict.deferred) return result;
                        if (generation === epoch) schedule(controller, body.conversationId, body.field, verdict.seconds * 1000);
                        return { ok: false, status: result.status, body: verdict.body };
                    },
                });
                controllers.set(key, controller);
                surfaces.set(controller, surface);
            }
            return controllers.get(key);
        },
        // An edit by the person in an open chat, and when it is saved.
        edit(controller, conversationId, field, value) {
            if (!controller.edit(conversationId, field, value)) return;
            schedule(controller, conversationId, field, field === 'draft' ? DOCK_DRAFT_SAVE_DELAY_MS : null);
        },
        // Leaving: every save still waiting for this conversation goes now.
        flush(controller, conversationId) {
            const pending = surfaces.get(controller)?.pending;
            if (!pending) return;
            for (const [key, waiting] of [...pending]) {
                if (waiting.conversationId !== conversationId) continue;
                clearTimer(waiting.timer); pending.delete(key);
                void controller.write(waiting.conversationId, waiting.field);
            }
        },
        // Saves made by the account's other surfaces (another tab, the
        // full-page messenger in this tab) for one conversation.
        subscribe(controller, conversationId) {
            const surface = surfaces.get(controller);
            if (!surface) return () => {};
            return surface.relay.subscribe((changedId, receipt, eventWorkspace) => {
                if (changedId === conversationId) controller.acceptCommit(conversationId, receipt, eventWorkspace);
            });
        },
        needsAttention: dockSyncNeedsAttention,
        // A send clears its draft on the server (src/lib/messenger/sentDraft.mjs).
        // `captured` is the draft the message was written from. The pending
        // draft save is withdrawn while the send is on its way. A null ticket
        // means the draft is cleared the old way, with one save of its own.
        beginSend(controller, conversationId, captured) {
            const ticket = beginSentDraft(controller, conversationId, captured);
            if (ticket) unschedule(controller, conversationId, 'draft');
            return ticket;
        },
        endSend(controller, conversationId, ticket, captured, outcome) {
            if (ticket) {
                if (settleSentDraft(controller, ticket, outcome) === 'save') schedule(controller, conversationId, 'draft', DOCK_DRAFT_SAVE_DELAY_MS);
            } else if (outcome.sent && captured && controller.clearDraftIfUnchanged(conversationId, captured)) unschedule(controller, conversationId, 'draft');
        },
    };
}
