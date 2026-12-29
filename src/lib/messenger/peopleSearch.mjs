import { withMessengerDisplayName } from '../messengerDisplayName.mjs';

export function peopleNeedle(query) {
    return String(query ?? '').trim().replace(/^[@#]/, '').trim().toLowerCase();
}

export function isPersonalDirect(conversation) {
    return Boolean(conversation?.otherUser?.id && !conversation.otherUser.is_club_identity
        && !conversation.is_group && !conversation.isJarvis && !conversation.isAccounting
        && !conversation.isRequest && !conversation.clubId && !conversation.dockWorkspace?.clubId);
}

export function rankPeople(rows, conversations, query, viewerId, blocked = []) {
    const needle = peopleNeedle(query);
    if (needle.length < 2) return [];
    const peers = new Set(conversations.filter(isPersonalDirect)
        .map(c => c.otherUser?.id).filter(Boolean));
    const excluded = new Set([viewerId, ...blocked]);
    const matches = new Map();
    for (const row of rows) {
        if (!row?.id || excluded.has(row.id) || matches.has(row.id)) continue;
        const user = withMessengerDisplayName(row);
        if (!user) continue;
        const fields = [user.display_name, user.username, user.player_number]
            .map(value => String(value ?? '').toLowerCase());
        if (!fields.some(field => field.includes(needle))) continue;
        const exact = fields.includes(needle);
        const existing = peers.has(row.id);
        const prefix = fields.some(field => field.startsWith(needle));
        matches.set(row.id, { user, score: Number(exact) * 4 + Number(existing) * 2 + Number(prefix) });
    }
    return [...matches.values()].sort((a, b) => b.score - a.score
        || a.user.display_name.localeCompare(b.user.display_name) || a.user.id.localeCompare(b.user.id))
        .slice(0, 10).map(hit => hit.user);
}

export function matchedParts(value, query) {
    const text = String(value ?? '');
    const needle = peopleNeedle(query);
    if (!needle) return [text];
    const literal = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.split(new RegExp('(' + literal + ')', 'gi'));
}
