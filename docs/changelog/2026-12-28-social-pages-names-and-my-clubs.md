# Social Pages Says What Each Page Is, And My Clubs Has One Address (2026-12-28)

Issues 1608 and 1587.

- A home game's badge read "Home_game". Clubs, most of the pages there are, had no filter.
  An owner was asked to follow their own page. The Poker Rooms chip compared "poker room"
  with the stored "poker_room" and found nothing. The names and filters now live in
  `src/lib/social/pageTypes.mjs` and no list repeats them.
- The list could end early: test clubs are hidden after a batch is read, and a short batch was
  taken for the last one. `/api/social/pages` now says where the next batch starts (`next_offset`).
- `pages/hub/my-clubs.js` was a page file whose only job was a redirect. It is one line in
  `next.config.js` now, the menu, footer and Home Games dashboard open Social Pages Managed
  directly, and the second menu row called My Clubs, which opened the Poker Arena lobby, is
  called Poker Arena Lobby.

Pinned by `__tests__/social-pages-says-what-each-page-is.law.test.mjs` and
`__tests__/the-footer-gate-tests-a-world-that-exists.law.test.mjs`.
