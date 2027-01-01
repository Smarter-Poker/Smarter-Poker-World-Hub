# A button does what it says

A sweep of the World Hub for broken wiring, from the code.

**Fixed**

- **A critical alert's push opened a page that never existed.** The backup push sent to the owner during an outage
  pointed at `/admin/reliability`, a 404 since it was written. It opens Messenger now, where the same alert is sent.
- **Message, Video and Call on every social page did nothing.** Each tap showed a green "coming soon!" success notice.
  A page has no inbox, and its owner is kept private on purpose, so the three buttons are gone. Players still message and
  call each other from a profile or a chat.
- Two links in a lobby screen that is no longer shown (`PremiumHub`) named pages that do not exist.

**Cause.** The link check before merge read only links drawn on a page. It never read a `router.push`, a push notice's
`url` or a server answer's `link`, so the push address was never looked at.

**Prevention.** The same check now reads those too (about 380 more addresses, no new job). A test refuses a "coming
soon" success notice.

**Looked at and sound.** 2,398 `/api` addresses in the browser code all reach a route. No live button has an empty
handler: the two empty ones are a street card that is already open and a Reel whose taps its player handles.

**Left as it is.** `src/components/radar/CommandBar.jsx` answers every place search with Austin, Texas. No page shows it.
The Coming Soon labels on rewards and merchandise are real statuses and stay.
