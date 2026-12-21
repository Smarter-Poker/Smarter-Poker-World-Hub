import { createClient } from '../supabaseServerClient';
import { VIDEO_LIBRARY_ALLOWED_TYPES, isVideoLibraryVideoAllowed } from '../videoLibraryAvailability';
import { dedupeVideos, isCuratedFeedVideo } from '../videoLibraryCuration.mjs';
import { VIDEO_ROW_FIELDS, normaliseVideoRow } from '../videoLibraryWatch.mjs';
import { VIDEO_LIBRARY_SOURCES } from '../../data/videoLibraryCompatibility';
import { CHANNEL_ID_RE, CHANNEL_KEY_RE, publicVideoChannel } from '../videoLibraryChannels.mjs';

let connection;
export function channelServerClient() {
    if (!connection) {
        const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) throw new Error('Channel catalog configuration unavailable');
        connection = createClient(url, key);
    }
    return connection;
}
const SOURCE_FIELDS = 'id,name,handle,provider_source_id,attribution_url,ingest_topic,is_active,lifecycle_status';
export const CHANNEL_REGISTRY_TTL_MS = 60_000;

let channelRegistryByClient = new WeakMap();
let channelRegistryGeneration = 0;

function cloneChannelRecord(channel) {
    if (!channel || typeof channel !== 'object') return channel;
    return Object.assign({}, channel, {
        aliases: Array.isArray(channel.aliases) ? Array.from(channel.aliases) : [],
        sourceKeys: Array.isArray(channel.sourceKeys) ? Array.from(channel.sourceKeys) : [],
        legacyIds: Array.isArray(channel.legacyIds) ? Array.from(channel.legacyIds) : [],
    });
}

function cloneChannelList(channels) {
    return Array.isArray(channels) ? Array.from(channels, cloneChannelRecord) : [];
}

function findMatchingChannel(channels, key) {
    if (!key) return null;
    const lowerKey = key.toLowerCase();
    const upperKey = key.toUpperCase();
    const baseUpperKey = upperKey.endsWith('_SHORTS') ? upperKey.slice(0, -'_SHORTS'.length) : null;
    return channels.find(item => item.id.toLowerCase() === lowerKey
        || item.aliases.some(alias => {
            const norm = String(alias || '').toUpperCase();
            return norm === upperKey || Boolean(baseUpperKey && norm === baseUpperKey);
        })) || null;
}

export function invalidateVideoLibraryChannelRegistryCache(db = null) {
    channelRegistryGeneration += 1;
    if (db && typeof db === 'object') {
        channelRegistryByClient.delete(db);
    } else {
        channelRegistryByClient = new WeakMap();
    }
}

async function loadChannelRegistry(db) {
    const client = db || channelServerClient();
    const now = Date.now();
    const existing = channelRegistryByClient.get(client);
    if (existing && existing.channels && existing.expiresAt > now) {
        return cloneChannelList(existing.channels);
    }
    if (existing && existing.inFlight) {
        const shared = await existing.inFlight;
        return cloneChannelList(shared);
    }

    const generationAtStart = channelRegistryGeneration;
    const state = existing || { channels: null, expiresAt: 0, inFlight: null };
    const promise = (async () => {
        const [sources, aliasResult] = await Promise.all([
            client.from('content_sources').select(SOURCE_FIELDS).eq('kind', 'youtube_channel').eq('provider', 'youtube').eq('ingestion_mode', 'creator_uploads').in('lifecycle_status', ['active', 'paused']).order('name').limit(500),
            client.from('video_library_channel_aliases').select('source_key,source_id').limit(2000),
        ]);
        if (sources?.error || aliasResult?.error) throw sources?.error || aliasResult?.error;
        const aliasRows = aliasResult?.data || [];
        const built = (sources?.data || []).map(row => publicVideoChannel(
            row,
            aliasRows.filter(alias => alias.source_id === row.id).map(alias => alias.source_key),
            VIDEO_LIBRARY_SOURCES,
        ));
        const canonical = cloneChannelList(built);
        if (channelRegistryGeneration === generationAtStart && channelRegistryByClient.get(client) === state) {
            state.channels = canonical;
            state.expiresAt = Date.now() + CHANNEL_REGISTRY_TTL_MS;
            state.inFlight = null;
        }
        return canonical;
    })();

    state.inFlight = promise;
    channelRegistryByClient.set(client, state);

    try {
        const shared = await promise;
        return cloneChannelList(shared);
    } catch (error) {
        if (state.inFlight === promise) {
            state.inFlight = null;
            if (!state.channels || state.expiresAt <= Date.now()) {
                channelRegistryByClient.delete(client);
            }
        }
        throw error;
    }
}

export async function resolveVideoLibraryChannel(channelId, { db } = {}) {
    const key = String(channelId || '').trim();
    if (key && !CHANNEL_ID_RE.test(key) && !CHANNEL_KEY_RE.test(key)) {
        return { channel: null, channels: [] };
    }
    const channels = await loadChannelRegistry(db);
    const channel = findMatchingChannel(channels, key);
    return { channel, channels };
}

function applyChannelCatalogFilters(baseQuery, channel) {
    // in-list: bounded to one channel UUID plus its alias keys and VIDEO_LIBRARY_ALLOWED_TYPES
    return baseQuery
        .in('source_id', [channel.id, ...channel.aliases])
        // in-list: bounded by VIDEO_LIBRARY_ALLOWED_TYPES
        .in('type', VIDEO_LIBRARY_ALLOWED_TYPES);
}

export async function loadVideoLibraryChannels({ channelId = null, offset = 0, limit = 30, db } = {}) {
    const key = String(channelId || '').trim();
    if (key && !CHANNEL_ID_RE.test(key) && !CHANNEL_KEY_RE.test(key)) return { channel: null, channels: [], data: [], pagination: { total: 0, hasMore: false } };
    const client = db || channelServerClient();
    const { channels, channel } = await resolveVideoLibraryChannel(key, { db: client });
    if (!key || !channel) return { channels, channel, data: [], pagination: { limit, offset, total: 0, nextOffset: offset, hasMore: false } };
    const safeLimit = Math.max(1, Math.min(60, Number.parseInt(limit, 10) || 30));
    const safeOffset = Math.max(0, Math.min(100000, Number.parseInt(offset, 10) || 0));
    const baseSelect = safeOffset === 0
        ? client.from('video_library_public_catalog').select(VIDEO_ROW_FIELDS)
        : client.from('video_library_public_catalog').select(VIDEO_ROW_FIELDS, { count: 'exact' });
    const result = await applyChannelCatalogFilters(baseSelect, channel)
        .order('published_at', { ascending: false, nullsFirst: false }).order('youtube_video_id')
        .range(safeOffset, safeOffset + safeLimit - 1);
    if (result.error) throw result.error;
    const rows = result.data || [];
    let exactCount = result.count;
    if (safeOffset === 0) {
        if (rows.length < safeLimit) {
            exactCount = rows.length;
        } else if (!Number.isFinite(exactCount)) {
            const countQuery = applyChannelCatalogFilters(
                client.from('video_library_public_catalog').select('youtube_video_id', { count: 'exact', head: true }),
                channel,
            );
            const countResult = typeof countQuery?.then === 'function'
                ? await countQuery
                : (typeof countQuery?.range === 'function' ? await countQuery.range(0, 0) : null);
            if (countResult?.error) throw countResult.error;
            if (Number.isFinite(countResult?.count)) exactCount = countResult.count;
        }
    }
    const data = dedupeVideos(rows.map(normaliseVideoRow).filter(isVideoLibraryVideoAllowed).filter(isCuratedFeedVideo));
    const total = Number.isFinite(exactCount) ? exactCount : safeOffset + data.length;
    const nextOffset = safeOffset + rows.length;
    return { channels, channel, data, pagination: { limit: safeLimit, offset: safeOffset, total, nextOffset, hasMore: nextOffset < total } };
}
