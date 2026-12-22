import { channelServerClient } from './videoLibraryChannels';
import { isVideoLibraryVideoAllowed, BLOCKED_VIDEO_LIBRARY_IDS } from '../videoLibraryAvailability';
import { VIDEO_LIBRARY_POKER_TYPES, dedupeVideos, isCuratedFeedVideo, mixedContentFilter } from '../videoLibraryCuration.mjs';
import { VIDEO_ROW_FIELDS, normaliseVideoRow } from '../videoLibraryWatch.mjs';
import { getVideoLibraryPlayer, matchesVideoPlayer, playerCatalogFilter } from '../videoLibraryPlayers.mjs';
import {
    getVideoLibraryCatalogCacheGeneration,
    registerVideoLibraryCatalogCacheInvalidator,
} from '../videoLibraryCatalogCache.mjs';

export const PLAYER_CATALOG_TTL_MS = 30_000;
export const PLAYER_CATALOG_MAX_ENTRIES = 256;

const playerCatalogCache = new Map();
const playerCatalogInFlight = new Map();

function clearPlayerCatalogL1Cache() {
    playerCatalogCache.clear();
    playerCatalogInFlight.clear();
}

if (typeof registerVideoLibraryCatalogCacheInvalidator === 'function') {
    registerVideoLibraryCatalogCacheInvalidator(clearPlayerCatalogL1Cache);
}

function currentPlayerCatalogGeneration() {
    return typeof getVideoLibraryCatalogCacheGeneration === 'function'
        ? getVideoLibraryCatalogCacheGeneration()
        : 0;
}

function deepClonePlayerPayload(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(deepClonePlayerPayload);
    const copy = {};
    for (const [k, v] of Object.entries(value)) {
        copy[k] = deepClonePlayerPayload(v);
    }
    return copy;
}

function storePlayerCatalogEntry(cacheKey, clonedValue, now, generation) {
    if (playerCatalogCache.has(cacheKey)) {
        playerCatalogCache.delete(cacheKey);
    }
    if (playerCatalogCache.size >= PLAYER_CATALOG_MAX_ENTRIES) {
        for (const [existingKey, existingEntry] of playerCatalogCache) {
            if (existingEntry.expiresAt <= now || existingEntry.generation !== generation) {
                playerCatalogCache.delete(existingKey);
            }
        }
    }
    while (playerCatalogCache.size >= PLAYER_CATALOG_MAX_ENTRIES) {
        const oldestKey = playerCatalogCache.keys().next().value;
        if (oldestKey === undefined) break;
        playerCatalogCache.delete(oldestKey);
    }
    playerCatalogCache.set(cacheKey, {
        value: clonedValue,
        expiresAt: now + PLAYER_CATALOG_TTL_MS,
        generation,
    });
}

function applyPlayerCatalogFilters(baseQuery, player) {
    return baseQuery
        .in('type', VIDEO_LIBRARY_POKER_TYPES)
        // in-list: bounded by the frozen BLOCKED_VIDEO_LIBRARY_IDS constant
        .not('youtube_video_id', 'in', `(${BLOCKED_VIDEO_LIBRARY_IDS.join(',')})`)
        .or(playerCatalogFilter(player))
        .or(mixedContentFilter());
}

async function queryPlayerCatalogPage(client, player, safeOffset, safeLimit) {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    let result;
    let exactCount;
    try {
        const baseSelect = safeOffset === 0
            ? client.from('video_library_public_catalog').select(VIDEO_ROW_FIELDS)
            : client.from('video_library_public_catalog').select(VIDEO_ROW_FIELDS, { count: 'exact' });
        const rangedQuery = applyPlayerCatalogFilters(baseSelect, player)
            .order('scraped_at', { ascending: false, nullsFirst: false })
            .order('youtube_video_id', { ascending: true })
            .range(safeOffset, safeOffset + safeLimit - 1);
        result = await (typeof rangedQuery?.abortSignal === 'function'
            ? rangedQuery.abortSignal(controller.signal)
            : rangedQuery);
        if (!result.error) {
            const pageRows = result.data || [];
            exactCount = result.count;
            if (safeOffset === 0) {
                if (pageRows.length < safeLimit) {
                    exactCount = pageRows.length;
                } else if (!Number.isFinite(exactCount)) {
                    let countQuery = applyPlayerCatalogFilters(
                        client.from('video_library_public_catalog').select('youtube_video_id', { count: 'exact', head: true }),
                        player,
                    );
                    if (typeof countQuery?.abortSignal === 'function') {
                        countQuery = countQuery.abortSignal(controller.signal);
                    }
                    const countResult = typeof countQuery?.then === 'function'
                        ? await countQuery
                        : (typeof countQuery?.range === 'function' ? await countQuery.range(0, 0) : null);
                    if (countResult?.error) throw countResult.error;
                    if (Number.isFinite(countResult?.count)) exactCount = countResult.count;
                }
            }
        }
    } finally { clearTimeout(deadline); }
    if (result.error) throw result.error;
    const rows = result.data || [];
    const data = dedupeVideos(rows.map(normaliseVideoRow).filter(isVideoLibraryVideoAllowed)
        .filter(isCuratedFeedVideo).filter(video => matchesVideoPlayer(video, player)));
    const nextOffset = safeOffset + rows.length;
    const total = Number.isFinite(exactCount) ? exactCount : nextOffset;
    return { player, data, pagination: { limit: safeLimit, offset: safeOffset, nextOffset, hasMore: nextOffset < total } };
}

/** Read only the existing public eligible catalog, never member profiles. */
export async function loadVideoLibraryPlayer({ playerId, offset = 0, limit = 30, db } = {}) {
    const player = getVideoLibraryPlayer(playerId);
    if (!player) return { player: null, data: [], pagination: { total: 0, hasMore: false } };
    const safeLimit = Math.max(1, Math.min(60, Number.parseInt(limit, 10) || 30));
    const safeOffset = Math.max(0, Math.min(100000, Number.parseInt(offset, 10) || 0));
    const useCustomDb = Boolean(db);
    const client = db || channelServerClient();

    if (useCustomDb) {
        return queryPlayerCatalogPage(client, player, safeOffset, safeLimit);
    }

    const cacheKey = `${player.id}:${safeOffset}:${safeLimit}`;
    const now = Date.now();
    const gen = currentPlayerCatalogGeneration();
    const cached = playerCatalogCache.get(cacheKey);
    if (cached) {
        if (cached.generation === gen && cached.expiresAt > now) {
            playerCatalogCache.delete(cacheKey);
            playerCatalogCache.set(cacheKey, cached);
            return deepClonePlayerPayload(cached.value);
        }
        playerCatalogCache.delete(cacheKey);
    }

    const existingFlight = playerCatalogInFlight.get(cacheKey);
    if (existingFlight && existingFlight.generation === gen) {
        const shared = await existingFlight.promise;
        return deepClonePlayerPayload(shared);
    }

    const flight = {
        generation: gen,
        promise: (async () => {
            const fresh = await queryPlayerCatalogPage(client, player, safeOffset, safeLimit);
            return deepClonePlayerPayload(fresh);
        })(),
    };
    playerCatalogInFlight.set(cacheKey, flight);

    try {
        const resolved = await flight.promise;
        if (playerCatalogInFlight.get(cacheKey) === flight) {
            playerCatalogInFlight.delete(cacheKey);
        }
        if (currentPlayerCatalogGeneration() === gen) {
            storePlayerCatalogEntry(cacheKey, resolved, Date.now(), gen);
        }
        return deepClonePlayerPayload(resolved);
    } catch (error) {
        if (playerCatalogInFlight.get(cacheKey) === flight) {
            playerCatalogInFlight.delete(cacheKey);
        }
        throw error;
    }
}
