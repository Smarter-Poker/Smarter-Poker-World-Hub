/**
 * Server side of the Club Commander room invite (Dan, 2026-12-22). Reads the
 * rooms with the service role and hands them to buildRoomInviteRecipients.
 * Reading never sends. A failed read throws, so "the read failed" is never
 * shown as "no room to invite".
 */
import { isExcludedVenueId } from '../poker-near-me/listedRooms.mjs';
import { isBlockedMagazineRoomEmail } from './magazineSchema.mjs';
import { buildRoomInviteDraft, buildRoomInviteRecipients } from './roomInvites.mjs';

const ID_BATCH = 100;

function batches(ids) {
    const list = [...new Set((ids || []).filter((x) => x != null && x !== '').map(String))];
    const out = [];
    for (let i = 0; i < list.length; i += ID_BATCH) out.push(list.slice(i, i + ID_BATCH));
    return out;
}

function must(res, label) {
    if (res?.error) throw new Error(`${label} read failed: ${res.error.message}`);
    return Array.isArray(res?.data) ? res.data : [];
}

/**
 * @param {object} sb service-role client
 * @param {object} opts
 * @param {Function} [opts.isBlockedEmail] the magazine-rooms blocklist (default: the shared
 *        copy in magazineSchema.mjs, which the law test keeps identical to the route's)
 */
export async function loadRoomInviteRecipients(sb, { isBlockedEmail = isBlockedMagazineRoomEmail } = {}) {
    const venues = must(
        await sb
            .from('poker_venues')
            .select('id, name, city, state, email, is_active, is_suppressed, venue_type, canonical_venue_id, claimed_by, primary_contact_id, commander_enabled')
            .eq('commander_enabled', true)
            .order('id', { ascending: true })
            .limit(1000),
        'poker_venues'
    );
    const venueIds = venues.map((v) => v.id);
    const staff = [];
    const subscriptions = [];
    for (const batch of batches(venueIds)) {
        staff.push(
            ...must(
                await sb
                    .from('commander_staff')
                    .select('venue_id, role, is_active, email, display_name, user_id, linked_user_id')
                    .in('venue_id', batch)
                    .eq('role', 'owner')
                    .limit(1000),
                'commander_staff'
            )
        );
        subscriptions.push(
            ...must(
                await sb
                    .from('commander_subscriptions')
                    .select('venue_id, owner_id, billing_email, billing_name, status')
                    .in('venue_id', batch)
                    .limit(1000),
                'commander_subscriptions'
            )
        );
    }
    const accountIds = [
        ...venues.flatMap((v) => [v.claimed_by, v.primary_contact_id]),
        ...subscriptions.map((s) => s.owner_id),
        ...staff.flatMap((s) => [s.user_id, s.linked_user_id]),
    ];
    const profiles = new Map();
    for (const batch of batches(accountIds)) {
        for (const p of must(
            await sb.from('profiles').select('id, email, full_name, display_name, role, is_admin').in('id', batch),
            'profiles'
        )) {
            profiles.set(String(p.id), p);
        }
    }
    const roomRequests = must(
        await sb
            .from('magazine_room_subscriptions')
            .select('poker_venue_id, contact_email, room_name, city, state, status')
            .limit(2000),
        'magazine_room_subscriptions'
    );
    const { recipients, leftOut } = buildRoomInviteRecipients({
        venues,
        staff,
        subscriptions,
        profiles,
        roomRequests,
        isBlockedEmail,
        isExcludedVenueId,
    });

    const sends = new Map();
    for (const batch of batches(recipients.map((r) => r.venueId))) {
        for (const s of must(
            await sb
                .from('magazine_room_invite_sends')
                .select('poker_venue_id, draft_hash, status, created_at, sent_at')
                .in('poker_venue_id', batch)
                .order('created_at', { ascending: false })
                .limit(500),
            'magazine_room_invite_sends'
        )) {
            const key = Number(s.poker_venue_id);
            if (!sends.has(key)) sends.set(key, []);
            sends.get(key).push(s);
        }
    }
    for (const r of recipients) {
        const history = sends.get(r.venueId) || [];
        const same = history.find((s) => s.draft_hash === r.draftHash);
        r.sendStatus = same ? same.status : null;
        r.lastSentAt = history.find((s) => s.status === 'sent')?.sent_at || null;
    }
    return { sample: buildRoomInviteDraft({ roomName: 'Your Room' }), recipients, leftOut };
}
