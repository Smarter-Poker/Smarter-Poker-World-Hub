/**
 * Canonical message-reaction helpers shared by pages/hub/messenger.js and
 * src/components/messenger/MessageBubble.js.
 *
 * /api/messenger/get-messages returns reactions as an array of
 * `{ reaction: string, user_id: string }` rows. Previously handleReaction in
 * pages/hub/messenger.js mutated `m.reactions` into a plain object
 * `{ [emoji]: userIds[] }`, which crashed MessageBubble's `reactions.reduce(...)`
 * with `TypeError: et.reduce is not a function` whenever a user toggled a
 * reaction on /hub/messenger.
 */

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡', '🔥', '👏', '🎯', '💎', '♠️', '♥️'];

// Superset of picker reactions and legacy API reactions so UI picker and
// /api/messenger/react-message share a single authoritative whitelist.
export const ALLOWED_REACTIONS = new Set([
    ...REACTION_EMOJIS,
    '👎',
    '🎉',
    '🙏',
    '🤔',
    '✅',
    '💯',
]);

export function hasUserReacted(raw, emoji, userId) {
    if (!emoji || userId == null || String(userId).length === 0) return false;
    const uid = String(userId);
    return normalizeMessageReactions(raw).some(r => r.reaction === emoji && r.user_id === uid);
}

export function normalizeMessageReactions(raw) {
    if (Array.isArray(raw)) {
        const out = [];
        for (const item of raw) {
            if (!item || typeof item !== 'object') continue;
            const reaction = typeof item.reaction === 'string' ? item.reaction : '';
            if (!reaction) continue;
            out.push({
                reaction,
                user_id: item.user_id != null ? String(item.user_id) : '',
            });
        }
        return out;
    }

    // Legacy / malformed plain-object shape: `{ [emoji]: userId[] | number }`.
    if (raw && typeof raw === 'object') {
        const out = [];
        for (const [emoji, value] of Object.entries(raw)) {
            if (!emoji) continue;
            if (Array.isArray(value)) {
                for (const uid of value) {
                    if (uid != null && String(uid).length > 0) {
                        out.push({ reaction: emoji, user_id: String(uid) });
                    }
                }
            } else if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
                const count = Math.min(Math.floor(value), 500);
                for (let i = 0; i < count; i++) {
                    out.push({ reaction: emoji, user_id: '' });
                }
            }
        }
        return out;
    }

    return [];
}

export function toggleMessageReaction(raw, emoji, userId) {
    const list = normalizeMessageReactions(raw);
    if (!emoji || userId == null || String(userId).length === 0) return list;
    const uid = String(userId);
    const hasReacted = list.some(r => r.reaction === emoji && r.user_id === uid);
    if (hasReacted) {
        return list.filter(r => !(r.reaction === emoji && r.user_id === uid));
    }
    return [...list, { reaction: emoji, user_id: uid }];
}

export function groupMessageReactions(raw) {
    const grouped = {};
    for (const item of normalizeMessageReactions(raw)) {
        grouped[item.reaction] = (grouped[item.reaction] || 0) + 1;
    }
    return grouped;
}
