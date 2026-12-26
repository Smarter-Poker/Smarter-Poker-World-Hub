# The footer test scrolls real content (2026-12-26)

`Browser: footer position` failed three times in a row on #4841, which touched no footer code, then passed.

**Cause.** The test made pages tall with `min-height: 400vh`. When the Video Library header collapses during a scroll, the browser moves the scroll about 44px to keep its place. The footer ignores that move because the document shrinks by the same amount. With CI's short catalog the minimum height kept the document from shrinking, so the move read as the reader scrolling up and the footer came back. Its limit is 24px, so whether it failed depended on where the frames fell.

**Fix.** `makePageTall` adds a real block below the content, so the document height always follows the content. Reproduced against the live page with a short catalog: the old setup failed or landed on the limit, the new one held in 5 of 5 runs.

**Guard.** `the-footer-gate-tests-a-world-that-exists` requires every tall page in that file to use the helper. The footer itself was correct and is unchanged.
