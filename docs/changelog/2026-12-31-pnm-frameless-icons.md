# Every Bulky Icon Is Replaced

Dan: "Every single bulky icon needs to be fully replaced with a new Smarter.Poker
design icon."

The old set put a small symbol inside a heavy hexagon, box or ring of gunmetal. All 24
are replaced across Poker Near Me, home games, tours, series, room pages, the calendar
and the menu. In the new set the symbol is the icon, with no frame. Eleven are the
approved chrome and cobalt artwork the Nearby page already uses; the plain controls,
such as close, back and menu, are new. Together they are under 200 KB; the old ones were 4 MB.

The square framed tiles in Home Games had the same look and are replaced too. The Daily,
Tours, Series and Calendar choices were four stacked boxes and are now one slim row. On
a phone the Explore page drops its six boxes, because the cards below them open the same
six tools.

The old art, its master sheets and its crop script are deleted. The new icons are drawn
by `scripts/art/render-smarterdesign-icons.mjs`, so another one can be added in the same
style. The style check now refuses the old art.
Guard: `__tests__/pnm-pictures-are-sized-for-a-phone.law.test.mjs`.
