# An Upswing story is asked for honestly

Alert 464113 (NewsStoriesNotOpening, 4:00 AM Central, December 26): the newest Upswing Poker story showed "Article
Unavailable" in the in-app reader, while the same page opened normally in a browser.

**Why.** The reader's server asked for the page as if it were Chrome arriving from Google. Upswing's firewall answers
that with 403 and answers the same request with the page when the server gives its own name (measured on the story and
on the home page). Pictures from Upswing had already been changed to ask honestly; the page request had not, and a
test pinned the disguise in place.

**Fix.** Requests to `https://upswingpoker.com` say `SmarterPokerReader/1.0`. Other publishers are unchanged.

**Stays fixed.** `__tests__/the-proxy-checks-every-redirect-hop.test.mjs` runs the real handler and refuses a browser
disguise on an Upswing page. The workers news check keeps opening each publisher's newest story as a reader does.
