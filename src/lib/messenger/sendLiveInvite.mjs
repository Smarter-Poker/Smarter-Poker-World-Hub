// One sender for a live co-host invite: open the direct conversation, then
// post the invite through the paced sender (MSGR-PACED-SEND-1). Used by the
// Go Live guest picker and the live viewer list, which each had their own copy.

import { encodeLiveInvite } from './liveInvite.mjs';
import { sendPaced, notSentText } from './pacedSend.mjs';

export const START_CONVERSATION_PATH = '/api/messenger/start-conversation';

/**
 * Resolves { sent, unsent, problem }.
 *   unsent  - the message to pass back as `earlier` on the next tap, so the
 *             retry reuses its requestId and cannot create a second invite.
 *   problem - the line to show the person when it was not sent.
 */
export async function sendLiveInvite({ recipientId, streamId, inviteCode, earlier = null, getToken, deps = {} }) {
    const doFetch = deps.fetch || globalThis.fetch;
    const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });
    const content = encodeLiveInvite({ roomId: streamId, inviteCode });
    if (!recipientId || !content || !getToken()) return { sent: false, unsent: earlier, problem: notSentText('failed', 'Invite') };

    const message = earlier && earlier.content === content ? earlier : {
        key: recipientId,
        content,
        message_type: 'text',
        // The canonical endpoint: writes social_conversations and the
        // participant rows, and applies the friend / request / block rules.
        openConversation: async () => {
            const response = await doFetch(START_CONVERSATION_PATH, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify({ otherUserId: recipientId }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data?.conversationId) {
                throw Object.assign(new Error('Could not open conversation'), {
                    status: response.status,
                    retryAfter: response.headers?.get?.('Retry-After') || data?.retryAfter,
                });
            }
            return data.conversationId;
        },
    };

    // One refusal is waited out; a second means Messenger is busy right now.
    const outcome = await sendPaced([message], { ...deps, headers: authHeaders, maxRefusals: 1 });
    if (outcome.sent.length === 1) return { sent: true, unsent: null, problem: '' };
    const unsent = outcome.notSent[0];
    return { sent: false, unsent, problem: notSentText(unsent.reason, 'Invite') };
}
