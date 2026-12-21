// One request per conversation per flush.
//
// Until 2026-12-21 leaving a conversation (switching to another, closing or
// minimising a dock chat, hiding the tab, closing the page) sent the draft
// and the reading position as two requests to /api/messenger/continuity. The
// continuity controller saves one field at a time on purpose: each field has
// its own revision, its own conflict and its own retry record. That stays.
// This sits between the controller and the network: draft and position saves
// for the same conversation that the controller asks for in the same turn
// travel as one request, and each save gets back its own answer, exactly the
// answer it would have had alone. The controller cannot tell the difference,
// so nothing about revisions or conflicts changes.
// MSGR-ONE-SAVE-PER-CONVERSATION-1
//
// A save that is alone in its turn (a draft saved after a pause in typing, a
// pin, a saved message, every read) is sent exactly as before, body and all.
//
// `transport(body)` resolves to { ok, status, body }.

const COMBINABLE = new Set(['draft', 'position']);
const answer = value => value && typeof value === 'object' && !Array.isArray(value);

export function createSaveBatcher(transport, { defer = run => { void Promise.resolve().then(run); } } = {}) {
    const waiting = new Map();
    // A server that does not know combined saves (a rollback under an open
    // tab) answers 400 to the whole request. From then on this page sends
    // every save on its own, as it always did.
    let combinedUnsupported = false;
    const alone = entry => { transport(entry.body).then(entry.resolve, entry.reject); };
    const dispatch = async conversationId => {
        const entries = waiting.get(conversationId);
        waiting.delete(conversationId);
        if (entries.length === 1 || combinedUnsupported) { entries.forEach(alone); return; }
        let result;
        try {
            result = await transport({ action: 'write', conversationId,
                writes: entries.map(({ body }) => ({ field: body.field, expectedRevision: body.expectedRevision, value: body.value })) });
        } catch (error) { entries.forEach(entry => entry.reject(error)); return; }
        const results = result?.body?.results;
        if (result?.ok && Array.isArray(results) && results.length === entries.length
            && entries.every((entry, index) => results[index]?.field === entry.body.field && Number.isInteger(results[index].status) && answer(results[index].body))) {
            entries.forEach((entry, index) => entry.resolve({ ok: results[index].status >= 200 && results[index].status < 300, status: results[index].status, body: results[index].body }));
        } else if (result?.status === 400) {
            combinedUnsupported = true;
            entries.forEach(alone);
        } else {
            // Refused or failed as a whole (429, 401, 5xx): each save gets
            // that answer, as it would have alone.
            entries.forEach(entry => entry.resolve(result));
        }
    };
    return body => {
        if (body?.action !== 'write' || !COMBINABLE.has(body.field) || typeof body.conversationId !== 'string') return transport(body);
        const entries = waiting.get(body.conversationId);
        if (entries?.some(entry => entry.body.field === body.field)) return transport(body);
        return new Promise((resolve, reject) => {
            if (entries) { entries.push({ body, resolve, reject }); return; }
            waiting.set(body.conversationId, [{ body, resolve, reject }]);
            defer(() => dispatch(body.conversationId));
        });
    };
}
