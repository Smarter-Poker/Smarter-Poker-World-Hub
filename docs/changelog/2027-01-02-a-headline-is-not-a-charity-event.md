# A headline is not a charity event (January 2, 2027)

**What was wrong.** smarter.poker/charity showed 14 events of real charities that no charity had made.
The hourly lead harvester (`live-reminders?mode=growth-harvester`, :26) took titles, and often the
organization, from news headlines. All 14 carried the same invented figures: a $5,793 goal, a $100
buy-in, a $250 table sponsorship, 60 players. None had a date, and the page told Google one:
`startDate 2027-03-15`, with a $100 offer in stock. The pages invited people to reserve a seat.
Nobody signed up, pledged or was written to.

**Why.** `promoteVerifiedPublicEventsFromSocialLeads` published a listing for any harvested headline
with a city, and again whenever fewer than six were public. `calculateCharityPlan` and the page
defaults (5000 / 100 / 250) filled every empty figure, and `buildCharityEventJsonLd` turned an empty
date into the 15th of a guessed month. A test pinned that made-up date as correct.

**What changed.**
- The publisher is deleted, with its admin button and action. A headline stays a lead.
- `src/lib/growth/publicCharityListings.mjs` is the one rule for which charity events a person may
  see: the organizer's own. The page, directory, sitemap, event API, calendar, share image, flyer,
  embed, AI tools, table codes and TV clock all ask it. A harvested listing answers 404 at each.
- Nobody can reserve, sponsor or take over a harvested listing.
- A goal, buy-in or sponsorship nobody stated is left out. An event with no stated date gets no
  Google Event and no calendar file. No stated buy-in, no Offer.

**What keeps it so.** `__tests__/a-headline-is-not-a-charity-event.law.test.mjs`: every door is opened
with a harvested row and with an organizer's row, and no file may write a harvested listing, read
public events by its own rule, or print a default figure.

The database still holds the 17 rows. Hiding them there and the matching table rule are a separate
migration, not part of this change; nothing here depends on it.
