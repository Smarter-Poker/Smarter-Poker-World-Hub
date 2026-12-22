export const POKER_NEWS_API_TTL_MS = 30_000;
export const POKER_NEWS_ARCHIVE_TTL_MS = 60_000;
export const POKER_NEWS_CACHE_MAX_ENTRIES = 256;

const clientPartitions = new WeakMap();
const livePartitionRefs = new Set();
const defaultPartition = createPartition();
let pokerNewsCacheGeneration = 0;

function createPartition() {
    return {
        entries: new Map(),
        inFlight: new Map(),
    };
}

function getPartition(client) {
    if (!client || (typeof client !== 'object' && typeof client !== 'function')) {
        return defaultPartition;
    }
    let partition = clientPartitions.get(client);
    if (!partition) {
        for (const ref of livePartitionRefs) {
            if (!ref.deref()) livePartitionRefs.delete(ref);
        }
        partition = createPartition();
        clientPartitions.set(client, partition);
        livePartitionRefs.add(new WeakRef(partition));
    }
    return partition;
}

function deepCloneNewsValue(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(deepCloneNewsValue);
    const copy = {};
    for (const [k, v] of Object.entries(value)) {
        copy[k] = deepCloneNewsValue(v);
    }
    return copy;
}

function storeEntry(partition, key, clonedValue, ttlMs, now, generation) {
    if (partition.entries.has(key)) {
        partition.entries.delete(key);
    }
    if (partition.entries.size >= POKER_NEWS_CACHE_MAX_ENTRIES) {
        for (const [existingKey, existingEntry] of partition.entries) {
            if (existingEntry.expiresAt <= now || existingEntry.generation !== pokerNewsCacheGeneration) {
                partition.entries.delete(existingKey);
            }
        }
    }
    while (partition.entries.size >= POKER_NEWS_CACHE_MAX_ENTRIES) {
        const oldestKey = partition.entries.keys().next().value;
        if (oldestKey === undefined) break;
        partition.entries.delete(oldestKey);
    }
    partition.entries.set(key, {
        value: clonedValue,
        expiresAt: now + ttlMs,
        generation,
    });
}

export async function readThroughPokerNewsCache(client, key, ttlMs, loader, { shouldCache = () => true } = {}) {
    const partition = getPartition(client);
    const now = Date.now();
    const cached = partition.entries.get(key);
    if (cached) {
        if (cached.generation === pokerNewsCacheGeneration && cached.expiresAt > now) {
            partition.entries.delete(key);
            partition.entries.set(key, cached);
            return deepCloneNewsValue(cached.value);
        }
        partition.entries.delete(key);
    }

    const existingFlight = partition.inFlight.get(key);
    if (existingFlight && existingFlight.generation === pokerNewsCacheGeneration) {
        const shared = await existingFlight.promise;
        return deepCloneNewsValue(shared);
    }

    const startGeneration = pokerNewsCacheGeneration;
    const promise = (async () => {
        const fresh = await loader();
        return deepCloneNewsValue(fresh);
    })();
    const flightRecord = { promise, generation: startGeneration };
    partition.inFlight.set(key, flightRecord);

    try {
        const resolved = await promise;
        if (partition.inFlight.get(key) === flightRecord) {
            partition.inFlight.delete(key);
        }
        if (pokerNewsCacheGeneration === startGeneration && shouldCache(resolved)) {
            storeEntry(partition, key, resolved, ttlMs, Date.now(), startGeneration);
        }
        return deepCloneNewsValue(resolved);
    } catch (error) {
        if (partition.inFlight.get(key) === flightRecord) {
            partition.inFlight.delete(key);
        }
        throw error;
    }
}

export function invalidatePokerNewsCache() {
    pokerNewsCacheGeneration += 1;
    defaultPartition.entries.clear();
    defaultPartition.inFlight.clear();
    for (const ref of livePartitionRefs) {
        const partition = ref.deref();
        if (partition) {
            partition.entries.clear();
            partition.inFlight.clear();
        } else {
            livePartitionRefs.delete(ref);
        }
    }
}
