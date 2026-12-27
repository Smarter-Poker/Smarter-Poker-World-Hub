# The welcome-back page loads no Node crypto (2026-12-25)

The training arena stopped downloading the browser copy of Node's crypto today
(alert 456001). Reading every live chunk afterwards showed one page still did:
`/promo/welcome-back`, because it took three small helpers from
`welcomeBackOffer.mjs`, which signs tokens on the server. The page policy
refused that code's `Function()` call on every visit.

The three helpers now live in `welcomeBackLink.mjs`, which imports nothing. The
offer, its token and its checks are unchanged. The law
`a-csp-spike-is-ours-to-fix` walks what this page loads and fails if a Node
module comes back.
