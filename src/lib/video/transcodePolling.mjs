// Video processing status: when the feed asks, and when it stops asking.
//
// 2026-12-20 root cause (every video card in the feed asked the server for
// its processing status every 5 seconds, for as long as the page was open):
//   1. /api/video/transcode-status answers 404 for a post the viewer does
//      not own. The poll returned on any non-200 answer BEFORE it counted
//      itself, so the 5-minute limit was never reached for other people's
//      videos, which is nearly every card in a feed.
//   2. The route reports a finished job as 'completed' or 'failed'; the poll
//      waited for 'complete' or 'error'. A finished video was never seen as
//      finished, so even the owner's card kept asking until the limit.
//
// VIDEO-STATUS-POLL-1: every way a poll can end is decided here, in one
// place, and every poll is counted before it is sent.
// __tests__/social-reels-table-request-caps.law.test.mjs drives this with
// the real route's answers.

export const TRANSCODE_POLL_INTERVAL_MS = 5000;
/** Five minutes of polls at the interval above. */
export const TRANSCODE_MAX_POLLS = 60;

/** The words /api/video/transcode-status uses for a job. */
export const TRANSCODE_JOB = Object.freeze({
    queued: 'queued',
    processing: 'processing',
    completed: 'completed',
    failed: 'failed',
});

const WORKING = new Set([TRANSCODE_JOB.queued, TRANSCODE_JOB.processing]);

/** Still being worked on: the only states worth asking about again. */
export function isTranscodeWorking(status) {
    return WORKING.has(status);
}

/**
 * Whether a card should ask at all. Only the author can read a post's
 * processing status, so a card that knows its viewer is someone else never
 * asks. A card that cannot tell (no viewer id yet) asks, and the first
 * answer settles it.
 */
export function shouldWatchTranscode({ postId, isVideo, viewerIsAuthor } = {}) {
    return Boolean(postId) && Boolean(isVideo) && viewerIsAuthor !== false;
}

/**
 * One post's polling session.
 *   load():  resolves { httpStatus, body } for one status request, or null
 *            when no request could be made (no session yet).
 *   onUpdate({ status, progress, outputUrl }): called when an answer changes
 *            what the card shows.
 * poll() resolves true while more polls are wanted, false once finished.
 */
export function createTranscodePoller({ load, onUpdate = () => {}, maxPolls = TRANSCODE_MAX_POLLS } = {}) {
    let sent = 0;
    let finished = false;
    let inFlight = false;
    const finish = update => {
        finished = true;
        if (update) onUpdate(update);
        return false;
    };
    return {
        get finished() { return finished; },
        get sent() { return sent; },
        stop() { finished = true; },
        async poll() {
            if (finished) return false;
            if (inFlight) return true;
            inFlight = true;
            // Counted before it is sent: no answer, however it fails, can
            // keep the session alive past the limit.
            sent += 1;
            const last = sent >= maxPolls;
            try {
                const reply = await load();
                if (finished) return false;
                if (reply) {
                    const { httpStatus, body } = reply;
                    // Refused for good: not signed in, not the author, no such
                    // post, bad id. Asking again cannot change the answer.
                    if (httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429) {
                        return finish({ status: null, progress: 0, outputUrl: null });
                    }
                    if (httpStatus >= 200 && httpStatus < 300) {
                        const job = body?.success ? body.job : null;
                        // No job: this video needs no processing.
                        if (!job) return finish({ status: null, progress: 0, outputUrl: null });
                        const update = {
                            status: job.status,
                            progress: job.progress || 0,
                            outputUrl: job.status === TRANSCODE_JOB.completed ? job.output_url || null : null,
                        };
                        // Anything that is not "still working" is final,
                        // including a word this client has never seen.
                        if (!isTranscodeWorking(job.status)) return finish(update);
                        onUpdate(update);
                    }
                    // 429 and 5xx: the server may answer later; this poll is
                    // already counted, so the limit still ends the session.
                }
            } catch {
                // Network failure: same as a 5xx.
            } finally {
                inFlight = false;
            }
            if (last) finished = true;
            return !finished;
        },
    };
}
