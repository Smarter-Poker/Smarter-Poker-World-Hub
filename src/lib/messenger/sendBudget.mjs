// Messenger sends: how many the server accepts, and how many a bulk sender may
// therefore use. One source for the pace of every "one message per recipient"
// flow (share to friends, share to groups, live invites, call receipts).
//
// MSGR-PACED-SEND-1 (2026-12-20). /api/messenger/send-message applies the
// generic write cap, LIMITS.write, as its anti-spam limit. Share To Friends
// looped over every selected friend with no pace, so the sends past the cap
// were refused and dropped while the toast still said they were sent. The cap
// is read here from the same LIMITS object the route passes to the limiter;
// nothing in the client repeats the number.
// __tests__/share-and-invite-sends-are-paced.law.test.mjs fails if the route
// stops using LIMITS.write or a sender stops going through pacedSend.mjs.

import { LIMITS } from '@smarter-poker/commander-shared/lib/apiRateLimit.js';

export const MESSAGE_SEND_LIMIT = Object.freeze({
    max: LIMITS.write.max,
    windowMs: LIMITS.write.windowMs,
});

// Sends left free for the person's own typing (this tab or another) while a
// bulk send is running, so a long share does not lock them out of chatting.
export const INTERACTIVE_SEND_RESERVE = 5;

// The most requests paced senders in one tab make in any one window.
export const PACED_SEND_BUDGET = MESSAGE_SEND_LIMIT.max - INTERACTIVE_SEND_RESERVE;
