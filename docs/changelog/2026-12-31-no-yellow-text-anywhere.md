# No yellow text anywhere on World Hub (2026-12-31)

The owner: "change all yellow font to another color" and "we don't use yellow anywhere on smarter.poker".

About 190 files typed their own gold or amber for text. Each text colour, and the badge fill and border that
belongs to it, was changed by meaning: problems and warnings red, waiting and emphasis ice blue (cobalt on
light pages), plain values white or silver. States that were different stay different. Shared palettes
(Training tokens, the Marketplace world, table themes, the staff console) were changed at their source.

Left alone: playing chips, the dealer button, gold table rails, sticker and confetti artwork, the
colour-blind chart palette and stored player-note colours. None of them is text.

Why it broke: the design rule was written down and nothing read colours. `__tests__/no-yellow-text-anywhere.law.test.mjs`
now reads every source file; the invoice and Messenger law uses the same scanner.
