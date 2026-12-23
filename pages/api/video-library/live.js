import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
    getVideoLibraryChannelRegistryGeneration,
    resolveVideoLibraryChannel,
} from '../../../src/lib/server/videoLibraryChannels';
import { checkLiveChannels, LIVE_CACHE_MS } from '../../../src/lib/videoLibraryLive.mjs';

export const config = { maxDuration: 45 };
const MAX_LIVE_CACHE_ENTRIES = 100;
const cache = new Map();
const inFlight = new Map();

function currentRegistryGen() {
    return typeof getVideoLibraryChannelRegistryGeneration === 'function'
        ? getVideoLibraryChannelRegistryGeneration()
        : 0;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    const channelId = Array.isArray(req.query.channelId) ? req.query.channelId[0] : req.query.channelId;
    const key = channelId || 'featured';
    if (channelId && !/^[A-Za-z0-9_-]{1,80}$/.test(channelId)) {
        return res.status(400).json({ success: false, error: 'Invalid Channel' });
    }
    try {
        const genAtStart = currentRegistryGen();
        const now = Date.now();
        const prior = cache.get(key);
        if (prior) {
            if (prior.generation === genAtStart && prior.expires > now) {
                return res.status(200).json({ success: true, ...prior.value });
            }
            cache.delete(key);
        }

        const existingFlight = inFlight.get(key);
        if (existingFlight && existingFlight.generation === genAtStart) {
            const shared = await existingFlight.promise;
            return res.status(200).json({ success: true, ...shared });
        }

        const flight = {
            generation: genAtStart,
            promise: (async () => {
                const payload = await resolveVideoLibraryChannel(channelId);
                if (channelId && !payload.channel) {
                    const error = new Error('Channel Not Found');
                    error.status = 404;
                    throw error;
                }
                const channels = channelId
                    ? [payload.channel]
                    : payload.channels.filter((channel) => channel.legacyIds.length > 0 && channel.topic === 'poker');
                return checkLiveChannels(channels);
            })(),
        };
        // Request-owned single-flight coalescing only, fenced by channelRegistryGeneration.
        if (inFlight.size >= MAX_LIVE_CACHE_ENTRIES) {
            const oldestFlightKey = inFlight.keys().next().value;
            if (oldestFlightKey !== undefined) inFlight.delete(oldestFlightKey);
        }
        inFlight.set(key, flight);

        try {
            const resolved = await flight.promise;
            if (currentRegistryGen() === genAtStart) {
                const settleNow = Date.now();
                if (cache.size >= MAX_LIVE_CACHE_ENTRIES) {
                    for (const [oldKey, value] of cache) {
                        if (value.expires <= settleNow || value.generation !== genAtStart) {
                            cache.delete(oldKey);
                        }
                    }
                }
                if (cache.size >= MAX_LIVE_CACHE_ENTRIES) {
                    const oldestKey = cache.keys().next().value;
                    if (oldestKey !== undefined) cache.delete(oldestKey);
                }
                cache.set(key, {
                    expires: settleNow + LIVE_CACHE_MS,
                    generation: genAtStart,
                    value: resolved,
                });
            }
            return res.status(200).json({ success: true, ...resolved });
        } finally {
            if (inFlight.get(key) === flight) {
                inFlight.delete(key);
            }
        }
    } catch (error) {
        if (error.status === 404) return res.status(404).json({ success: false, error: 'Channel Not Found' });
        console.warn('[video-library/live] status unavailable:', error?.message || error);
        return res.status(503).json({ success: false, error: 'Live Status Is Temporarily Unavailable' });
    }
}
