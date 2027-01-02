# A Home Game Page Links Only To Rooms That Exist

**Seen.** The live SEO contract was red after every release on January 2: home game pages for McKinney, Dell Rapids and South Carolina linked to "Live Poker Rooms In ..." pages that answer 404, because no poker room is listed there.

**Why it broke.** The link was built from the town's own name. The same mistake was fixed on the series pages on November 28, and only there.

**Now.** `pokerRoomsPathFor()` (`src/lib/poker-near-me/locationPages.js`) is the one place that answers it: the address when the page has rooms, nothing when it does not. Series, state home game and town home game pages all ask it. The law runs the rule on real cases and refuses a home game page that builds the address itself.

**Also.** The Poker Near Me live check counted a failed request by Reddit's advertising pixel as "the page crashed". Nothing a player sees had stopped; it is no longer counted.
