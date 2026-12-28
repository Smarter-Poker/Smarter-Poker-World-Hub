# Reduced motion is known at once

The Personal Assistant browser check died now and then with "Target crashed", always as Hand Replay opened. Repeated on the
build it had died on, on GitHub's machines: 12 crashes in 680 openings, all at one instruction of the drawing thread of the
WebKit that Playwright ships for Linux. None in 240 openings with animations off; removing the blur or the layer hints
changed nothing.

The check asks for reduced motion, so there should have been no animation. The page asked the browser too late: its hook
answered "no" on the first render and corrected itself on the next, so every window started its full animation and dropped
it half way. People who ask for less motion saw that too. The hook existed five times.

There is one now, `src/hooks/usePrefersReducedMotion.js`, right on the first render. The windows of the Personal Assistant
start no animation at all when none is wanted. The fixture no longer calls the browser's "ResizeObserver loop" notice an
error: it only says a size is answered one frame later, and appeared on a busy machine.

Guard: `__tests__/reduced-motion-is-known-at-once.law.test.mjs`.
