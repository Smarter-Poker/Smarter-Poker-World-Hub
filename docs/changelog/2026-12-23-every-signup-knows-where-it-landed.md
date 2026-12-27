# Every signup knows where it landed (2026-12-23)

The first-landing recorder kept a page only when it was on a short list or the link was tagged, and dropped the home page on read. Signups that began on a typed address, `/freerolls`, `/guides`, `/club-commander` or a hub page had no landing page, so no page could be credited.

Every first visit is now recorded. Private paths still keep only their first segment, so invite codes and usernames are never stored. A public page seen later replaces the home page once. The operator signup page reads the same list, so it needs no change.

Guard: `__tests__/every-signup-knows-where-it-landed.law.test.mjs` (fails on the old recorder).
