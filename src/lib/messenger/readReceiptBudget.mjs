// Read receipts (POST /api/messenger/mark-read): how often one tab may send
// them, and how many the server must therefore accept. One source for both.
//
// MSGR-READ-RECEIPT-PACE-1 (2026-12-21) root cause, found by
// __tests__/crowd-rehearsal-busy-evening.law.test.mjs:
//   1. An open conversation sends one receipt for every message that arrives.
//      Each person in it may send MESSAGE_SEND_LIMIT (30) messages a minute,
//      so two people talking in a group are enough to pass the generic 30 a
//      minute the route used. The reader was refused for reading.
//   2. A refused receipt was sent again 800 ms and 2.5 s later, inside the
//      refused minute, where it was certain to be refused again.
//
// A receipt says "read up to this message", so a later one covers every
// earlier one. The first READ_RECEIPT_BURST in a minute leave at once (opening
// conversations feels exactly as before); past that they leave at least
// READ_RECEIPT_MIN_GAP_MS apart, and a waiting receipt is replaced by the
// newer one for the same conversation.

import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const READ_RECEIPT_WINDOW_MS = 60_000;
/** Receipts that leave at once in a window: opening a conversation every two seconds, sustained. */
export const READ_RECEIPT_BURST = 30;
/** The spacing of every receipt after those. */
export const READ_RECEIPT_MIN_GAP_MS = 2_500;

export const READ_RECEIPT_LIMIT = Object.freeze({
    max: READ_RECEIPT_BURST + mostCallsInWindow(READ_RECEIPT_MIN_GAP_MS, READ_RECEIPT_WINDOW_MS),
    windowMs: READ_RECEIPT_WINDOW_MS,
});

export function createReadReceiptPace({ now = () => Date.now() } = {}) {
    let slots = []; // when receipts left, or will leave
    let closedUntil = 0;
    const waiting = new Map(); // conversation -> its newest ticket

    return {
        /**
         * Reserve the next moment a receipt may leave. `ticket.delayMs` is how
         * long to wait. A ticket still waiting for the same conversation is
         * superseded and its moment is handed to this one.
         */
        claim(conversationId = null, notBeforeMs = 0) {
            const at = now();
            const older = conversationId ? waiting.get(conversationId) : null;
            let slot;
            if (older && older.slot > at) {
                older.superseded = true;
                slot = older.slot;
            } else {
                const earliest = Math.max(at + notBeforeMs, closedUntil);
                slots = slots.filter(time => time >= at - READ_RECEIPT_WINDOW_MS);
                slot = slots.length < READ_RECEIPT_BURST ? earliest : Math.max(earliest, Math.max(...slots) + READ_RECEIPT_MIN_GAP_MS);
                slots.push(slot);
            }
            const ticket = { conversationId, slot, delayMs: slot - at, superseded: false };
            if (conversationId) waiting.set(conversationId, ticket);
            return ticket;
        },
        /** The receipt is leaving now. */
        sent(ticket) {
            if (waiting.get(ticket.conversationId) === ticket) waiting.delete(ticket.conversationId);
        },
        /** The receipt will not be sent: give its moment back unless a newer one took it. */
        release(ticket) {
            if (ticket.superseded) return;
            this.sent(ticket);
            const index = slots.indexOf(ticket.slot);
            if (index >= 0) slots.splice(index, 1);
        },
        /** The server refused: nothing leaves this tab until the time it named. */
        close(waitMs) {
            closedUntil = Math.max(closedUntil, now() + waitMs);
        },
    };
}
