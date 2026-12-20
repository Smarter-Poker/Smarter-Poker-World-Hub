/**
 * PERMANENT LAW: Messenger Workspace Single-Pass & Dock/Boot Refresh Coalescing
 *
 * Prevents two high-CPU regression classes in World Hub:
 *   1. Multi-pass DB/RPC fan-out in `src/lib/messengerWorkspace.mjs` across
 *      club folders, shared/null contexts (page-less Club Arena clubs & personal
 *      inbox), `fn_messenger_private_accounting_threads`, draft thread probes,
 *      and per-club `accounting_conversations` prefilters.
 *   2. Double mount + initial Realtime `SUBSCRIBED` fetches and uncoalesced
 *      clean in-flight refreshes in `MessengerDock.jsx` and sibling Messenger
 *      surfaces (`MessengerChat.jsx`, `useUnreadCount.jsx`), while guaranteeing
 *      zero dropped updates on mid-flight Realtime mutations and full catch-up
 *      on `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` -> `SUBSCRIBED` reconnects.
 */
import aliasComponents from './helpers/messengerAlias.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import {
    getMessengerWorkspace,
    getMessengerUnreadSummary,
    listUnreadMessengerConversationIds,
    collapseIssuerThreads,
    POSTGREST_MAX_ROWS,
} from '../src/lib/messengerWorkspace.mjs';
import { enrichMessengerClubRelationships } from '../src/lib/messengerClubRelationships.mjs';
import { compareConversations } from '../src/lib/messengerOrganization.mjs';
import * as dockStateMod from '../src/components/messenger/dock/dockState.mjs';
import * as refreshGateMod from '../src/lib/messenger/refreshGate.mjs';
import * as continuityOwnerMod from '../src/components/messenger/dock/dockContinuityOwner.mjs';
import * as previewMod from '../src/lib/messengerPreview.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const USER_ID = '00000000-0000-4000-8000-000000000001';
const uuid = (prefix, n) => `${prefix}${String(n).padStart(12, '0')}`;
const peerId = (n) => uuid('00000000-0000-4000-9000-', n);
const clubId = (n) => uuid('10000000-0000-4000-8000-', n);
const pageId = (n) => uuid('20000000-0000-4000-8000-', n);
const unionId = (n) => uuid('50000000-0000-4000-8000-', n);
const threadId = (bucket, n) => uuid(`3${String(bucket).padStart(7, '0')}-0000-4000-8000-`, n);

/**
 * Builds a deterministic 3-club fixture covering:
 *  - Personal DMs + group thread + 1 unsent 0-message draft thread
 *  - Club 1: has social page, club messages + received club invoice + union invoice + hidden issued invoice
 *  - Club 2: has social page (or page-less when `pagelessClubs` includes 2), club messages ONLY (0 accounting rows)
 *  - Club 3: has social page (or page-less when `pagelessClubs` includes 3), club messages + actionable union invoice + discussed issued invoice
 */
function createThreeClubFixture({ pagelessClubs = new Set() } = {}) {
    const clubs = [1, 2, 3].map((i) => ({
        id: clubId(i),
        name: `Club ${i}`,
        avatar_url: `https://cdn.smarter.poker/club-${i}.webp`,
        owner_id: i === 1 || i === 3 ? USER_ID : peerId(90 + i),
    }));
    const clubMembers = [
        { user_id: USER_ID, club_id: clubId(1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: USER_ID, club_id: clubId(2), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: USER_ID, club_id: clubId(3), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true },
    ];
    const socialPages = [1, 2, 3]
        .filter((i) => !pagelessClubs.has(i))
        .map((i) => ({
            id: pageId(i),
            name: `Club ${i} Page`,
            avatar_url: clubs[i - 1].avatar_url,
            linked_entity_id: clubId(i),
            linked_entity_type: 'club',
        }));

    const contextForClub = (i) => (pagelessClubs.has(i) ? null : pageId(i));
    const rpcRows = [];
    const socialConversations = [];
    const accountingConversations = [];
    const invoiceState = new Map(); // convId -> { recipient_visible, requires_action, preview, at }

    const addThread = ({
        id,
        context = null,
        isGroup = false,
        title = null,
        unread = 0,
        peer = 1,
        minuteOffset = 1,
        preview = 'Hello there',
        accounting = null,
    }) => {
        const at = new Date(Date.UTC(2026, 11, 1, 12, 0, 0) + minuteOffset * 60_000).toISOString();
        rpcRows.push({
            conversation_id: id,
            context,
            is_group: isGroup,
            title,
            unread_count: unread,
            other_user_id: isGroup ? null : peerId(peer),
            other_user_username: isGroup ? null : `Player_${peer}`,
            other_user_avatar: isGroup ? null : `/avatars/p${peer}.webp`,
            last_message_at: at,
        });
        socialConversations.push({
            id,
            is_request: false,
            request_sender_id: null,
            last_message_preview: preview,
            group_name: title,
        });
        if (accounting) {
            accountingConversations.push({
                conversation_id: id,
                scope_id: accounting.scopeId,
                recipient_id: accounting.recipientId,
                sender_id: accounting.senderId,
                issuer_type: accounting.issuerType,
                issuer_id: accounting.issuerId,
                last_discussion_at: accounting.lastDiscussionAt || null,
            });
            invoiceState.set(id, {
                recipient_visible: accounting.recipientVisible !== false,
                requires_action: accounting.requiresAction === true,
                preview: accounting.preview || 'Weekly Statement',
                at,
            });
        }
    };

    // Personal threads (bucket 0)
    addThread({ id: threadId(0, 1), context: null, unread: 2, peer: 11, minuteOffset: 10, preview: 'Personal unread' });
    addThread({ id: threadId(0, 2), context: null, isGroup: true, title: 'Home Crew', unread: 0, minuteOffset: 20, preview: 'Personal group' });

    // 0-message unsent personal draft thread (not returned by fn_get_user_conversations)
    const draftConvId = threadId(9, 1);
    socialConversations.push({
        id: draftConvId,
        is_request: false,
        request_sender_id: null,
        last_message_preview: null,
        group_name: null,
    });

    // Club 1: messages (only when club has a social page) + received club invoice + received union invoice + hidden issued invoice
    if (!pagelessClubs.has(1)) {
        addThread({ id: threadId(1, 1), context: contextForClub(1), unread: 1, peer: 21, minuteOffset: 30, preview: 'Club 1 unread chat' });
        addThread({ id: threadId(1, 2), context: contextForClub(1), unread: 0, peer: 22, minuteOffset: 35, preview: 'Club 1 read chat' });
    }
    addThread({
        id: threadId(1, 3),
        context: contextForClub(1),
        isGroup: true,
        title: 'Club 1 Statements',
        unread: 1,
        minuteOffset: 40,
        accounting: {
            scopeId: clubId(1),
            recipientId: USER_ID,
            senderId: peerId(81),
            issuerType: 'club',
            issuerId: clubId(1),
            requiresAction: true,
            preview: 'Invoice #101',
        },
    });
    addThread({
        id: threadId(1, 4),
        context: contextForClub(1),
        isGroup: true,
        title: 'Midway Union Statements',
        unread: 1,
        minuteOffset: 45,
        accounting: {
            scopeId: clubId(1),
            recipientId: USER_ID,
            senderId: peerId(82),
            issuerType: 'union',
            issuerId: unionId(1),
            requiresAction: false,
            preview: 'Union Statement C1',
        },
    });
    addThread({
        id: threadId(1, 5),
        context: contextForClub(1),
        isGroup: true,
        title: 'Issued Unanswered Invoice',
        unread: 0,
        minuteOffset: 50,
        accounting: {
            scopeId: clubId(1),
            recipientId: peerId(83),
            senderId: USER_ID,
            issuerType: 'club',
            issuerId: clubId(1),
            lastDiscussionAt: null,
            requiresAction: false,
        },
    });

    // Club 2: ONLY regular club chats (ZERO accounting rows!)
    addThread({ id: threadId(2, 1), context: contextForClub(2), unread: 3, peer: 31, minuteOffset: 55, preview: 'Club 2 unread' });
    addThread({ id: threadId(2, 2), context: contextForClub(2), unread: 0, peer: 32, minuteOffset: 60, preview: 'Club 2 read' });

    // Club 3: messages (only when club has a social page) + union invoice (same union issuer as Club 1 -> collapses in dock/feed!) + discussed issued invoice
    if (!pagelessClubs.has(3)) {
        addThread({ id: threadId(3, 1), context: contextForClub(3), unread: 0, peer: 41, minuteOffset: 65, preview: 'Club 3 read' });
    }
    addThread({
        id: threadId(3, 2),
        context: contextForClub(3),
        isGroup: true,
        title: 'Midway Union Accounting',
        unread: 0,
        minuteOffset: 70,
        accounting: {
            scopeId: clubId(3),
            recipientId: USER_ID,
            senderId: peerId(82),
            issuerType: 'union',
            issuerId: unionId(1),
            requiresAction: true,
            preview: 'Union Statement C3',
        },
    });
    addThread({
        id: threadId(3, 3),
        context: contextForClub(3),
        isGroup: true,
        title: 'Agent Invoice Discussion',
        unread: 2,
        minuteOffset: 75,
        accounting: {
            scopeId: clubId(3),
            recipientId: peerId(84),
            senderId: USER_ID,
            issuerType: 'club',
            issuerId: clubId(3),
            lastDiscussionAt: '2026-12-01T13:00:00.000Z',
            requiresAction: false,
            preview: 'Question on rake',
        },
    });

    const staffGroupId = threadId(8, 1);
    socialConversations.push({
        id: staffGroupId,
        is_request: false,
        request_sender_id: null,
        last_message_preview: null,
        group_name: 'Club 1 Staff',
    });

    const tables = {
        club_members: clubMembers,
        clubs,
        social_pages: socialPages,
        agents: [],
        club_messenger_staff_notice_groups: [{ club_id: clubId(1), conversation_id: staffGroupId }],
        social_conversation_participants: [
            { conversation_id: staffGroupId, user_id: USER_ID, context_entity_id: null },
            { conversation_id: draftConvId, user_id: USER_ID, context_entity_id: null },
            { conversation_id: draftConvId, user_id: peerId(55), context_entity_id: null },
        ],
        messenger_conversation_state: [
            { conversation_id: draftConvId, user_id: USER_ID, draft_text: 'Hey, seat open!', updated_at: '2026-12-01T14:00:00.000Z' },
        ],
        profiles: [
            { id: peerId(55), username: 'draft_buddy', display_name: 'Draft Buddy', avatar_url: '/avatars/p55.webp' },
        ],
        accounting_conversations: accountingConversations,
        social_messages: [],
        social_conversations: socialConversations,
    };

    const stats = { tables: {}, rpcs: {}, rpcCalls: [], total: 0 };
    const db = {
        from(table) {
            let data = [...(tables[table] || [])];
            let orderCol = null;
            let ascending = true;
            let limit = Infinity;
            const q = {
                select() { return q; },
                eq(k, v) { data = data.filter((r) => r[k] === v); return q; },
                neq(k, v) { data = data.filter((r) => r[k] !== v); return q; },
                gt(k, v) { data = data.filter((r) => String(r[k]) > String(v)); return q; },
                lte(k, v) { data = data.filter((r) => String(r[k]) <= String(v)); return q; },
                not(k, op, v) {
                    if (op === 'is' && v === null) data = data.filter((r) => r[k] != null);
                    else data = data.filter((r) => r[k] !== v);
                    return q;
                },
                contains() { data = []; return q; },
                in(k, values) {
                    const wanted = new Set(values);
                    data = data.filter((r) => wanted.has(r[k]));
                    return q;
                },
                order(k, opts = {}) {
                    orderCol = k;
                    ascending = opts.ascending !== false;
                    return q;
                },
                limit(n) { limit = n; return q; },
                then(resolve, reject) {
                    stats.total++;
                    stats.tables[table] = (stats.tables[table] || 0) + 1;
                    if (orderCol) {
                        data.sort((a, b) => String(a[orderCol] ?? '').localeCompare(String(b[orderCol] ?? '')) * (ascending ? 1 : -1));
                    }
                    return Promise.resolve({
                        data: data.slice(0, Math.min(limit, POSTGREST_MAX_ROWS)),
                        error: null,
                    }).then(resolve, reject);
                },
            };
            return q;
        },
        async rpc(name, args = {}) {
            stats.total++;
            stats.rpcs[name] = (stats.rpcs[name] || 0) + 1;
            stats.rpcCalls.push({ name, args });
            if (name === 'fn_get_user_conversations') {
                const ctx = args.p_context_entity_id ?? null;
                const mine = rpcRows
                    .filter((r) => r.context === ctx)
                    .sort((a, b) => (b.unread_count > 0) - (a.unread_count > 0) || b.last_message_at.localeCompare(a.last_message_at));
                return { data: mine, error: null };
            }
            if (name === 'fn_messenger_private_accounting_threads') {
                const rows = args.p_conversation_ids
                    .filter((id) => invoiceState.has(id))
                    .map((id) => {
                        const s = invoiceState.get(id);
                        return {
                            conversation_id: id,
                            recipient_visible: s.recipient_visible,
                            last_message_preview: s.preview,
                            last_message_at: s.at,
                        };
                    });
                return { data: rows, error: null };
            }
            if (name === 'fn_messenger_private_invoice_attention') {
                const rows = args.p_conversation_ids
                    .filter((id) => invoiceState.has(id))
                    .map((id) => ({
                        conversation_id: id,
                        requires_action: invoiceState.get(id).requires_action,
                    }));
                return { data: rows, error: null };
            }
            if (name === 'fn_messenger_private_invoice_attention_ids') {
                const actionable = [...invoiceState.entries()]
                    .filter(([id, s]) => s.requires_action && accountingConversations.find((a) => a.conversation_id === id)?.recipient_id === args.p_user_id)
                    .map(([id]) => id);
                return { data: actionable, error: null };
            }
            if (name === 'fn_club_notice_unread_counts') {
                return { data: Object.fromEntries((args.p_clubs || []).map((id, idx) => [id, idx + 1])), error: null };
            }
            if (name === 'fn_messenger_club_relationships') {
                return {
                    data: (args.p_peers || []).slice(0, 1).map((peer) => ({
                        peer_user_id: peer,
                        club_id: clubId(1),
                        club_name: 'Club 1',
                        role: 'player',
                        label: 'Club 1 Member',
                        is_upline: false,
                    })),
                    error: null,
                };
            }
            return { data: [], error: null };
        },
    };

    return { db, stats, tables };
}

/**
 * Independent legacy two-pass reference assembler: queries social + each club's
 * 'messages' and 'invoices' folders separately and merges them using the exact
 * combined-inbox specification.
 */
async function computeLegacyTwoPassReference(makeFixture, mode) {
    const { db } = makeFixture();
    const social = await getMessengerWorkspace(db, USER_ID, { workspace: 'social' });
    const workspaces = [{ ...social, workspace: 'social', clubId: null, folder: 'messages' }];
    for (const club of social.clubs) {
        for (const folder of ['messages', 'invoices']) {
            const sub = await getMessengerWorkspace(
                makeFixture().db,
                USER_ID,
                { workspace: 'club', clubId: club.id, folder },
            );
            workspaces.push({ ...sub, workspace: 'club', clubId: club.id, folder });
        }
    }
    const stripTags = (c) => {
        const copy = { ...c };
        delete copy.relationshipTags;
        if (copy.isAccounting && copy.clubId) {
            const acc = makeFixture().tables.accounting_conversations.find((a) => a.conversation_id === copy.id);
            if (acc && acc.recipient_id === USER_ID && acc.issuer_id) {
                copy.accountingIssuerId = acc.issuer_id;
            }
        }
        return copy;
    };
    const combined = workspaces.flatMap((selected) =>
        selected.conversations
            .map(stripTags)
            .filter((conversation) =>
                mode === 'dock' ||
                selected.workspace === 'social' ||
                conversation.isAccounting ||
                Number(conversation.unreadCount) > 0,
            )
            .map((conversation) => ({
                ...conversation,
                dockWorkspace: { workspace: selected.workspace, clubId: selected.clubId, folder: selected.folder },
            })),
    );
    const enriched = await enrichMessengerClubRelationships(
        makeFixture().db,
        USER_ID,
        collapseIssuerThreads([...new Map(combined.map((c) => [c.id, c])).values()]),
    );
    return {
        success: true,
        clubs: social.clubs,
        workspace: mode === 'feed' ? 'social' : 'dock',
        clubId: null,
        folder: 'messages',
        unreadCounts: social.unreadCounts,
        attentionCounts: social.attentionCounts,
        ...(mode === 'feed' ? { hasOlder: false, window: 100, olderWindow: 200 } : {}),
        conversations: enriched.sort((a, b) => compareConversations(a, b)),
    };
}

test('LAW 1A: 3-club dock & feed execute club-context queries once, fn_get_user_conversations 1+3=4 times, fn_messenger_private_accounting_threads <=1 per accounting club, and match legacy two-pass byte-for-byte', async () => {
    for (const mode of ['dock', 'feed']) {
        const { db, stats } = createThreeClubFixture();
        const actual = await getMessengerWorkspace(db, USER_ID, { workspace: mode });
        const expected = await computeLegacyTwoPassReference(() => createThreeClubFixture(), mode);

        // 100% byte-for-byte output equivalence
        assert.deepEqual(actual, expected, `${mode} output must match legacy two-pass result`);
        assert.equal(JSON.stringify(actual), JSON.stringify(expected), `${mode} JSON serialization must be byte-for-byte identical`);

        // Club membership context discovery runs ONCE (was 1 + 2*3 = 7)
        assert.equal(stats.tables.club_members, 1, `${mode}: club_members must run 1 time`);
        assert.equal(stats.tables.clubs, 1, `${mode}: clubs must run 1 time`);
        assert.equal(stats.tables.social_pages, 1, `${mode}: social_pages must run 1 time`);

        // fn_get_user_conversations runs 1 (personal) + 3 (clubs) = 4 times (was 1 + 6 = 7)
        assert.equal(stats.rpcs.fn_get_user_conversations, 4, `${mode}: fn_get_user_conversations must run 4 times`);

        // Club 2 has no accounting rows -> fn_messenger_private_accounting_threads runs at most 1x for Club 1 + 1x for Club 3 = 2 times!
        assert.equal(
            stats.rpcs.fn_messenger_private_accounting_threads,
            2,
            `${mode}: fn_messenger_private_accounting_threads must run once per club with accounting threads (2, never 2xN)`,
        );
        assert.equal(
            stats.rpcs.fn_messenger_private_invoice_attention,
            2,
            `${mode}: fn_messenger_private_invoice_attention must run once per club with accounting threads`,
        );

        // Draft thread lookup runs ONCE across all contexts (not 1 + 3 = 4 times!)
        assert.equal(
            stats.tables.messenger_conversation_state,
            1,
            `${mode}: messenger_conversation_state must run 1 time`,
        );
        assert.equal(
            stats.tables.profiles,
            1,
            `${mode}: draft counterpart profiles must run 1 time`,
        );
        // social_conversation_participants: 1 (staff group) + 1 (draft participation) + 1 (draft counterparts) = 3 total (never repeated per club!)
        assert.equal(
            stats.tables.social_conversation_participants,
            3,
            `${mode}: social_conversation_participants must not fan out per club on drafts`,
        );

        // Batched prefilters on accounting_conversations:
        //   dock: 1 (draft check) + 1 (batched dockHiddenInvoiceThreadIds across all clubs) + 4 (1 per unique context in accountingMap) = <= 6
        //   feed: 1 (draft check) + 2 (batched feedInvoiceThreadIds across all clubs) + 4 (1 per unique context in accountingMap) = <= 7
        const maxAccountingTableQueries = mode === 'dock' ? 6 : 7;
        assert.ok(
            stats.tables.accounting_conversations <= maxAccountingTableQueries,
            `${mode}: accounting_conversations ran ${stats.tables.accounting_conversations} times (expected <= ${maxAccountingTableQueries})`,
        );
    }
});

test('LAW 1B: page-less Club Arena clubs reuse the null-context RPC & accounting reads in a single pass with zero duplicate fn_messenger_private_accounting_threads calls', async () => {
    const makePageless = () => createThreeClubFixture({ pagelessClubs: new Set([1, 3]) });
    for (const mode of ['dock', 'feed']) {
        const { db, stats } = makePageless();
        const actual = await getMessengerWorkspace(db, USER_ID, { workspace: mode });
        const expected = await computeLegacyTwoPassReference(makePageless, mode);

        assert.deepEqual(actual, expected, `${mode} with page-less clubs must match legacy two-pass result`);
        assert.equal(JSON.stringify(actual), JSON.stringify(expected));

        // Only 2 unique contextIds exist: `null` (shared by social + Club 1 + Club 3) and `pageId(2)` (Club 2)!
        assert.equal(
            stats.rpcs.fn_get_user_conversations,
            2,
            `${mode}: fn_get_user_conversations must execute once per unique contextId (2, not 4)`,
        );
        // Only the `null` context holds accounting threads (Club 1 & Club 3); Club 2 has 0 accounting threads -> 1 RPC call total!
        assert.equal(
            stats.rpcs.fn_messenger_private_accounting_threads,
            1,
            `${mode}: shared null-context accounting threads must be verified once (1, not 3)`,
        );
        assert.equal(
            stats.tables.club_messenger_staff_notice_groups,
            1,
            `${mode}: staff notice groups must be queried once, not repeated for page-less clubs`,
        );
    }

    // Unread summary & Mark-All-Read unread IDs also benefit from single-pass context/accounting cache
    const unreadFixture = makePageless();
    const summary = await getMessengerUnreadSummary(unreadFixture.db, USER_ID);
    assert.equal(unreadFixture.stats.rpcs.fn_get_user_conversations, 2);
    assert.equal(unreadFixture.stats.rpcs.fn_messenger_private_accounting_threads, 1);
    assert.equal(summary.social, 2);

    const markAllFixture = makePageless();
    const unreadIds = await listUnreadMessengerConversationIds(markAllFixture.db, USER_ID);
    assert.equal(markAllFixture.stats.rpcs.fn_get_user_conversations, 2);
    assert.equal(markAllFixture.stats.rpcs.fn_messenger_private_accounting_threads, 1);
    assert.ok(unreadIds.includes(threadId(0, 1)));
});

test('LAW 2: MessengerDock mount + immediate SUBSCRIBED fires 1 fetch, coalesces clean concurrent refreshes, runs 1 trailing refresh on mid-flight INSERT/UPDATE, and recovers on CHANNEL_ERROR -> SUBSCRIBED', async (t) => {
    const React = require('react');
    const renderer = require('react-test-renderer');
    const esbuild = require('esbuild');

    const bundled = esbuild.transformSync(
        readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8'),
        { loader: 'jsx', format: 'cjs' },
    ).code;

    const actorId = '00000000-0000-4000-8000-000000000099';
    const conv1 = '30000000-0000-4000-8000-000000000001';
    let msgCounter = 0;
    const nextMsgId = () => `40000000-0000-4000-8000-${String(++msgCounter).padStart(12, '0')}`;

    async function setupDock({ autoSubscribe = true } = {}) {
        const dockFetches = [];
        let holdFetch = null;
        let onRealtimeEvent = null;
        let onStatus = null;
        let nowMs = 1_700_000_000_000;
        let serverConversations = [{ id: conv1, title: 'Table Chat', unreadCount: 0, last_message_at: '2026-12-01T12:00:00.000Z', last_message_preview: 'Deal' }];

        const FakeDate = function (...args) {
            return args.length ? new Date(...args) : new Date(nowMs);
        };
        FakeDate.now = () => nowMs;
        FakeDate.parse = Date.parse;
        FakeDate.UTC = Date.UTC;

        const localMap = new Map([[`${dockStateMod.DOCK_STORAGE_PREFIX}popups:${actorId}`, 'false']]);
        const sessionMap = new Map([[`${dockStateMod.DOCK_STORAGE_PREFIX}${actorId}`, JSON.stringify([{ id: conv1, minimized: true }])]]);
        const makeStorage = (map) => ({
            getItem: (k) => (map.has(k) ? map.get(k) : null),
            setItem: (k, v) => map.set(k, String(v)),
            removeItem: (k) => map.delete(k),
        });
        const win = {
            innerHeight: 900,
            innerWidth: 1440,
            visualViewport: { height: 900, offsetTop: 0, addEventListener() {}, removeEventListener() {} },
            addEventListener(type, fn) { if (type === 'online') win._onOnline = fn; },
            removeEventListener() {},
            dispatchEvent() { return true; },
        };
        const doc = {
            visibilityState: 'visible',
            documentElement: {
                clientWidth: 1440,
                style: { getPropertyValue: () => '', setProperty() {}, removeProperty() {} },
            },
            addEventListener() {},
            removeEventListener() {},
        };
        class FakeMutationObserver { observe() {} disconnect() {} }

        const services = {
            supabase: {
                auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
                channel: () => {
                    const ch = {
                        on(_t, _f, cb) { onRealtimeEvent = cb; return ch; },
                        subscribe(cb) {
                            onStatus = cb;
                            if (autoSubscribe && cb) cb('SUBSCRIBED');
                            return ch;
                        },
                    };
                    return ch;
                },
                removeChannel() {},
            },
            getAuthUser: () => ({ id: actorId }),
            getPreferences: async () => ({ notifications: false }),
            listenBroadcast: () => () => {},
            openMessenger() {},
            request: async (_url, opts) => {
                const body = JSON.parse(opts.body);
                if (body.workspace === 'dock') {
                    dockFetches.push({ at: nowMs });
                    if (holdFetch) await holdFetch;
                    return {
                        ok: true,
                        json: async () => ({ success: true, conversations: serverConversations }),
                    };
                }
                return {
                    ok: true,
                    json: async () => ({
                        success: true,
                        conversations: serverConversations,
                        conversation: serverConversations[0],
                    }),
                };
            },
        };

        const mod = { exports: {} };
        const customRequire = (spec) => {
            if (spec === 'react') return React;
            if (spec === './DockIcons') return { MessageCircle: () => null, X: () => null, ExternalLink: () => null, Settings: () => null, Check: () => null };
            if (spec === './dockState.mjs') return dockStateMod;
            if (spec === './PokerAlias') return aliasComponents;
            if (spec === './MessengerChat') return { __esModule: true, default: () => null };
            if (spec === './dockContinuityOwner.mjs') return continuityOwnerMod;
            if (spec.endsWith('messengerPreview.mjs')) return previewMod;
            if (spec.endsWith('refreshGate.mjs')) {
                return {
                    ...refreshGateMod,
                    documentIsHidden: () => doc.visibilityState === 'hidden',
                    announceMessengerActivity: () => {},
                };
            }
            return require(spec);
        };
        const timers = [];
        const fakeSetTimeout = (fn, ms) => {
            const entry = { fn, ms, cleared: false };
            timers.push(entry);
            return entry;
        };
        const fakeClearTimeout = (entry) => { if (entry) entry.cleared = true; };

        vm.runInNewContext(bundled, {
            React,
            require: customRequire,
            module: mod,
            exports: mod.exports,
            window: win,
            document: doc,
            localStorage: makeStorage(localMap),
            sessionStorage: makeStorage(sessionMap),
            MutationObserver: FakeMutationObserver,
            CustomEvent: class { constructor(type) { this.type = type; } },
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimeout,
            Date: FakeDate,
            Math, Promise, Map, Set, Number, String, JSON, Array, Object, Error, TypeError,
        });

        let tree;
        await renderer.act(async () => {
            tree = renderer.create(React.createElement(mod.exports.default, { services }));
            await new Promise((r) => setImmediate(r));
        });
        t.after(() => renderer.act(() => tree.unmount()));

        return {
            tree,
            dockFetches,
            timers,
            win,
            advanceMs(ms) { nowMs += ms; },
            setHold(promise) { holdFetch = promise; },
            setServerConversations(next) { serverConversations = next; },
            emitStatus(status) { onStatus?.(status); },
            emitRealtime(eventType, convId = conv1) {
                onRealtimeEvent?.({
                    eventType,
                    new: {
                        id: nextMsgId(),
                        conversation_id: convId,
                        sender_id: '00000000-0000-4000-8000-000000000077',
                    },
                });
            },
        };
    }

    // 1. Mount + immediate SUBSCRIBED + duplicate SUBSCRIBED 180ms later (e.g. realtime.setAuth) -> 1 fetch!
    const dock = await setupDock({ autoSubscribe: true });
    assert.equal(dock.dockFetches.length, 1, 'initial mount + SUBSCRIBED must trigger exactly 1 dock fetch');
    dock.advanceMs(180);
    await renderer.act(async () => {
        dock.emitStatus('SUBSCRIBED');
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(dock.dockFetches.length, 1, 'duplicate SUBSCRIBED within <2500ms without disconnect must not trigger a 2nd fetch');

    // Also verify fallback-started mount read followed 150ms later by initial SUBSCRIBED fires 1 fetch, not 2
    const delayed = await setupDock({ autoSubscribe: false });
    assert.equal(delayed.dockFetches.length, 0);
    let releaseInitial;
    delayed.setHold(new Promise((r) => { releaseInitial = r; }));
    await renderer.act(async () => {
        // Trigger clean refresh right before SUBSCRIBED (e.g. launcher click or early read)
        delayed.win._onOnline?.();
        delayed.advanceMs(150);
        delayed.emitStatus('SUBSCRIBED');
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(delayed.dockFetches.length, 1, 'initial SUBSCRIBED arriving 150ms after mount read starts must coalesce into 1 fetch');
    delayed.setHold(null);
    await renderer.act(async () => {
        releaseInitial();
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(delayed.dockFetches.length, 1, 'clean in-flight refresh with no Realtime mutation must NOT fire a 2nd trailing fetch');

    // 2. Clean concurrent refresh while in-flight -> 0 trailing fetches;
    //    Realtime INSERT/UPDATE arriving mid-fetch -> marks dirty & fires EXACTLY 1 trailing fetch!
    let releaseInFlight;
    dock.setHold(new Promise((r) => { releaseInFlight = r; }));
    dock.advanceMs(5_000);
    await renderer.act(async () => {
        dock.win._onOnline?.(); // starts fetch #2
        await new Promise((r) => setImmediate(r));
        // Clean concurrent request while fetch #2 is in-flight (launcher open / online echo)
        const launcher = dock.tree.root.findAllByType('button').find((b) => String(b.props.className || '').includes('dock-launcher'));
        launcher.props.onClick();
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(dock.dockFetches.length, 2, 'only 1 new fetch in-flight');

    // Now emit a Realtime INSERT and UPDATE mid-fetch -> must mark dirty and run exactly 1 trailing fetch!
    dock.setServerConversations([
        { id: conv1, title: 'Table Chat', unreadCount: 2, last_message_at: '2026-12-01T12:05:00.000Z', last_message_preview: 'New hand!' },
    ]);
    await renderer.act(async () => {
        dock.emitRealtime('INSERT', conv1);
        dock.emitRealtime('UPDATE', conv1);
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(dock.dockFetches.length, 2, 'still 1 in-flight fetch until it settles');

    dock.setHold(null);
    await renderer.act(async () => {
        releaseInFlight();
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(dock.dockFetches.length, 3, 'mid-flight Realtime INSERT/UPDATE triggers exactly 1 trailing refresh');
    const launcherAfter = dock.tree.root.findAllByType('button').find((b) => String(b.props.className || '').includes('dock-launcher'));
    assert.match(launcherAfter.props['aria-label'], /2 Unread/, 'trailing refresh delivers updated unread count');

    // 3. CHANNEL_ERROR -> SUBSCRIBED reconnect MUST trigger a fresh recovery fetch (even within <2500ms!)
    dock.advanceMs(200);
    await renderer.act(async () => {
        dock.emitStatus('CHANNEL_ERROR');
        dock.emitStatus('SUBSCRIBED');
        await new Promise((r) => setImmediate(r));
    });
    assert.equal(dock.dockFetches.length, 4, 'CHANNEL_ERROR -> SUBSCRIBED reconnect must trigger a recovery fetch');
});

test('LAW 3: Static/AST guards pin single-pass messengerWorkspace loader and reconnect-only SUBSCRIBED + dirty in-flight coalescing across MessengerDock and siblings', () => {
    const wsSource = readFileSync(new URL('../src/lib/messengerWorkspace.mjs', import.meta.url), 'utf8');
    const wsAst = ts.createSourceFile('messengerWorkspace.mjs', wsSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

    // AST walk: forbid any ['messages', 'invoices'].map(...) calling getMessengerWorkspace
    let forbiddenTwoPassLoop = false;
    function visit(node) {
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            ['map', 'flatMap', 'forEach'].includes(node.expression.name.text) &&
            ts.isArrayLiteralExpression(node.expression.expression)
        ) {
            const elems = node.expression.expression.elements.map((e) => (ts.isStringLiteral(e) ? e.text : '')).sort().join(',');
            if (elems === 'invoices,messages' && node.getText(wsAst).includes('getMessengerWorkspace')) {
                forbiddenTwoPassLoop = true;
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(wsAst);
    assert.equal(forbiddenTwoPassLoop, false, 'messengerWorkspace.mjs must never call getMessengerWorkspace inside a [messages, invoices] map loop');
    assert.match(wsSource, /createWorkspaceReadCache\(/, 'messengerWorkspace.mjs must deduplicate per-context and accounting reads through createWorkspaceReadCache');

    // MessengerDock.jsx must retain reconnect-only SUBSCRIBED gating + in-flight dirty coalescing
    const dockSource = readFileSync(new URL('../src/components/messenger/dock/MessengerDock.jsx', import.meta.url), 'utf8');
    assert.match(dockSource, /DOCK_INITIAL_SUBSCRIBED_COALESCE_MS\s*=\s*2500/);
    assert.match(dockSource, /sawDisconnect/);
    assert.match(dockSource, /inFlightRefresh/);
    assert.match(dockSource, /mutationSeq/);

    // Sibling MessengerChat.jsx must gate initial SUBSCRIBED load behind reconnect/disconnect tracking
    const chatSource = readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    assert.doesNotMatch(
        chatSource,
        /\.subscribe\(status\s*=>\s*\{\s*if\s*\(status\s*===\s*'SUBSCRIBED'\s*&&\s*current\(\)\)\s*void\s+load\(\);\s*\}\)/,
        'MessengerChat.jsx must not unconditionally fire a duplicate load() on initial SUBSCRIBED',
    );
    assert.match(chatSource, /sawDisconnect/, 'MessengerChat.jsx must refresh on SUBSCRIBED after disconnect/reconnect');

    // Sibling useUnreadCount.jsx must gate initial SUBSCRIBED notification refresh behind reconnect/disconnect tracking
    const unreadSource = readFileSync(new URL('../src/hooks/useUnreadCount.jsx', import.meta.url), 'utf8');
    assert.match(unreadSource, /sawDisconnect/, 'useUnreadCount.jsx must gate SUBSCRIBED refresh behind reconnect detection');
});
