# A city has one address

Live SEO Contract failed after every deployment from the evening of December 24
because of one link. The venue page for a room in St. Petersburg linked its city
as `/hub/poker-near-me/in/fl/st.-petersburg`, which redirects to
`/st-petersburg`.

**Why it broke.** The city page checks its own address with `cityTitleToSlug`.
The venue page built the same address by hand, twice (breadcrumb and structured
data), and kept dots and apostrophes. The markdown copy of the venue page had a
third version, which turned O'Fallon into `o-fallon` instead of `ofallon`.
`gsc-series5-phase6.test.mjs` pinned the hand-written version word for word, so
it protected the fault.

**Fix.** All three call `cityTitleToSlug`. Pinned by
`__tests__/a-city-has-one-address.law.test.mjs`.
