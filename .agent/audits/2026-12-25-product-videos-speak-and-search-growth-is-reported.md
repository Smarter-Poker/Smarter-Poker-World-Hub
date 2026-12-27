# Product Videos Speak, And Search Growth Is Reported Every Month

Closes two items the December 23 SEO work left open.

| What was open | Why | Fixed by | What fails if it returns |
| --- | --- | --- | --- |
| The three product videos had no sound | The voice model could not be downloaded in the session that made them, so they shipped silent with `narrated: false` | Recorded with the Academy's Kokoro voice (`narrate.py`, then `render.mjs --sound`). The picture was copied, not drawn again. `revision` is 2 so browsers fetch the new files. | `every film speaks` in `product-videos-are-real-and-wired.law.test.mjs` |
| Nobody would be told whether the SEO work paid off | The monthly check depended on somebody asking for it | `searchGrowth.mjs` adds a card to the digest sent on the first of each month, on the digest's existing run | `search-growth-is-reported-every-month.law.test.mjs` |

The voice stopped at the dot in "Smarter.Poker", so `narrate.py` speaks it as two words. Captions keep the name as written. The finished tracks were transcribed back by a separate speech model and matched the script.

The card holds counts only. It does not hold Google ranking positions, which only Search Console has.
The first card, on January 1, compares the total with the 30 days before. By source it has nothing to compare until February 1.

Setup note: `kokoro==0.9.4` needs `torch==2.7.1`. Newer torch no longer has `torch.jit.script`.
