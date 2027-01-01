# A city with no public game has no footer to check

From about 17:40Z on January 1 the browser check `Browser: footer routes and geometry` failed on every World Hub pull
request that runs it, so none of them could merge (#5277 and #5444 were the first).

**Cause.** The check opened a fixed page, the home games of Oak Lawn, Illinois. That page exists only while the city has a
public home game. The last public home game was unlisted, the public directory answered with none, and the page
correctly became a 404 without a footer.

**Change.** The check asks the public directory for a city that has a game now and opens that one. When there is none, it
requires the page to be a 404 without a footer. If the directory cannot answer, the check fails and says so.
`e2e/global-footer-visual.spec.ts` only; no page changed.

**What stops it coming back.** The sample follows the live listing, so a host who hides a game cannot fail the check.
