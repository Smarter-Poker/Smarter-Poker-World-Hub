# Every Bulky Icon Is Replaced

Dan: "Every single bulky icon needs to be fully replaced with a new Smarter.Poker
design icon."

The old set put a small symbol inside a heavy hexagon, box or ring of gunmetal. All 24
are replaced across Poker Near Me, home games, tours, series, room pages, the calendar
and the menu. In the new set the symbol is the icon, with no frame. Eleven are the
approved chrome and cobalt artwork the Nearby page already uses; the other
thirteen, such as the map pin, close, back and menu, are new. Together they are under 200 KB; the old ones were 4 MB.

The square framed tiles in Home Games had the same look and are replaced too. The Daily,
Tours, Series and Calendar choices were four stacked boxes and are now one slim row. On
a phone the Explore page drops its six boxes, because the cards below them open the same
six tools.

The old art, its master sheets and its crop script are deleted. 
The thirteen were first flat vector drawings. Dan called them "generic and not dynamic
premium icons", and he was right beside the approved art. They are now modelled in 3D,
in polished steel with domed cobalt under studio light, by
`scripts/art/render-smarterdesign-icons.py`, so another can be added in the same style. The style check now refuses the old art.
Guard: `__tests__/pnm-pictures-are-sized-for-a-phone.law.test.mjs`.

The set lives in `public/images/smarterdesign/icons-v2/`. Pictures are cached for 30 days,
so the 3D set would not have reached anyone who had seen the flat one at the old address.
