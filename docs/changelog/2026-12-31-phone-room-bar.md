# 2026-12-31 - The Room Page's Phone Bar Is One Row Of Buttons

Seen in the iPhone browser engine on live room pages:

- Log Session was bare text beside four buttons. It is a Next Link, and a scoped
  style is never applied to one. The bar's styles are now global to its own names.
- The bar took two rows and an eighth of the screen. It is one row of equal buttons.
- When the footer slid away the bar stayed behind, floating over the page. It now
  takes the footer's place, unless the sign-up prompt is docked there.
- Search was drawn as a filled button in a different typeface. Search now matches
  Nearby, Map and Events; Explore stays the one filled button.

Pinned by `__tests__/pnm-phone-room-bar.law.test.mjs`.
