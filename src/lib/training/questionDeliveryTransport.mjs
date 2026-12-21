// Browser-side fetching of Training question packs (batch-preload and
// reissue-questions), with the same refusal rule answers already follow.
//
// TRAINING-REQUEST-CAPS-2 (2026-12-21) root cause: both loops in
// useGTOTrainer.js treated a refusal (429) like a server error and sent again
// 250 ms and 500 ms later. The limiter's window is 60 seconds and it counts
// refused requests, so both repeats were certain to be refused and each used
// up more of the allowance. The December 20 sweep moved answer recording to
// sendAnswerRecording and left these two loops as they were.
//
// Both now go through that one sender: a refusal closes the route's gate for
// the time the server names, is waited out once, and the request is sent
// again only after it; a server error keeps the short 250 ms / 500 ms tries.

import { createThrottleGate } from '../retryAfter.mjs';
import { sendAnswerRecording } from './answerRecordingTransport.mjs';

// One gate per route, shared by every trainer on the page (Multi-Table runs
// several against the same counter), so a refusal on one holds back the rest.
export const questionPreloadGate = createThrottleGate();
export const questionReissueGate = createThrottleGate();

/**
 * `send` performs the request and must be safe to repeat. It may throw to
 * stop (for example when the Training session changed during a wait); that
 * error is passed on and nothing more is sent.
 */
export function sendQuestionPreload(send, options = {}) {
    return sendAnswerRecording(send, { gate: questionPreloadGate, ...options, retryNetworkErrors: false });
}

export function sendQuestionReissue(send, options = {}) {
    return sendAnswerRecording(send, { gate: questionReissueGate, ...options, retryNetworkErrors: false });
}
