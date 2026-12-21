/**
 * PERMANENT LAW: Messenger Club & Social Page Metadata Single-Flight Coalescer & Bounded L1 Cache
 *
 * Root cause prevented:
 *   `PokerIQ-Production` `pg_stat_statements` recorded 593,001 PostgREST calls to
 *   `SELECT id, name, avatar_url ... FROM public.clubs WHERE id = ANY($1)` and
 *   593,001 PostgREST calls to
 *   `SELECT id, name, avatar_url, linked_entity_id, linked_entity_type FROM public.social_pages WHERE linked_entity_id = ANY($1)`,
 *   driven by `getMessengerClubs(db, userId)` in `src/lib/messengerWorkspace.mjs`
 *   (introduced in d3c98e05b16d / PR #1786) re-fetching static club and social_pages
 *   metadata on every `/api/messenger/get-conversations`, `/api/user/get-header-stats`,
 *   `authorizeMessengerConversation`, and `continuity` request.
 *
 * Invariants enforced:
 *   1. `club_members` (and `agents`) authorization stays 100% live and uncached on every call.
 *   2. Concurrent `getMessengerClubs` calls across users in overlapping clubs coalesce
 *      `clubs` and `social_pages` PostgREST reads via single-flight in-flight promises.
 *   3. Subsequent calls within `TTL = 30_000 ms` serve `clubs` and `social_pages` (including
 *      negative/empty results for page-less clubs) from the bounded L1 cache (`0` DB queries).
 *   4. Partial cache hits query PostgREST ONLY for uncached/expired `missingIds` and preserve
 *      deterministic club ordering.
 *   5. `invalidateMessengerClubMetadataCache(clubOrPageIds)` immediately evicts matching
 *      club and club-linked social_pages entries (by club ID or social_pages ID) and is wired
 *      into club and social_pages mutation routes.
 *   6. `MAX_ENTRIES = 2048` oldest-first eviction bounds memory, defensive shallow cloning
 *      prevents caller mutation from corrupting cache entries, and DB errors are never cached.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as workspaceMod from '../src/lib/messengerWorkspace.mjs';

const uuid = (prefix, n) => `${prefix}${String(n).padStart(12, '0')}`;
const userId = (n) => uuid('00000000-0000-4000-8000-', n);
const clubId = (n) => uuid('10000000-0000-4000-8000-', n);
const pageId = (n) => uuid('20000000-0000-4000-8000-', n);

function createMetadataTestRig({
    clubs = [],
    clubMembers = [],
    socialPages = [],
    agents = [],
    supabaseUrl = undefined,
} = {}) {
    const tables = {
        clubs: clubs.map((c) => ({ ...c })),
        club_members: clubMembers.map((m) => ({ ...m })),
        social_pages: socialPages.map((p) => ({ ...p })),
        agents: agents.map((a) => ({ ...a })),
    };
    const stats = {
        tables: {},
        inBatches: { clubs: [], social_pages: [] },
    };
    const gates = { clubs: null, social_pages: null };
    const faults = { clubs: null, social_pages: null };

    function makeClient(urlOverride = supabaseUrl) {
        const client = {
            ...(urlOverride ? { supabaseUrl: urlOverride } : {}),
            from(table) {
                let rows = [...(tables[table] || [])];
                let orderCol = null;
                let ascending = true;
                let limitN = Infinity;
                let lastInValues = null;
                const q = {
                    select() { return q; },
                    eq(k, v) { rows = rows.filter((r) => r[k] === v); return q; },
                    in(k, values) {
                        lastInValues = [...values];
                        const wanted = new Set(values);
                        rows = rows.filter((r) => wanted.has(r[k]));
                        return q;
                    },
                    gt(k, v) { rows = rows.filter((r) => String(r[k]) > String(v)); return q; },
                    order(k, opts = {}) {
                        orderCol = k;
                        ascending = opts.ascending !== false;
                        return q;
                    },
                    limit(n) { limitN = n; return q; },
                    then(resolve, reject) {
                        stats.tables[table] = (stats.tables[table] || 0) + 1;
                        if (lastInValues && (table === 'clubs' || table === 'social_pages')) {
                            stats.inBatches[table].push(lastInValues);
                        }
                        const run = async () => {
                            if (gates[table]) await gates[table];
                            const fault = faults[table];
                            if (fault instanceof Error) throw fault;
                            if (fault) return { data: null, error: fault };
                            const current = [...rows];
                            if (orderCol) {
                                current.sort((a, b) =>
                                    String(a[orderCol] ?? '').localeCompare(String(b[orderCol] ?? '')) * (ascending ? 1 : -1),
                                );
                            }
                            return {
                                data: current.slice(0, Math.min(limitN, workspaceMod.POSTGREST_MAX_ROWS || 1000)).map((r) => ({ ...r })),
                                error: null,
                            };
                        };
                        return run().then(resolve, reject);
                    },
                };
                return q;
            },
        };
        return client;
    }

    return {
        db: makeClient(),
        makeClient,
        tables,
        stats,
        gates,
        faults,
    };
}

test('LAW 1: Exports & constants contract on messengerWorkspace.mjs', () => {
    assert.equal(typeof workspaceMod.getMessengerClubs, 'function');
    assert.equal(
        typeof workspaceMod.invalidateMessengerClubMetadataCache,
        'function',
        'messengerWorkspace.mjs must export invalidateMessengerClubMetadataCache',
    );
    assert.equal(
        typeof workspaceMod.clearMessengerClubMetadataCacheForTests,
        'function',
        'messengerWorkspace.mjs must export clearMessengerClubMetadataCacheForTests',
    );
    assert.equal(workspaceMod.MESSENGER_CLUB_METADATA_TTL_MS, 30_000);
    assert.equal(workspaceMod.MESSENGER_CLUB_METADATA_MAX_ENTRIES, 2048);
});

test('LAW 2: Concurrent getMessengerClubs calls across multiple users coalesce clubs & social_pages to 1 DB fetch (including partial in-flight overlap) while keeping club_members 100% live per user', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    // 3 clubs: Club 1 & Club 2 have social_pages; Club 3 is page-less (negative social_pages case);
    // Social page 99 is linked_entity_type='venue' with Club 3's ID to prove non-club pages are excluded.
    const clubs = [
        { id: clubId(1), name: 'Alpha Club', avatar_url: 'https://cdn.smarter.poker/c1.webp', owner_id: userId(1) },
        { id: clubId(2), name: 'Beta Club', avatar_url: 'https://cdn.smarter.poker/c2.webp', owner_id: userId(99) },
        { id: clubId(3), name: 'Pageless Club', avatar_url: null, owner_id: userId(2) },
    ];
    const socialPages = [
        { id: pageId(1), name: 'Alpha Page', avatar_url: 'https://cdn.smarter.poker/p1.webp', linked_entity_id: clubId(1), linked_entity_type: 'club' },
        { id: pageId(2), name: 'Beta Page', avatar_url: 'https://cdn.smarter.poker/p2.webp', linked_entity_id: clubId(2), linked_entity_type: 'club' },
        { id: pageId(99), name: 'Unrelated Venue', avatar_url: null, linked_entity_id: clubId(3), linked_entity_type: 'venue' },
    ];
    const clubMembers = [
        // User 1: owner of C1, admin of C2, player in C3
        { user_id: userId(1), club_id: clubId(1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: userId(1), club_id: clubId(2), role: 'admin', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: userId(1), club_id: clubId(3), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        // User 2: player in C1, active agent in C2, owner of C3 (via club.owner_id even though rawRole='admin')
        { user_id: userId(2), club_id: clubId(1), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: userId(2), club_id: clubId(2), role: 'agent', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        { user_id: userId(2), club_id: clubId(3), role: 'admin', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        // User 3..6: concurrent players in C1, C2, C3
        ...[3, 4, 5, 6].flatMap((u) => [1, 2, 3].map((c) => ({
            user_id: userId(u),
            club_id: clubId(c),
            role: 'player',
            status: 'active',
            membership_lifecycle_status: 'active',
            is_active: true,
        }))),
    ];
    const agents = [
        { user_id: userId(2), club_id: clubId(2), status: 'suspended' },
    ];

    const rig = createMetadataTestRig({ clubs, socialPages, clubMembers, agents });
    let releaseClubs;
    let releasePages;
    rig.gates.clubs = new Promise((r) => { releaseClubs = r; });
    rig.gates.social_pages = new Promise((r) => { releasePages = r; });

    const pending = [1, 2, 3, 4, 5, 6].map((u) => workspaceMod.getMessengerClubs(rig.db, userId(u)));
    await new Promise((r) => setImmediate(r));
    releaseClubs();
    await new Promise((r) => setImmediate(r));
    releasePages();
    const results = await Promise.all(pending);

    assert.equal(rig.stats.tables.club_members, 6, 'club_members must execute live per user (6 calls)');
    assert.equal(rig.stats.tables.clubs, 1, 'concurrent callers in the same clubs must coalesce to 1 clubs query');
    assert.equal(rig.stats.tables.social_pages, 1, 'concurrent callers in the same clubs must coalesce to 1 social_pages query');

    // Verify User 1 & User 2 role/owner/pageId projections remain 100% intact
    const [u1, u2] = results;
    assert.deepEqual(u1, [
        { id: clubId(1), name: 'Alpha Club', avatar_url: 'https://cdn.smarter.poker/c1.webp', pageId: pageId(1), canManage: true, canAccessNoticeBoard: true, role: 'owner' },
        { id: clubId(2), name: 'Beta Club', avatar_url: 'https://cdn.smarter.poker/c2.webp', pageId: pageId(2), canManage: true, canAccessNoticeBoard: true, role: 'admin' },
        { id: clubId(3), name: 'Pageless Club', avatar_url: null, pageId: null, canManage: false, canAccessNoticeBoard: false, role: 'player' },
    ]);
    assert.deepEqual(u2, [
        { id: clubId(1), name: 'Alpha Club', avatar_url: 'https://cdn.smarter.poker/c1.webp', pageId: pageId(1), canManage: false, canAccessNoticeBoard: false, role: 'player' },
        // Suspended agent in C2 -> canAccessNoticeBoard is false!
        { id: clubId(2), name: 'Beta Club', avatar_url: 'https://cdn.smarter.poker/c2.webp', pageId: pageId(2), canManage: false, canAccessNoticeBoard: false, role: 'agent' },
        // club.owner_id === userId(2) upgrades role to 'owner' -> proves owner_id is preserved in cached club metadata!
        { id: clubId(3), name: 'Pageless Club', avatar_url: null, pageId: null, canManage: true, canAccessNoticeBoard: true, role: 'owner' },
    ]);

    // Overlapping partial in-flight batch: Caller A fetches [C10, C11] while Caller B requests [C11, C12]
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();
    const overlapRig = createMetadataTestRig({
        clubs: [10, 11, 12].map((i) => ({ id: clubId(i), name: `Club ${i}`, avatar_url: null, owner_id: userId(90) })),
        socialPages: [10, 11, 12].map((i) => ({ id: pageId(i), name: `Page ${i}`, avatar_url: null, linked_entity_id: clubId(i), linked_entity_type: 'club' })),
        clubMembers: [
            { user_id: userId(10), club_id: clubId(10), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(10), club_id: clubId(11), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(11), club_id: clubId(11), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(11), club_id: clubId(12), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        ],
    });
    let releaseOverlap;
    overlapRig.gates.clubs = new Promise((r) => { releaseOverlap = r; });
    const callA = workspaceMod.getMessengerClubs(overlapRig.db, userId(10));
    await new Promise((r) => setImmediate(r));
    const callB = workspaceMod.getMessengerClubs(overlapRig.db, userId(11));
    await new Promise((r) => setImmediate(r));
    releaseOverlap();
    const [resA, resB] = await Promise.all([callA, callB]);
    assert.deepEqual(resA.map((c) => c.id), [clubId(10), clubId(11)]);
    assert.deepEqual(resB.map((c) => c.id), [clubId(11), clubId(12)]);
    assert.deepEqual(overlapRig.stats.inBatches.clubs, [
        [clubId(10), clubId(11)],
        [clubId(12)],
    ], 'overlapping in-flight caller must only fetch unrequested clubId(12)');
});

test('LAW 3: Subsequent calls within 30s hit L1 cache (0 clubs/social_pages DB queries, including negative page-less entries & cross-route clients sharing supabaseUrl), while revoked/added memberships apply instantaneously and TTL expires after 30s', async (t) => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    let nowMs = 1_750_000_000_000;
    const realDateNow = Date.now;
    Date.now = () => nowMs;
    t.after(() => {
        Date.now = realDateNow;
        workspaceMod.clearMessengerClubMetadataCacheForTests?.();
    });

    const rig = createMetadataTestRig({
        supabaseUrl: 'https://pokeriq-unit-test.supabase.co',
        clubs: [
            { id: clubId(1), name: 'Club One', avatar_url: '/c1.png', owner_id: userId(99) },
            { id: clubId(2), name: 'Pageless Two', avatar_url: '/c2.png', owner_id: userId(99) },
        ],
        socialPages: [
            { id: pageId(1), name: 'Club One Page', avatar_url: '/p1.png', linked_entity_id: clubId(1), linked_entity_type: 'club' },
        ],
        clubMembers: [
            { user_id: userId(1), club_id: clubId(1), role: 'admin', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(1), club_id: clubId(2), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        ],
    });
    const secondRouteClient = rig.makeClient('https://pokeriq-unit-test.supabase.co');

    // Initial load populates L1 cache (including negative entry for page-less clubId(2))
    const first = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(first.length, 2);
    assert.equal(first[1].pageId, null);
    assert.equal(rig.stats.tables.club_members, 1);
    assert.equal(rig.stats.tables.clubs, 1);
    assert.equal(rig.stats.tables.social_pages, 1);

    // Within 30s (e.g. +15s and +29.999s), across BOTH the same client and a sibling route's Supabase client:
    nowMs += 15_000;
    const second = await workspaceMod.getMessengerClubs(secondRouteClient, userId(1));
    assert.deepEqual(second, first);
    assert.equal(rig.stats.tables.club_members, 2, 'club_members runs live on every call');
    assert.equal(rig.stats.tables.clubs, 1, 'clubs must stay at 1 (0 new DB queries within 30s)');
    assert.equal(rig.stats.tables.social_pages, 1, 'social_pages must stay at 1 (negative page-less club cached too)');

    // Revoke membership in Club 1 mid-TTL -> MUST take effect immediately!
    nowMs += 14_999; // t + 29,999 ms (still inside 30s TTL)
    rig.tables.club_members = rig.tables.club_members.filter((m) => m.club_id !== clubId(1));
    const afterRevoke = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.deepEqual(afterRevoke.map((c) => c.id), [clubId(2)], 'revoked club membership must disappear immediately');
    assert.equal(rig.stats.tables.club_members, 3);
    assert.equal(rig.stats.tables.clubs, 1);
    assert.equal(rig.stats.tables.social_pages, 1);

    // Advance past 30_000 ms TTL -> cache expires and fetches updated club metadata from DB
    rig.tables.clubs[1].name = 'Pageless Two Renamed After TTL';
    nowMs += 2; // t + 30,001 ms
    const afterExpiry = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(afterExpiry[0].name, 'Pageless Two Renamed After TTL');
    assert.equal(rig.stats.tables.clubs, 2, 'expired TTL triggers fresh clubs read');
    assert.equal(rig.stats.tables.social_pages, 2, 'expired TTL triggers fresh social_pages read');
});

test('LAW 4: Partial cache hit queries ONLY missing club IDs and preserves exact deterministic club ordering', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    const rig = createMetadataTestRig({
        clubs: [1, 2, 3].map((i) => ({ id: clubId(i), name: `Club ${i}`, avatar_url: `/c${i}.png`, owner_id: userId(99) })),
        socialPages: [1, 2, 3].map((i) => ({ id: pageId(i), name: `Page ${i}`, avatar_url: `/p${i}.png`, linked_entity_id: clubId(i), linked_entity_type: 'club' })),
        clubMembers: [
            // User 1 is in Club 1 and Club 3 (warms 1 & 3)
            { user_id: userId(1), club_id: clubId(1), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(1), club_id: clubId(3), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            // User 2 is in Club 1, Club 2, and Club 3 (only Club 2 is missing!)
            { user_id: userId(2), club_id: clubId(1), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(2), club_id: clubId(2), role: 'admin', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(2), club_id: clubId(3), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        ],
    });

    await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.deepEqual(rig.stats.inBatches.clubs, [[clubId(1), clubId(3)]]);
    assert.deepEqual(rig.stats.inBatches.social_pages, [[clubId(1), clubId(3)]]);

    const u2Clubs = await workspaceMod.getMessengerClubs(rig.db, userId(2));
    assert.deepEqual(
        rig.stats.inBatches.clubs[1],
        [clubId(2)],
        'partial cache hit must query clubs ONLY for missing clubId(2)',
    );
    assert.deepEqual(
        rig.stats.inBatches.social_pages[1],
        [clubId(2)],
        'partial cache hit must query social_pages ONLY for missing clubId(2)',
    );
    assert.deepEqual(
        u2Clubs.map((c) => c.id),
        [clubId(1), clubId(2), clubId(3)],
        'returned clubs must preserve deterministic ascending club_id order, not cached-then-fetched order',
    );
});

test('LAW 5: invalidateMessengerClubMetadataCache immediately invalidates targeted club or social_pages ID without evicting sibling clubs', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    const rig = createMetadataTestRig({
        clubs: [
            { id: clubId(1), name: 'Original Club 1', avatar_url: '/old1.png', owner_id: userId(99) },
            { id: clubId(2), name: 'Original Club 2', avatar_url: '/old2.png', owner_id: userId(99) },
        ],
        socialPages: [
            { id: pageId(1), name: 'Original Page 1', avatar_url: '/oldp1.png', linked_entity_id: clubId(1), linked_entity_type: 'club' },
            { id: pageId(2), name: 'Original Page 2', avatar_url: '/oldp2.png', linked_entity_id: clubId(2), linked_entity_type: 'club' },
        ],
        clubMembers: [
            { user_id: userId(1), club_id: clubId(1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(1), club_id: clubId(2), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        ],
    });

    await workspaceMod.getMessengerClubs(rig.db, userId(1));

    // 1. Mutate Club 1 in DB and invalidate by clubId(1)
    rig.tables.clubs[0].name = 'Updated Club 1';
    rig.tables.clubs[0].avatar_url = '/new1.png';
    workspaceMod.invalidateMessengerClubMetadataCache(clubId(1));

    const afterClubEdit = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(afterClubEdit[0].name, 'Updated Club 1');
    assert.equal(afterClubEdit[0].avatar_url, '/new1.png');
    assert.deepEqual(rig.stats.inBatches.clubs.at(-1), [clubId(1)], 'only invalidated clubId(1) is refetched');
    assert.deepEqual(rig.stats.inBatches.social_pages.at(-1), [clubId(1)], 'only invalidated clubId(1) social_pages is refetched');

    // 2. Delete social page 2 in DB and invalidate by social_pages.id (pageId(2))!
    rig.tables.social_pages = rig.tables.social_pages.filter((p) => p.id !== pageId(2));
    workspaceMod.invalidateMessengerClubMetadataCache(pageId(2));

    const afterPageDelete = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(afterPageDelete[1].pageId, null, 'invalidating by social_pages.id must immediately evict linked club page metadata');
    assert.deepEqual(rig.stats.inBatches.social_pages.at(-1), [clubId(2)]);
});

test('LAW 6: MAX_ENTRIES=2048 oldest-first eviction bound & defensive shallow cloning against caller mutation', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    const max = workspaceMod.MESSENGER_CLUB_METADATA_MAX_ENTRIES || 2048;
    const total = max + 3; // 2051 clubs
    const allClubs = Array.from({ length: total }, (_, idx) => ({
        id: clubId(idx + 1),
        name: `Club #${idx + 1}`,
        avatar_url: `/c-${idx + 1}.png`,
        owner_id: userId(99),
    }));
    const allPages = Array.from({ length: total }, (_, idx) => ({
        id: pageId(idx + 1),
        name: `Page #${idx + 1}`,
        avatar_url: `/p-${idx + 1}.png`,
        linked_entity_id: clubId(idx + 1),
        linked_entity_type: 'club',
    }));

    const rig = createMetadataTestRig({
        clubs: allClubs,
        socialPages: allPages,
        clubMembers: [
            // User 1 holds clubs 1..2048 (fills cache to exact capacity)
            ...Array.from({ length: max }, (_, idx) => ({
                user_id: userId(1),
                club_id: clubId(idx + 1),
                role: 'player',
                status: 'active',
                membership_lifecycle_status: 'active',
                is_active: true,
            })),
            // User 2 holds clubs 2049..2051 (pushes oldest clubs 1, 2, 3 out of cache!)
            ...[max + 1, max + 2, max + 3].map((n) => ({
                user_id: userId(2),
                club_id: clubId(n),
                role: 'player',
                status: 'active',
                membership_lifecycle_status: 'active',
                is_active: true,
            })),
            // User 3 holds club 4 (still cached!) and club 1 (evicted!)
            { user_id: userId(3), club_id: clubId(1), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
            { user_id: userId(3), club_id: clubId(4), role: 'player', status: 'active', membership_lifecycle_status: 'active', is_active: true },
        ],
    });

    const u1 = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(u1.length, max);

    // Defensive clone test: mutate returned objects and raw metadata if accessible
    u1[3].name = 'MUTATED_BY_CALLER';
    u1[3].avatar_url = 'MUTATED_AVATAR';
    u1[3].pageId = 'MUTATED_PAGE';
    if (typeof workspaceMod.getCachedMessengerClubMetadata === 'function') {
        const snap = await workspaceMod.getCachedMessengerClubMetadata(rig.db, [clubId(4)]);
        const rawClub = snap.clubsById.get(clubId(4));
        const rawPage = snap.socialPagesByClubId.get(clubId(4));
        if (rawClub) rawClub.name = 'CORRUPTED_RAW_CLUB';
        if (rawPage) rawPage.id = 'CORRUPTED_RAW_PAGE';
    }

    // Insert 3 new entries -> evicts clubs 1, 2, 3 (oldest-first)
    await workspaceMod.getMessengerClubs(rig.db, userId(2));
    const batchesBeforeU3 = rig.stats.inBatches.clubs.length;

    const u3 = await workspaceMod.getMessengerClubs(rig.db, userId(3));
    assert.equal(rig.stats.inBatches.clubs.length, batchesBeforeU3 + 1, 'evicted clubId(1) triggers 1 fetch');
    assert.deepEqual(
        rig.stats.inBatches.clubs.at(-1),
        [clubId(1)],
        'clubId(1) was evicted oldest-first while clubId(4) stayed cached',
    );
    assert.equal(u3[1].id, clubId(4));
    assert.equal(u3[1].name, 'Club #4', 'caller mutation must never corrupt cached club name');
    assert.equal(u3[1].avatar_url, '/c-4.png', 'caller mutation must never corrupt cached avatar_url');
    assert.equal(u3[1].pageId, pageId(4), 'caller mutation must never corrupt cached social_pages id');
});

test('LAW 7: PostgREST errors and thrown rejections are NEVER cached and evict in-flight state for immediate retry', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests?.();

    const rig = createMetadataTestRig({
        clubs: [{ id: clubId(1), name: 'Resilient Club', avatar_url: null, owner_id: userId(1) }],
        socialPages: [{ id: pageId(1), name: 'Resilient Page', avatar_url: null, linked_entity_id: clubId(1), linked_entity_type: 'club' }],
        clubMembers: [{ user_id: userId(1), club_id: clubId(1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true }],
    });

    // 1. clubs returns PostgREST error -> rejects 503, clubs is NOT cached
    rig.faults.clubs = { code: '57014', message: 'statement timeout' };
    await assert.rejects(
        () => workspaceMod.getMessengerClubs(rig.db, userId(1)),
        (err) => err.status === 503,
    );
    rig.faults.clubs = null;
    const clubsQueriesAfterFault1 = rig.stats.tables.clubs;
    const recoveredAfterClubsError = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(rig.stats.tables.clubs, clubsQueriesAfterFault1 + 1, 'failed clubs read must not be cached');
    assert.equal(recoveredAfterClubsError[0].name, 'Resilient Club');

    // 2. social_pages returns PostgREST error AND thrown transport exception on uncached entry -> neither is cached
    workspaceMod.clearMessengerClubMetadataCacheForTests();
    rig.faults.social_pages = { code: '57014', message: 'statement timeout' };
    await assert.rejects(
        () => workspaceMod.getMessengerClubs(rig.db, userId(1)),
        (err) => err.status === 503,
    );
    rig.faults.social_pages = new Error('socket hang up');
    await assert.rejects(
        () => workspaceMod.getMessengerClubs(rig.db, userId(1)),
        /socket hang up/,
    );
    rig.faults.social_pages = null;

    // 3. Immediate retry (0 ms elapsed) queries social_pages and succeeds cleanly
    const pagesQueriesBeforeRecovery = rig.stats.tables.social_pages;
    const recovered = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(rig.stats.tables.social_pages, pagesQueriesBeforeRecovery + 1, 'failed social_pages reads must not be cached');
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].name, 'Resilient Club');
    assert.equal(recovered[0].pageId, pageId(1));
});

test('LAW 8: Source-contract guard ensures club & social_pages mutation routes wire invalidateMessengerClubMetadataCache', () => {
    const mutationRoutes = [
        'pages/api/club-arena/save-settings.js',
        'pages/api/club-arena/delete-club.js',
        'pages/api/club-arena/create-club.js',
        'pages/api/club-arena/club-branding.js',
        'pages/api/social/pages/index.js',
    ];
    for (const rel of mutationRoutes) {
        const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
        assert.match(
            src,
            /invalidateMessengerClubMetadataCache\s*\(/,
            `${rel} must call invalidateMessengerClubMetadataCache(...) on mutation`,
        );
    }
});

test('LAW 9: Mid-flight invalidation prevents stale pre-mutation reads from populating L1 cache', async () => {
    workspaceMod.clearMessengerClubMetadataCacheForTests();

    const rig = createMetadataTestRig({
        clubs: [{ id: clubId(1), name: 'Stale Name Before Mutation', avatar_url: '/v1.png', owner_id: userId(1) }],
        socialPages: [{ id: pageId(1), name: 'Stale Page', avatar_url: '/p1.png', linked_entity_id: clubId(1), linked_entity_type: 'club' }],
        clubMembers: [{ user_id: userId(1), club_id: clubId(1), role: 'owner', status: 'active', membership_lifecycle_status: 'active', is_active: true }],
    });

    let releaseStaleRead;
    rig.gates.clubs = new Promise((r) => { releaseStaleRead = r; });

    // Start a read that captures 'Stale Name Before Mutation' before pausing at gate
    const inflightRead = workspaceMod.getMessengerClubs(rig.db, userId(1));
    await new Promise((r) => setImmediate(r));

    // Concurrent mutation updates DB and calls invalidateMessengerClubMetadataCache while read is still in-flight!
    rig.tables.clubs[0].name = 'Fresh Name After Mutation';
    workspaceMod.invalidateMessengerClubMetadataCache(clubId(1));

    // Release the old read -> it resolves for its own caller, but MUST NOT poison L1 cache with stale data!
    rig.gates.clubs = null;
    releaseStaleRead();
    await inflightRead;

    const nextRead = await workspaceMod.getMessengerClubs(rig.db, userId(1));
    assert.equal(
        nextRead[0].name,
        'Fresh Name After Mutation',
        'mid-flight invalidation must prevent stale pre-mutation read from poisoning L1 cache',
    );
});

