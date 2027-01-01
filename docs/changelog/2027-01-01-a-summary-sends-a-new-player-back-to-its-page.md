# Signing up from a page brings the player back to it

Under most World Hub pages is a "Create Free Account" button that should return the new player to the page they were on.
For 49 of them the return address was a 404: eleven Trivia pages, 18 calculators, the Learn guides, the room guides and
the research pages.

**Cause.** The address was built from the summary's short name. `trivia-endless` became `/hub/trivia-endless`; the page is
`/hub/trivia/endless`. A test checked that the function existed, not where it led.

**Fix.** The address is the route the page's own search data names, and the calculator, learn, research and room guide
names follow their real sections.

The bar above the button also read "Save About Cash Game Trivia Rooms & Get Tonight's Guarantee Alerts" on pages that list
no room. Only room pages offer that now; practice pages offer to save progress.

**Prevention.** `__tests__/a-summary-sends-a-new-player-back-to-its-page.law.test.mjs` resolves the address of every summary
against the real pages.
