import { channelServerClient } from './videoLibraryChannels';
import { isVideoLibraryVideoAllowed, BLOCKED_VIDEO_LIBRARY_IDS } from '../videoLibraryAvailability';
import { VIDEO_LIBRARY_POKER_TYPES, dedupeVideos, isCuratedFeedVideo, mixedContentFilter } from '../videoLibraryCuration.mjs';
import { VIDEO_ROW_FIELDS, normaliseVideoRow } from '../videoLibraryWatch.mjs';
import { getVideoLibraryPlayer, matchesVideoPlayer, playerCatalogFilter } from '../videoLibraryPlayers.mjs';

function applyPlayerCatalogFilters(baseQuery, player) {
    return baseQuery
        .in('type', VIDEO_LIBRARY_POKER_TYPES)
        // in-list: bounded by the frozen BLOCKED_VIDEO_LIBRARY_IDS constant
        .not('youtube_video_id', 'in', `(${BLOCKED_VIDEO_LIBRARY_IDS.join(',')})`)
        .or(playerCatalogFilter(player))
        .or(mixedContentFilter());
}

/** Read only the existing public eligible catalog, never member profiles. */
export async function loadVideoLibraryPlayer({ playerId, offset = 0, limit = 30, db } = {}) {
    const player = getVideoLibraryPlayer(playerId);
    if (!player) return { player: null, data: [], pagination: { total: 0, hasMore: false } };
    const safeLimit = Math.max(1, Math.min(60, Number.parseInt(limit, 10) || 30));
    const safeOffset = Math.max(0, Math.min(100000, Number.parseInt(offset, 10) || 0));
    const client = db || channelServerClient();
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
