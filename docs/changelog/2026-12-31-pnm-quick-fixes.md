# Poker Near Me: One Row, House Colours, Full Size Controls, Honest Numbers

- **Search area.** "Change Area" and the ZIP code were two stacked boxes. They are one row.
- **Map.** A place with no logo (a home game) was drawn as a 140px name plate over the pins
  around it, and ignored the rule that hides names when zoomed out. It is now a pin.
- **Filters.** Drop-downs were 20 to 30px tall because an iPhone draws its own menu and
  ignores min-height. We draw them now, so the whole 44px frame can be tapped.
- **Tabs and cards.** The five tabs share the row equally; Explore icons clear the text.
- **Colour.** The casino had gold windows and green plants, and about 390 greens were
  scattered through the code. All are blue or steel. `scripts/art/house-colour.py` does the
  conversion and a test refuses new ones.
- **Numbers.** "800+ weekly tournaments" was a November count. The site now says 1,800+
  (2,019 read on 2026-12-31, less a tenth), and the daily contract check fails if the
  database ever holds fewer. Two invented fallbacks on the weekend page are gone.
- **Weight.** 32 KB of styles for a search bar and menu that no longer exist are deleted,
  with the tests that were still guarding them.

Guard: `__tests__/pnm-quick-fixes-stay-fixed.law.test.mjs`.
