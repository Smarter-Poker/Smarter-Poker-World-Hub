# Each CSP Spike Has Its Cause (2026-12-25)

| Refusal | Cause | What changed |
|---|---|---|
| `eval` on training arena pages | The arena imported card helpers from `poker-engine/Deck.js`, which needs Node's crypto to shuffle. The page downloaded the browser copy of crypto, and its util part calls `Function()`. | The helpers are in `poker-engine/cards.js`, which needs nothing. `Deck.js` still shuffles with crypto on the server. |
| `properties` on sign-up pages | The Facebook app on Android asks for its own `properties:` address from inside each page it opens. All 50 refusals logged since the browser was recorded came from it. | Still refused, logged and counted, under the name `visitors-app:properties`. The same name from any other browser still raises the alert. |
| `inline` with script `about` | Something in the visitor's browser adds it. All six logged on 2026-12-25 came from Chrome on Windows. The add-on is not identified. | Nothing. The alert stays as it is. |

`push-health` also stops reporting a failed read as `[object Object]` (alerts 283044 and 288761).

`__tests__/a-csp-spike-is-ours-to-fix.law.test.mjs` walks everything the arena loads and fails on a Node
module that calls `Function()`.
