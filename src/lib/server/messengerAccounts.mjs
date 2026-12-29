import { selectInBatches } from '../inBatches.mjs';
import { isOfficialMessengerAccount, SMARTER_POKER_OFFICIAL_ID } from '../../components/messenger/dock/dockState.mjs';

// Same identity as the Arena router's kings-club slug.
const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

const clean = value => typeof value === 'string' ? value.trim() : '';

// Only project peers from the authorized workspace. Never put private names
// on otherUser, which also travels to calls, forwards and notifications.
export async function messengerAccounts(db, caller, viewerId, workspace) {
    const direct = (workspace.conversations || []).filter(row => !row.is_group &&
        !row.isAccounting && !row.otherUser?.is_club_identity && row.otherUser?.id);
    if (!viewerId || !direct.length) return workspace;

    // Ruling 25. Use the caller's token, never service role or club membership,
    // to ask the database. Missing authority can only yield public fields.
    const { data: allowed, error: denied } = await caller.rpc('fn_is_platform_admin');
    const staff = !denied && allowed === true;
    const columns = staff ? 'id,username,alias,full_name,first_name,last_name' : 'id,username,alias';
    const { data, error } = await selectInBatches(direct.map(row => row.otherUser.id),
        ids => db.from('profiles').select(columns).in('id', ids));
    if (error) throw new Error('Messenger Profile Lookup Unavailable');
    // This is the authenticated viewer's active membership list from
    // getMessengerClubs. Platform name visibility does not grant club access.
    const managesKings = workspace.clubs?.some(club => club.id === KINGS_CLUB_ID && club.canManage === true);
    const profiles = new Map(data.map(p => [p.id, p]));
    for (const row of direct) {
        const profile = profiles.get(row.otherUser.id);
        if (!profile) continue;
        const username = clean(profile.username);
        row.otherUser = { ...row.otherUser, username: username || null };
        row.pokerAlias = username || clean(profile.alias) || null;
        if (managesKings && row.pokerAlias && !isOfficialMessengerAccount(profile)) {
            row.kingsManager = { viewerId, playerId: profile.id };
        }
        if (staff) {
            const realName = clean(profile.full_name) ||
                [clean(profile.first_name), clean(profile.last_name)].filter(Boolean).join(' ');
            if (realName) row.staffName = { viewerId, realName };
        }
    }
    return workspace;
}

// The shared conversation preview predates account-only hides. Only the
// private page reader knows which official message this recipient can see.
export async function officialInboxPreview(db, userId, inbox) {
    const threads = new Map();
    for (const row of [...(inbox.conversations || []), inbox.conversation]) {
        if (!row?.id || row.is_group || row.isAccounting || row.otherUser?.id !== SMARTER_POKER_OFFICIAL_ID) continue;
        row.last_message_preview = null;
        if (!threads.has(row.id)) threads.set(row.id, []);
        threads.get(row.id).push(row);
    }
    for (const [id, rows] of threads) {
        try {
            const { data, error } = await db.rpc('fn_messenger_private_message_page', {
                p_user_id: userId, p_conversation_id: id, p_before: null, p_before_id: null, p_limit: 1,
            });
            const latest = data?.[0];
            if (error || latest?.conversation_id !== id || latest.is_deleted || typeof latest.content !== 'string') continue;
            for (const row of rows) row.last_message_preview = latest.content.slice(0, 200);
        } catch {
            // A failed preview must not expose the shared text or block the inbox.
            console.warn('[Messenger] Official preview unavailable');
        }
    }
    return inbox;
}
