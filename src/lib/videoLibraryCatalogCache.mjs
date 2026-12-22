export const VIDEO_LIBRARY_CATALOG_CACHE_TTL_MS = 30_000;
export const VIDEO_LIBRARY_CATALOG_CACHE_MAX_ENTRIES = 256;

const ALLOWED_TYPES = new Set(['cash', 'tournament', 'slots', 'sports']);

const responseCache = new Map();
const inFlightRequests = new Map();
const dependentInvalidators = new Set();
let cacheGeneration = 0;

export function getVideoLibraryCatalogCacheGeneration() {
    return cacheGeneration;
}

export function registerVideoLibraryCatalogCacheInvalidator(fn) {
    if (typeof fn === 'function') {
        dependentInvalidators.add(fn);
    }
    return () => {
        dependentInvalidators.delete(fn);
    };
}

function deepCloneCatalogValue(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(deepCloneCatalogValue);
    const copy = {};
    for (const [key, item] of Object.entries(value)) {
        copy[key] = deepCloneCatalogValue(item);
    }
    return copy;
}

export function buildVideoLibraryCatalogCacheKey({
    limit = 30,
    offset = 0,
    source = '',
    type = '',
    sort = 'latest',
    search = '',
    browseFilters = null,
    playerId = '',
} = {}) {
    const canonicalLimit = Number.isFinite(limit) ? limit : Number.parseInt(limit, 10) || 30;
    const canonicalOffset = Number.isFinite(offset) ? offset : Number.parseInt(offset, 10) || 0;
    const trimmedSource = String(source || '').trim().toUpperCase().slice(0, 48);
    const canonicalSource = !trimmedSource || trimmedSource === 'ALL' ? 'ALL' : trimmedSource;
    const trimmedType = String(type || '').trim().toLowerCase();
    const canonicalType = ALLOWED_TYPES.has(trimmedType) ? trimmedType : 'ALL';
    const trimmedSort = String(sort || 'latest').trim().toLowerCase();
    const canonicalSort = trimmedSort === 'top_rated' || trimmedSort === 'trending' ? trimmedSort : 'latest';
    const canonicalSearch = String(search || '').trim();
    const canonicalGame = String(browseFilters?.game || 'ALL').trim();
    const canonicalStakes = String(browseFilters?.stakes || 'ALL').trim();
    const canonicalSkill = String(browseFilters?.skill || 'ALL').trim();
    const canonicalPlayerId = String(playerId || '').trim().toLowerCase();

    return JSON.stringify([
        canonicalLimit,
        canonicalOffset,
        canonicalSource,
        canonicalType,
        canonicalSort,
        canonicalSearch,
        canonicalGame,
        canonicalStakes,
        canonicalSkill,
        canonicalPlayerId,
    ]);
}

function storeCatalogCacheEntry(key, clonedValue, now) {
    if (responseCache.has(key)) {
        responseCache.delete(key);
    }
    if (responseCache.size >= VIDEO_LIBRARY_CATALOG_CACHE_MAX_ENTRIES) {
        for (const [existingKey, existingEntry] of responseCache) {
            if (existingEntry.expiresAt <= now) {
                responseCache.delete(existingKey);
            }
        }
    }
    while (responseCache.size >= VIDEO_LIBRARY_CATALOG_CACHE_MAX_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey === undefined) break;
        responseCache.delete(oldestKey);
    }
    responseCache.set(key, {
        value: clonedValue,
        expiresAt: now + VIDEO_LIBRARY_CATALOG_CACHE_TTL_MS,
    });
}

export async function readThroughVideoLibraryCatalogCache(params, loader) {
    if (params?.idsRequested) {
        return loader();
    }

    const key = buildVideoLibraryCatalogCacheKey(params);
    const now = Date.now();
    const cached = responseCache.get(key);
    if (cached) {
        if (cached.expiresAt > now) {
            // Refresh LRU order on read hit
            responseCache.delete(key);
            responseCache.set(key, cached);
            return deepCloneCatalogValue(cached.value);
        }
        responseCache.delete(key);
    }

    const existingFlight = inFlightRequests.get(key);
    if (existingFlight && existingFlight.generation === cacheGeneration) {
        const shared = await existingFlight.promise;
        return deepCloneCatalogValue(shared);
    }

    const startGeneration = cacheGeneration;
    const promise = (async () => {
        const fresh = await loader();
        return deepCloneCatalogValue(fresh);
    })();
    const flightRecord = { promise, generation: startGeneration };
    inFlightRequests.set(key, flightRecord);

    try {
        const resolved = await promise;
        if (inFlightRequests.get(key) === flightRecord) {
            inFlightRequests.delete(key);
        }
        if (cacheGeneration === startGeneration) {
            storeCatalogCacheEntry(key, resolved, Date.now());
        }
        return deepCloneCatalogValue(resolved);
    } catch (error) {
        if (inFlightRequests.get(key) === flightRecord) {
            inFlightRequests.delete(key);
        }
        throw error;
    }
}

export function invalidateVideoLibraryCatalogCache() {
    cacheGeneration += 1;
    responseCache.clear();
    inFlightRequests.clear();
    for (const fn of dependentInvalidators) {
        try {
            fn();
        } catch {
            // Best-effort clear of dependent L1 video caches
        }
    }
}

export function getVideoLibraryCatalogCacheSize() {
    return responseCache.size;
}
