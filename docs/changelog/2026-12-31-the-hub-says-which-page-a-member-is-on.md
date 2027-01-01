# The World Hub says which page a signed-in member is on

Dan, 2026-12-31, Club Arena Player Management: "for the guys that are just
online ... where they are at, like what World Hub page are they on".

Beside the presence heartbeat, the World Hub now reports a plain area and page
label chosen from the route (`src/lib/presenceLocation.mjs`, hook
`usePresenceLocation` in `src/hooks/usePresenceHeartbeat.js`, mounted once in
`pages/_app.js`; the rules load on demand) through
`fn_report_presence_location`, the writer Club Arena's migration
20261231191743 defines. Nothing a person typed and no address is sent. A device
with Messenger Active Status off reports nothing. Club Arena's reader decides
who sees it (the club's owner the whole club, everyone else their own
downline), on the Player Management card's "Currently Viewing" strip.

A report that fails (the writer not installed yet, a dropped link) changes
nothing a person sees: they read "Online" with no strip.

Proof: `__tests__/presence-location.test.mjs`.
