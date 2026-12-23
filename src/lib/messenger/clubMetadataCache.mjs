/**
 * Bounded L1 TTL Cache + Single-Flight In-Flight Coalescer for Messenger Club
 * and Club-Linked Social Page Metadata (`clubs` + `social_pages`).
 *
 * Security boundary:
 *   This module caches ONLY shared entity metadata (`clubs`: id, name,
 *   avatar_url, owner_id; `social_pages`: id, name, avatar_url,
 *   linked_entity_id, linked_entity_type). Per-user `club_members` and `agents`
 *   authorization queries NEVER pass through this cache and remain 100% live on
 *   every request.
 *
 * Memory & consistency guarantees:
 *   - TTL = 30,000 ms
 *   - MAX_ENTRIES = 2048 per entity bucket with oldest-first FIFO eviction
 *   - Negative/empty `social_pages` results for page-less clubs are cached as
 *     `null` for the TTL window so page-less clubs do not re-hit PostgREST on
 *     every poll
 *   - Overlapping concurrent misses coalesce per ID so duplicate PostgREST
 *     queries are never fired simultaneously
 *   - Errors and rejections are never cached and clean up in-flight slots
 *     immediately
 *   - Every stored and returned row is shallow-cloned so caller mutation cannot
 *     corrupt cached state
 *   - Explicit invalidation (`invalidateMessengerClubMetadataCache`) evicts
 *     both by club ID (`clubs.id` / `social_pages.linked_entity_id`) and by
 *     social page ID (`social_pages.id`), and fences cold/expired mid-flight
 *     reads via monotonic `partition.generation` + bounded 512-entry
 *     `partition.invalidatedAtGen` LRU tombstones so pre-mutation flights can
 *     never write stale values after settling
 */

export const MESSENGER_CLUB_METADATA_TTL_MS = 30_000;
export const MESSENGER_CLUB_METADATA_MAX_ENTRIES = 2048;
const MAX_URL_PARTITIONS = 16;
const MAX_INVALIDATION_TOMBSTONES = 512;

const sharedUrlPartitions = new Map();
const objectDbPartitions = new WeakMap();
const liveObjectPartitionRefs = new Set();
const fallbackPartition = createPartition();

function createBucket() {
    return {
        entries: new Map(),
        inflight: new Map(),
    };
}

function createPartition() {
    return {
        clubs: createBucket(),
        socialPagesByClub: createBucket(),
        clubIdByPageId: new Map(),
        generation: 0,
        fullFlushGen: 0,
        invalidatedAtGen: new Map(),
    };
}

function recordInvalidatedTarget(partition, targetId, gen) {
    if (!targetId) return;
    const key = String(targetId);
    if (partition.invalidatedAtGen.has(key)) {
        partition.invalidatedAtGen.delete(key);
    } else {
        while (partition.invalidatedAtGen.size >= MAX_INVALIDATION_TOMBSTONES) {
            const oldestKey = partition.invalidatedAtGen.keys().next().value;
            if (oldestKey === undefined) break;
            partition.invalidatedAtGen.delete(oldestKey);
        }
    }
    partition.invalidatedAtGen.set(key, gen);
}

function wasInvalidatedSince(partition, startGen, id, row) {
    if (partition.fullFlushGen > startGen) return true;
    if (partition.generation - startGen >= MAX_INVALIDATION_TOMBSTONES) return true;
    const candidates = [
        id != null ? String(id) : null,
        row?.id != null ? String(row.id) : null,
        row?.linked_entity_id != null ? String(row.linked_entity_id) : null,
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        const invalidatedGen = partition.invalidatedAtGen.get(candidate);
        if (invalidatedGen !== undefined && invalidatedGen > startGen) {
            return true;
        }
    }
    return false;
}

function sweepDeadPartitionRefs() {
    for (const ref of liveObjectPartitionRefs) {
        if (!ref.deref()) liveObjectPartitionRefs.delete(ref);
    }
}

function getPartitionForDb(db) {
    if (!db || (typeof db !== 'object' && typeof db !== 'function')) {
        return fallbackPartition;
    }
    if (typeof db.supabaseUrl === 'string' && db.supabaseUrl.length > 0) {
        let partition = sharedUrlPartitions.get(db.supabaseUrl);
        if (!partition) {
            while (sharedUrlPartitions.size >= MAX_URL_PARTITIONS) {
                const oldestUrl = sharedUrlPartitions.keys().next().value;
                if (oldestUrl === undefined) break;
                sharedUrlPartitions.delete(oldestUrl);
            }
            partition = createPartition();
            sharedUrlPartitions.set(db.supabaseUrl, partition);
        }
        return partition;
    }
    let partition = objectDbPartitions.get(db);
    if (!partition) {
        sweepDeadPartitionRefs();
        partition = createPartition();
        objectDbPartitions.set(db, partition);
        liveObjectPartitionRefs.add(new WeakRef(partition));
    }
    return partition;
}

function forEachActivePartition(fn) {
    fn(fallbackPartition);
    for (const partition of sharedUrlPartitions.values()) {
        fn(partition);
    }
    for (const ref of liveObjectPartitionRefs) {
        const partition = ref.deref();
        if (partition) fn(partition);
        else liveObjectPartitionRefs.delete(ref);
    }
}

function shallowCloneRow(row) {
    return row && typeof row === 'object' ? { ...row } : null;
}

function writeBoundedEntry(bucket, key, rawValue, expiresAt, hooks) {
    const storedValue = shallowCloneRow(rawValue);
    if (bucket.entries.has(key)) {
        const prev = bucket.entries.get(key);
        bucket.entries.delete(key);
        hooks?.onEvict?.(key, prev?.value ?? null);
    }
    while (bucket.entries.size >= MESSENGER_CLUB_METADATA_MAX_ENTRIES) {
        const oldestKey = bucket.entries.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = bucket.entries.get(oldestKey);
        bucket.entries.delete(oldestKey);
        hooks?.onEvict?.(oldestKey, oldest?.value ?? null);
    }
    bucket.entries.set(key, { value: storedValue, expiresAt });
    hooks?.onWrite?.(key, storedValue);
}

async function loadCoalescedEntities(partition, bucket, requestedIds, fetchBatchMap, hooks, allowRefetch = true) {
    const uniqueIds = [];
    const seen = new Set();
    for (const rawId of requestedIds || []) {
        if (typeof rawId !== 'string' || !rawId.length || seen.has(rawId)) continue;
        seen.add(rawId);
        uniqueIds.push(rawId);
    }
    if (!uniqueIds.length) return new Map();

    const readerStartGen = partition.generation;
    const now = Date.now();
    const resolved = new Map();
    const inflightByRequestedId = new Map();
    const waitOn = new Set();
    const missingIds = [];

    for (const id of uniqueIds) {
        const cached = bucket.entries.get(id);
        if (cached && cached.expiresAt > now) {
            resolved.set(id, shallowCloneRow(cached.value));
            continue;
        }
        if (cached) {
            bucket.entries.delete(id);
            hooks?.onEvict?.(id, cached.value);
        }
        const pendingFlight = bucket.inflight.get(id);
        if (pendingFlight) {
            inflightByRequestedId.set(id, pendingFlight);
            waitOn.add(pendingFlight.promise);
        } else {
            missingIds.push(id);
        }
    }

    if (missingIds.length > 0) {
        const startGen = partition.generation;
        let flightRecord;
        const batchPromise = (async () => {
            const fetchedMap = await fetchBatchMap(missingIds);
            const expiresAt = Date.now() + MESSENGER_CLUB_METADATA_TTL_MS;
            for (const id of missingIds) {
                const row = fetchedMap.has(id) ? fetchedMap.get(id) : null;
                // Only populate L1 if this in-flight slot is still active AND neither
                // the club ID, social_pages.id, nor linked_entity_id was invalidated since startGen.
                if (
                    bucket.inflight.get(id) === flightRecord &&
                    !wasInvalidatedSince(partition, startGen, id, row)
                ) {
                    writeBoundedEntry(bucket, id, row, expiresAt, hooks);
                }
            }
            return fetchedMap;
        })().finally(() => {
            for (const id of missingIds) {
                if (bucket.inflight.get(id) === flightRecord) {
                    bucket.inflight.delete(id);
                }
            }
        });

        flightRecord = { promise: batchPromise, startGen };
        for (const id of missingIds) {
            bucket.inflight.set(id, flightRecord);
            inflightByRequestedId.set(id, flightRecord);
        }
        waitOn.add(batchPromise);
    }

    if (waitOn.size > 0) {
        await Promise.all(waitOn);
        const staleForPostInvalidationReader = [];
        for (const [id, flight] of inflightByRequestedId.entries()) {
            const batchMap = await flight.promise;
            const row = batchMap.has(id) ? batchMap.get(id) : null;
            if (
                allowRefetch &&
                flight.startGen < readerStartGen &&
                wasInvalidatedSince(partition, flight.startGen, id, row)
            ) {
                staleForPostInvalidationReader.push(id);
            } else {
                resolved.set(id, shallowCloneRow(row));
            }
        }
        if (staleForPostInvalidationReader.length > 0) {
            const freshMap = await loadCoalescedEntities(
                partition,
                bucket,
                staleForPostInvalidationReader,
                fetchBatchMap,
                hooks,
                false,
            );
            for (const [id, row] of freshMap.entries()) {
                resolved.set(id, row);
            }
        }
    }

    return resolved;
}

/**
 * Loads `clubs` rows (`id, name, avatar_url, owner_id`) and club-linked
 * `social_pages` rows (`id, name, avatar_url, linked_entity_id, linked_entity_type`)
 * through the bounded 30s L1 cache and single-flight coalescer.
 *
 * @param {object} db Supabase / PostgREST client
 * @param {string[]} clubIds Active club IDs for the caller
 * @param {{ fetchClubsByIds: (ids: string[]) => Promise<object[]>, fetchSocialPagesByClubIds: (ids: string[]) => Promise<object[]> }} loaders
 */
export async function loadCachedMessengerClubAndPageMetadata(db, clubIds, { fetchClubsByIds, fetchSocialPagesByClubIds }) {
    const partition = getPartitionForDb(db);
    const pageHooks = {
        onWrite(linkedClubId, pageRow) {
            if (pageRow?.id) {
                partition.clubIdByPageId.set(String(pageRow.id), linkedClubId);
            }
        },
        onEvict(linkedClubId, pageRow) {
            if (pageRow?.id && partition.clubIdByPageId.get(String(pageRow.id)) === linkedClubId) {
                partition.clubIdByPageId.delete(String(pageRow.id));
            }
        },
    };

    const [clubsById, socialPagesByClubId] = await Promise.all([
        loadCoalescedEntities(partition, partition.clubs, clubIds, async (missingClubIds) => {
            const rows = await fetchClubsByIds(missingClubIds);
            const map = new Map();
            for (const id of missingClubIds) map.set(id, null);
            for (const row of rows || []) {
                if (row?.id) map.set(row.id, shallowCloneRow(row));
            }
            return map;
        }),
        loadCoalescedEntities(partition, partition.socialPagesByClub, clubIds, async (missingClubIds) => {
            const rows = await fetchSocialPagesByClubIds(missingClubIds);
            const map = new Map();
            for (const id of missingClubIds) map.set(id, null);
            for (const page of rows || []) {
                if (page?.linked_entity_type !== 'club' || !page?.linked_entity_id) continue;
                const key = String(page.linked_entity_id);
                // Preserve first matching club page in keyset `id` ascending order
                if (!map.get(key)) {
                    map.set(key, shallowCloneRow(page));
                }
            }
            return map;
        }, pageHooks),
    ]);

    return { clubsById, socialPagesByClubId };
}

function normalizeTargetIds(clubOrEntityIds) {
    const out = new Set();
    const list = Array.isArray(clubOrEntityIds)
        ? clubOrEntityIds
        : clubOrEntityIds instanceof Set
            ? [...clubOrEntityIds]
            : [clubOrEntityIds];
    for (const item of list) {
        if (item == null) continue;
        const str = String(item).trim();
        if (str.length > 0) out.add(str);
    }
    return out;
}

function evictClubKeyFromPartition(partition, clubKey, gen) {
    recordInvalidatedTarget(partition, clubKey, gen);
    partition.clubs.entries.delete(clubKey);
    partition.clubs.inflight.delete(clubKey);
    const existingPageEntry = partition.socialPagesByClub.entries.get(clubKey);
    if (existingPageEntry?.value?.id) {
        const pid = String(existingPageEntry.value.id);
        recordInvalidatedTarget(partition, pid, gen);
        if (partition.clubIdByPageId.get(pid) === clubKey) {
            partition.clubIdByPageId.delete(pid);
        }
    }
    partition.socialPagesByClub.entries.delete(clubKey);
    partition.socialPagesByClub.inflight.delete(clubKey);
}

/**
 * Immediately invalidates cached `clubs` and club-linked `social_pages`
 * metadata for one or more club IDs or `social_pages.id` values across all
 * active L1 partitions in this process. When called with zero arguments,
 * performs a full generation-fenced flush across all partitions.
 */
export function invalidateMessengerClubMetadataCache(clubOrEntityIds) {
    if (arguments.length === 0) {
        forEachActivePartition((partition) => {
            partition.generation += 1;
            partition.fullFlushGen = partition.generation;
            partition.clubs.entries.clear();
            partition.clubs.inflight.clear();
            partition.socialPagesByClub.entries.clear();
            partition.socialPagesByClub.inflight.clear();
            partition.clubIdByPageId.clear();
        });
        return;
    }

    const targets = normalizeTargetIds(clubOrEntityIds);
    if (!targets.size) return;

    forEachActivePartition((partition) => {
        partition.generation += 1;
        const gen = partition.generation;
        for (const id of targets) {
            recordInvalidatedTarget(partition, id, gen);
            evictClubKeyFromPartition(partition, id, gen);
            const linkedClubId = partition.clubIdByPageId.get(id);
            if (linkedClubId) {
                partition.clubIdByPageId.delete(id);
                evictClubKeyFromPartition(partition, linkedClubId, gen);
            }
            // Defensive scan in case a cached social_pages row matches `id` directly
            for (const [clubKey, entry] of partition.socialPagesByClub.entries.entries()) {
                if (entry?.value?.id && String(entry.value.id) === id) {
                    evictClubKeyFromPartition(partition, clubKey, gen);
                }
            }
        }
    });
}

/**
 * Resets all L1 club and social_pages metadata partitions for deterministic unit tests.
 */
export function clearMessengerClubMetadataCacheForTests() {
    forEachActivePartition((partition) => {
        partition.generation = 0;
        partition.fullFlushGen = 0;
        partition.invalidatedAtGen.clear();
        partition.clubs.entries.clear();
        partition.clubs.inflight.clear();
        partition.socialPagesByClub.entries.clear();
        partition.socialPagesByClub.inflight.clear();
        partition.clubIdByPageId.clear();
    });
    sharedUrlPartitions.clear();
    liveObjectPartitionRefs.clear();
}
