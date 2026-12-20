/**
 * useTranscodeStatus — polls the transcode status API for a video post.
 * Returns { status, progress, outputUrl, isProcessing }
 *
 * Usage:
 *   const { isProcessing, status } = useTranscodeStatus(postId, isVideoPost);
 *   if (isProcessing) return <div>Processing video...</div>;
 *
 * When a poll session ends (finished job, no job, not the author, the poll
 * limit) is decided in src/lib/video/transcodePolling.mjs, not here.
 */

import { useState, useEffect, useRef } from 'react';
import { getAccessToken } from '../lib/authUtils';
import {
    TRANSCODE_POLL_INTERVAL_MS, createTranscodePoller, isTranscodeWorking,
} from '../lib/video/transcodePolling.mjs';

export function useTranscodeStatus(postId, enabled = false) {
    const [status, setStatus] = useState(null);     // 'queued' | 'processing' | 'completed' | 'failed' | null
    const [progress, setProgress] = useState(0);
    const [outputUrl, setOutputUrl] = useState(null);
    const intervalRef = useRef(null);
    const mountedRef = useRef(true);

    useEffect(() => {
        // Reset on postId change
        mountedRef.current = true;

        if (!enabled || !postId) return;

        const stopTimer = () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };

        const poller = createTranscodePoller({
            async load() {
                const token = getAccessToken();
                if (!token) return null;
                const res = await fetch(`/api/video/transcode-status?postId=${postId}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                let body = null;
                try { body = await res.json(); } catch (_) { body = null; }
                return { httpStatus: res.status, body };
            },
            onUpdate(update) {
                if (!mountedRef.current) return;
                setStatus(update.status);
                setProgress(update.progress);
                if (update.outputUrl) setOutputUrl(update.outputUrl);
            },
        });

        const poll = async () => {
            const more = await poller.poll();
            if (!more) stopTimer();
        };

        // Initial poll
        poll();
        // Start interval (skip background-tab ticks; resume immediately on foreground)
        intervalRef.current = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            poll();
        }, TRANSCODE_POLL_INTERVAL_MS);

        const handleVisibilityChange = () => {
            if (typeof document !== 'undefined' && !document.hidden && intervalRef.current) {
                poll();
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibilityChange);
        }

        return () => {
            mountedRef.current = false;
            poller.stop();
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibilityChange);
            }
            stopTimer();
        };
    }, [postId, enabled]);

    return {
        status,
        progress,
        outputUrl,
        isProcessing: isTranscodeWorking(status),
    };
}
