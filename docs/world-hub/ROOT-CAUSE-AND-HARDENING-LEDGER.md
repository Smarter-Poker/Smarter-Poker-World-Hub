# World Hub: root-cause and hardening ledger

Read this before changing the Hub home, its grid, the search directory,
What's This? or the strips above the recent row. Add an entry for every fix:
what people saw, why it broke, the fix, and the guard that fails if it comes
back. Include this file in handoffs.

## 2026-12-22: flat boxes, hidden categories, a grey Send and a stuck check

Owner approved the before and after screenshots of the first round (#4576).

| # | What people saw | Why, and how it got in | Fix | Guard |
|---|---|---|---|---|
| 1 | Flat hairline boxes beside chrome-framed search and result rows: Close, categories, How Do I, panels, arrows, view switch, What's This?, Your Games, game night, loading plates | #4499 drew its own borders for everything except the search field and result rows. #4508 and #4525 copied those borders into new files. The only design test covered the search bar and Explore All. | Every surface uses the approved art in `public/images/smarterdesign/` | `hub-polish.test.mjs` reads every stylesheet in `src/world`, including new ones, and refuses a solid border or a rounded box outside a short list of round things and pictures |
| 2 | On a computer the last categories ran off the right edge | The row was built for a thumb: it scrolls sideways with its scrollbar hidden, which a mouse cannot do. Nothing measured it on a wide screen. | It wraps from 700px wide when there is height for it, and stays one swipeable row on a phone held sideways | `worldHubLayoutBrowser.mjs` measures it at 1440, 1024, 768 and 844x390 |
| 3 | Send on a failed search looked like a plain button and sat out of line with its box | #4499 styled `.none button`. #4525 later put a form with its own styles inside `.none`, and the older rule won. | The rule reaches only its own buttons: `.none > button` | The browser check reads Send's fill and position |
| 4 | The browser check stopped at What's This? on some runs, on unchanged code too | The key and tap listeners were added after the first paint, and the check pressed Escape at once. The page then stayed in explaining mode. | The listeners start before the first paint (`useLayoutEffect`) | `hub-polish.test.mjs` pins it. The browser check cannot reproduce the old timing every time, so it is not the guard. |
| 5 | Stronger Contrast could lose its white edge | A `border-image` paints over `border-color` | Contrast rules switch the art off | `hub-polish.test.mjs` requires `border-image: none` on every contrast border |

Every guard was run against the old behavior and failed there.

## Rules that follow

- Use `chrome-row` for a control or row, `chrome-readout` for a field, and
  `chrome-active-v2` for the chosen or main control. The search row and Explore
  All never use `chrome-active` (owner, 2026-12-22).
- Paint the fill with `padding-box`, so it never shows outside the rim.
- A class that styles `button` inside a container also styles every component
  put there later. Use `>`.

## 2026-12-27 Saved places

Room pins preferred profile photos over logos. The cache shortened names and
the card clamped them to two lines. Pinning and refreshing now prefer local
venue plates and logos, and the complete label wraps below the picture.
The room pin test in hub-shortcuts.test.mjs covers refresh and long names.

A 320px browser check showed that a fixed ratio still capped the card with a
long name. HubPlaceCard now uses the rail width to set a minimum height so
additional lines extend the frame. The same test guards this sizing rule.

## 2026-12-27 Equal saved place cards

The minimum height above let long names enlarge individual pins. A character
count could not predict glyph widths, so Championship broke across two lines.
The row now gives every item the same 2:3 box. Each saved place borrows only
the steel and cyan edge of Social Media's approved artwork. A fitted heading
uses whole words above the logo, with room below for a short detail or activity.
The complete name remains on the link and in the editor. hub-shortcuts.test.mjs
guards the frame and size. world-hub-recent-cards.test.mjs renders the actual
place card for both reported venues, a long word, activity and removal.

## 2026-12-28 Recently Visited frames

Shrinking the printed highlights to thumbnail size left dark breaks in the
edges. Saved places stretched the same highlights from a full-size illustration.
The row now draws one fixed-width chrome frame over each button or link.
The room pin test in hub-shortcuts.test.mjs checks the shared frame and
rejects borders cut from card artwork.

Production Matte Silver compiled the frame with a 10px corner while the
picture clipped at 4px. Both now share the same radius and the frame keeps
its inward stroke on focus. matte-silver.test.mjs compiles the real rail
stylesheet and checks both curves.

## 2026-12-28 One opening per sign-in

A login could play the spade film twice. The Hub deleted the login button's
playback flag during render, leaving no account record for the welcome screen.
When the Hub played the film itself, a redirect could also interrupt it and
start it over. Continuing a valid session could signal a new login.

The Hub now saves the account marker before consuming a completed sign-in.
The welcome redirect waits for active playback, and a Hub that mounts after
the redirect has started leaves playback to the welcome screen. Continuing an
existing session only navigates. The spade boom law, cinematic intro playback
and login painted auth state tests cover these paths.

## 2026-12-29 Club activity

The strip abbreviated shared tables and empty seats to Union and Open. Its
Free Buy came from the last played club even when another club was pinned.
The games route now checks membership, defaults to KINGS CLUB when joined,
counts distinct cash games and seated players, and reads the next public
scheduled tournament for each displayed club. The Hub games and shortcuts
tests cover club selection, totals and event links. worldHubLayoutBrowser
checks both labels and clipping on phones and desktops.

## 2026-12-29 Club switch races

The hook keyed results by account alone and used a millisecond timestamp as
a request identifier. A changed pin could reuse an old answer while loading,
and two refreshes within one millisecond could finish in reverse order.
Results now match the account and both club parameters. A sequence number
orders reads independently of the refresh clock. hub-my-games.test.mjs
exercises switching pins and accounts and completing an older response last.
