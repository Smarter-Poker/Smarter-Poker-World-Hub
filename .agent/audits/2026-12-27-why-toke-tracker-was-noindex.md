# Why /hub/toke-tracker Was Noindex And Undiscoverable

Date: 2026-12-27

## What crawlers saw

`https://smarter.poker/hub/toke-tracker` returned HTTP 200 with `noindex`, no H1, and about eight words of crawlable text. The marketing page `/features/poker-dealer-toke-tracker` was indexable. The hub URL itself was not in `sitemap.xml`.

## Root cause

The hub route is a signed-in dealer workspace. On 2026-09-18 the SEO head was hoisted above the loading guard so the page at least named itself. The same change then marked the route `noindex`, because the remaining server HTML was still an empty shell: the destination cards and totals render only after a session exists. A named page that asked not to be indexed was treated as the honest description of that shell.

That decision left the public product URL undiscoverable. Search engines and AI crawlers that landed on `/hub/toke-tracker` were told not to index it, and the sitemap never offered the URL. The feature lander could rank, but the URL dealers actually open could not.

## What changed

Logged-out visitors and crawlers now get a public landing with a title, meta description, one H1, crawlable feature copy, a canonical URL, SoftwareApplication JSON-LD, and a sitemap entry. Signed-in dealers still open the existing workspace. Shift, analytics, vault and venue pages stay `noindex`.

## Guard

`__tests__/the-sitemap-lists-only-pages-worth-indexing.law.test.mjs` now fails if a sitemap page declares unconditional `noindex` (including a bare `noindex` prop, which the earlier check missed), if a public `/hub/` sitemap URL is missing from either sitemap list, or if `/hub/toke-tracker` drops out of the sitemap.
