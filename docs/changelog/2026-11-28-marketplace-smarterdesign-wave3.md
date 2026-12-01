# 2026-11-28 Marketplace #SMARTERDESIGN Wave 3

Follow-up to wave 2 (#3285, #3295): the last Marketplace popup, a hidden-popup bug, the wallet art crop, and the tooling that keeps store art and screenshots honest.

## Cap-Hit popup (`src/components/diamonds/CapHitPopup.jsx`)

- **Bug fixed:** the popup sat at z-index 60 and the Diamond Wallet that opens it sits at 89-90, so it rendered behind the wallet. A player whose send hit the daily cap saw the send fail with no explanation. It now sits at 100, and a test keeps it above the wallet.
- Rebuilt on the #SMARTERDESIGN materials as a CSS module: one chrome-readout panel on the navy gradient, the daily meter in a chrome-stat well with a cobalt fill (was amber to red), one cobalt chrome-active "Got It" button (48px), square corners, white / silver / ice / cyan text at 12px or more, no hover. The amber title and Tailwind glass card are gone.
- The meter is a real `role="meter"` and its counts read "5,000 / 5,000".
- Same behaviour: Escape and the backdrop close it, focus lands on the button. It also serves Live Diamond Gifts.

## Diamond Wallet art

- The caption strip that hides the raster's baked-in "For 30 Days" line started at 87.4% and cut the bottom of the painted Buy Now / Send plate. Measured on the 796x1024 raster, the plate ends at 90.2% and the baked line starts at 92.8%; the strip now starts at 91%. A test pins it between the two.

## Store header art stays in step with its script

- `scripts/art/derive-store-headers.py` now writes `scripts/art/store-headers.manifest.json`: hashes of the script, the 16 masters and the 24 outputs.
- `__tests__/store-header-art-manifest.test.mjs` fails when any of them changes without a re-derive, or when a `store-*` header image exists outside the manifest. That is how #3285 once shipped an older Diamonds seal.
- The Diamonds seal and Rewards phone scene were re-encoded by the derive run that wrote the manifest (same pixels within encoder noise).

## Render harness (`scripts/render-marketplace/`)

- **Fonts:** where `fonts.gstatic.com` is blocked, `next/font` silently fell back to system fonts and every sheet showed the wrong typeface. `run.sh` now fails such a group ("FONTS FELL BACK"). `fonts.mjs` builds a local font cache on a machine that can reach Google Fonts, and `RENDER_FONT_CACHE=<dir>` makes the renders use it.
- Full-page shots hide bars pinned to the bottom of the viewport, which used to land in the middle of the sheet.
- VIP Compare, Manage and Gift wait for the VIP masthead instead of a text match that never resolved.
- New state `wallet-cap-hit` drives the wallet send flow into a daily-cap refusal to render the popup.

## Considered and not done

- **A separate small seal for the package cards:** the cards reuse the header seal the store page already downloads, so a second file would add a download, not save one.
- **AVIF header scenes:** 34% smaller in total, but about 5 KB per page, and the store preloads its scene as WebP, so an AVIF `<picture>` source would make browsers fetch both formats.
