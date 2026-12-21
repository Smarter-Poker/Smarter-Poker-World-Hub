import { createMessengerSendOperation } from '../messengerSendOperation.mjs';
import { sanitizeMessage } from '../../utils/messageSanitizer.js';
import { canUseWelcome } from './joinWelcome.mjs';

// One feed refresh and one request per Messenger endpoint per player.
// Both the targeted feed and the write limiter allow 30 per request/window.
export const WELCOME_LIMIT = 30;
export const WELCOME_TEMPLATES = {
    Welcome: 'Welcome to {club}, {player}! Glad to have you at the tables. Let me know if you need anything.',
    'First Game': 'Hi {player}, welcome to {club}! I can help you find a table or get started with your first game.',
    Tournaments: 'Welcome to {club}, {player}! Let me know if you would like help finding your first tournament.',
};
const uuid = value => typeof value === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function welcomeRecipients(rows, actorId) {
    if (!uuid(actorId)) return [];
    const eligible = new Map();
    for (const row of rows) {
        const { id, joinNotice: notice } = row;
        if (notice?.stale || row.data?.join_closed || row.data?.join_dismissed || !uuid(id) || !uuid(notice?.playerId) || !uuid(notice.clubId) ||
            !canUseWelcome(row, actorId, notice.playerId, id)) continue;
        // Bulk outreach must not reopen a closed case or step on another
        // operator's assignment. Re-evaluated against the targeted feed on send.
        if (notice.followUp?.status === 'closed' ||
            (notice.followUp?.status === 'handling' && notice.followUp.assigneeId !== actorId)) continue;
        // One DM per person in a batch, including a player in multiple clubs.
        if (eligible.has(notice.playerId)) continue;
        eligible.set(notice.playerId, {
            id, actorId, staffRevision: notice.followUp?.revision ?? null, recipientId: notice.playerId, clubId: notice.clubId,
            player: row.actor_name || 'Player', playerNumber: notice.playerNumber || null,
            campaign: notice.campaign || notice.ticket?.campaign || null,
            club: notice.clubName || 'the club',
        });
    }
    return [...eligible.values()];
}

export function welcomePreview(people, template) {
    if (typeof template !== 'string' || !template.trim() || template.length > 2000) return [];
    return people.slice(0, WELCOME_LIMIT).map(person => ({
        ...person,
        // Replace tokens in one pass, including literal dollar signs in aliases.
        text: sanitizeMessage(template.trim().replace(/\{(player|club)\}/g, (_, field) => person[field])),
    }));
}

export function validPreview(preview) {
    return preview.length > 0 && preview.length <= WELCOME_LIMIT &&
        new Set(preview.map(p => p.recipientId)).size === preview.length &&
        new Set(preview.map(p => p.id)).size === preview.length &&
        preview.every(p => uuid(p.id) && uuid(p.actorId) && uuid(p.recipientId) && uuid(p.clubId) &&
            p.actorId === preview[0].actorId && typeof p.text === 'string' && p.text.trim() && p.text.length <= 2000);
}

function unchanged(target, current) {
    return current && ['id', 'actorId', 'staffRevision', 'recipientId', 'clubId', 'player', 'playerNumber', 'club', 'campaign']
        .every(key => target[key] === current[key]);
}

// Run only after an explicit confirmation of the exact preview. No background
// work or retries. The receipt UUID survives response loss and later rechecks.
export async function sendWelcomePreview(preview, { request, currentActor }) {
    if (!validPreview(preview)) throw new Error('Check The Welcome Preview');
    const actor = preview[0].actorId;
    if (currentActor() !== actor) throw new Error('Account Changed. Reload Notifications.');
    const lookup = await request('/api/notifications/feed?ids=' + preview.map(p => p.id).join(','), { cache: 'no-store' });
    const fresh = lookup.ok && await lookup.json();
    if (!fresh?.success || !Array.isArray(fresh.notifications)) throw new Error('Unable To Check Memberships');
    const eligible = welcomeRecipients(fresh.notifications, actor);
    const results = [];
    const post = (route, body) => request('/api/messenger/' + route, {method:'POST', cache:'no-store', body});
    let stopped = false;
    for (const target of preview) {
        let status = 'Skipped';
        const current = eligible.find(person => person.id === target.id);
        if (!stopped && currentActor() === actor && unchanged(target, current)) {
            let submitted = false;
            try {
                const start = await post('start-conversation', JSON.stringify({
                    otherUserId:target.recipientId, welcomeNotice:target.id,
                }));
                const thread = await start.json();
                if (start.status === 429 || start.status === 401) stopped = true;
                if (start.status === 409 && thread.code === 'already_welcomed') status = 'Already Welcomed';
                if (start.ok && thread.success === true && currentActor() === actor) {
                    const operation = createMessengerSendOperation({actorId:actor, conversationId:thread.conversationId,
                        requestId:target.id, content:target.text});
                    submitted = true;
                    const response = await post('send-message', operation.body);
                    const receipt = await response.json();
                    if (response.status === 429 || response.status === 401) stopped = true;
                    if (response.ok && receipt.success === true && uuid(receipt.msgId) && receipt.requestId === target.id) {
                        status = receipt.replayed ? 'Already Welcomed' : 'Sent';
                    } else if (response.status === 409 && receipt.code === 'already_welcomed') {
                        status = 'Already Welcomed';
                    } else if (response.ok || response.status >= 500 || response.status === 409) status = 'Unconfirmed';
                }
            } catch {
                status = submitted ? 'Unconfirmed' : 'Skipped';
                stopped = true;
            }
        } else if (fresh.notifications.some(row => row.id === target.id && row.user_id === actor &&
            row.joinNotice?.playerId === target.recipientId && row.joinNotice.welcomed)) {
            status = 'Already Welcomed';
        }
        results.push({id:target.id, player:target.player, playerNumber:target.playerNumber, status});
    }
    return results;
}
