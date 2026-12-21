import { useEffect, useRef, useState } from 'react';
import { authedFetch, getAccessToken } from '../lib/authUtils';
import { CONTINUITY_PREFIX, createContinuityController, isMessageId } from '../lib/messengerContinuity.mjs';
import { broadcastSync, listenBroadcast } from '../lib/broadcastSync';
import { FULL_PAGE_DRAFT_SAVE_DELAY_MS, PEER_REREAD_DELAY_MS } from '../lib/messenger/continuityBudget.mjs';
import { classifySave } from '../lib/messenger/continuityDeferral.mjs';
import { createContinuityRelay } from '../lib/messenger/continuityRelay.mjs';
import { createSaveBatcher } from '../lib/messenger/continuitySaveBatch.mjs';
import { beginSentDraft, settleSentDraft } from '../lib/messenger/sentDraft.mjs';

export default function useMessengerContinuity({ actorId, scope, workspace, identityRef }) {
    const [, render] = useState(0);
    const owner = useRef(null);
    const timers = useRef(new Map());
    if (owner.current?.scope !== scope) {
        const next = { scope, actorId, mounted: true };
        let storage = null;
        try { if (typeof window !== 'undefined') storage = window.localStorage; } catch { /* Reported if a local write is attempted. */ }
        // The relay announces this page's saves and ignores its own
        // announcements, so a save is never answered by this page's re-read.
        next.relay = createContinuityRelay({ actorId, workspace, broadcast: broadcastSync, listen: listenBroadcast, rereadDelayMs: PEER_REREAD_DELAY_MS });
        next.deferrals = new Map();
        // A draft and a reading position leaving together travel as one
        // request (continuitySaveBatch.mjs). `keepalive` lets a save started
        // while the page is closing finish after it has gone.
        const send = createSaveBatcher(async body => {
            const reply = await authedFetch('/api/messenger/continuity', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                body: JSON.stringify(body), ...(body.action === 'write' ? { keepalive: true } : {}),
            });
            let answer = null;
            try { answer = await reply.json(); } catch { answer = { success: false, error: 'Change Could Not Be Saved' }; }
            return { ok: reply.ok, status: reply.status, body: answer };
        });
        next.controller = createContinuityController({ actorId, workspace, storage,
            isCurrent: () => owner.current === next && identityRef.current === actorId,
            changed: () => { if (next.mounted) render(value => value + 1); },
            committed: (conversationId, receipt) => next.relay.publish(conversationId, receipt),
            request: async body => {
                const response = await send(body);
                const data = response.body;
                // A refused automatic save is retried here after the server's
                // wait and never shown (continuityDeferral.mjs).
                const verdict = classifySave(next.deferrals, body, response.status, data);
                if (verdict.deferred) {
                    if (owner.current === next) schedule(next.controller, body.conversationId, body.field, verdict.seconds * 1000);
                    return { ok: false, status: response.status, body: verdict.body };
                }
                return { ok: response.ok, status: response.status, body: data };
            },
        });
        owner.current = next;
    }
    const controller = owner.current.controller;
    // One pending save per conversation and field. `delayMs` null means "no
    // timer": the save waits for the next flush (leaving the conversation,
    // hiding the tab, closing the page).
    function schedule(selectedController, conversationId, field, delayMs) {
        const key = `${scope}:${conversationId}:${field}`;
        clearTimeout(timers.current.get(key)?.timer);
        const timer = delayMs == null ? null : setTimeout(() => { timers.current.delete(key); void selectedController.write(conversationId, field); }, delayMs);
        timers.current.set(key, { timer, controller: selectedController, conversationId, field });
    }
    const flush = (conversationId, selectedController = controller) => {
        for (const [key, pending] of timers.current) {
            if (pending.controller !== selectedController) continue;
            if (conversationId && pending.conversationId !== conversationId) continue;
            clearTimeout(pending.timer); timers.current.delete(key);
            void pending.controller.write(pending.conversationId, pending.field);
        }
    };
    useEffect(() => {
        const activeOwner = owner.current;
        activeOwner.mounted = true;
        if (actorId) void controller.read();
        const refresh = () => { if (document.visibilityState === 'visible' && actorId) void controller.read(); };
        // Hiding the tab is leaving: phones often never fire pagehide.
        const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
        const stop = activeOwner.relay.subscribe((conversationId, receipt, eventWorkspace) => controller.acceptCommit(conversationId, receipt, eventWorkspace));
        const storage = event => {
            const prefix = `${CONTINUITY_PREFIX}${actorId}:`;
            if (event.key?.startsWith(prefix) && isMessageId(event.key.slice(prefix.length))) controller.acceptLocal(event.key.slice(prefix.length));
        };
        const leaving = () => flush();
        window.addEventListener('storage', storage);
        window.addEventListener('focus', refresh);
        window.addEventListener('pagehide', leaving);
        document.addEventListener?.('visibilitychange', hidden);
        return () => {
            flush();
            activeOwner.mounted = false;
            for (const [key, pending] of timers.current) if (pending.controller === controller) {
                clearTimeout(pending.timer); timers.current.delete(key);
            }
            stop(); window.removeEventListener('storage', storage); window.removeEventListener('focus', refresh); window.removeEventListener('pagehide', leaving); document.removeEventListener?.('visibilitychange', hidden);
        };
    }, [controller, actorId]);
    const edit = (conversationId, field, value) => {
        if (!controller.edit(conversationId, field, value)) return;
        // Drafts save after a pause in typing; the reading position waits for a flush.
        schedule(controller, conversationId, field, field === 'draft' ? FULL_PAGE_DRAFT_SAVE_DELAY_MS : null);
    };
    // A send clears its draft on the server (src/lib/messenger/sentDraft.mjs).
    // The composer empties when the message is recorded; the pending draft
    // save is withdrawn, and one is scheduled afterwards only if the server
    // did not clear the draft or the person has typed since.
    const beginSend = (conversationId, captured) => {
        const ticket = beginSentDraft(controller, conversationId, captured, { clearNow: true });
        if (!ticket) return null;
        const key = `${scope}:${conversationId}:draft`;
        clearTimeout(timers.current.get(key)?.timer); timers.current.delete(key);
        return { ...ticket, controller };
    };
    const endSend = (ticket, outcome) => {
        if (settleSentDraft(ticket.controller, ticket, outcome) === 'save') schedule(ticket.controller, ticket.conversationId, 'draft', FULL_PAGE_DRAFT_SAVE_DELAY_MS);
    };
    return { controller, edit, flush, beginSend, endSend };
}
