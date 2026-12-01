# Venue page length, SEO honesty, batched friend check-ins, utility well retired (2026-11-28)

Branch `work/venue2-20261128b`, from `origin/main` b398ad1e. Not pushed (World Hub swarm rule).

## 1. Venue page length (`pages/hub/venues/[id].js`)

Measured at 393x852 against `next dev` with the offline fixtures of
`e2e/pnm-smarterdesign-render.spec.ts` (`installPnmOffline`, signed out),
document `scrollHeight`:

| Venue (fixture)                  | Before | After | Saved |
| -------------------------------- | -----: | ----: | ----: |
| 1828 (flagged tournaments, none listed, short blurb) | 7,944 | 7,043 | 901 |
| 1823 (featured)                  |  8,205 | 7,391 | 814 |
| 1828 with a 700-character blurb  | ~8,258 (7,944 + 314 unfolded) | 7,133 | ~1,125 |

Section heights at 393px for 1828: Quick Facts 1,111 -> 359 (it included the
292px amenities matrix), venue header 512 -> 441, FAQ 345 -> 355 (the old
native `<details>` were already closed; the accordion is now real buttons).
The long blurb collapses from 381px to 67px with Read More (button 44px tall).

What changed:
- Deck description: `DeepRouteSignalDeck` gains opt-in `collapseDescription`;
  past 180 characters the text clamps to three lines with a real Read More /
  Read Less button (`aria-expanded`, `aria-controls`, 44px, chrome-row rim).
  Full text stays in the DOM. Other deep routes do not opt in.
- FAQ: accordion of `<button>` toggles, all closed on arrival, one open at a
  time; answers rendered with `hidden`, so they are in the server HTML. The
  FAQPage JSON-LD still comes from `buildVenuePaaQuestions`, the same builder.
- Quick Facts: one two-column `dl.info-grid.venue-facts` (Address full width,
  Phone, Website, Hours, Poker Tables, Tournaments, External Listing). No
  framed card per fact, no icon wells.
- Duplicates removed: amenities matrix (repeated hours, phone, tournaments,
  and claimed "Verified" for any phone, "Standard Hours" when none were on
  file, a daily/weekly schedule with nothing listed); Venue Type and Active
  Schedules facts (the deck's Room Type and Schedules readouts); the header's
  city line (deck Location + Address fact) and second Save button (deck
  Save); the deck's bare Player Rating number (header PlayerRatingDisplay
  keeps stars, count and trust score). "Save venue" -> "Save Venue".

Verified in the browser: Read More toggles and expands; opening FAQ 2 closes
FAQ 1; answers hidden/visible as expected.

## 2. SEO honesty

Root cause: `buildVenueFactKernel` (src/lib/poker-near-me/venueAeo.mjs) printed
"Daily poker tournaments are scheduled." whenever `has_tournaments` was true,
independent of the schedule the page lists, so /hub/venues/1828 claimed a
schedule above "No Current Tournament Schedule Is Available". The same module
called every venue "verified", answered "multiple tables" with no count and
padded unknown hours; the meta description ended with a fixed "Live games,
tournament schedule, hours, directions and player reviews." Now
`venueSeoFacts` derives listed tournament rows, hours, table count and
address from the record; the kernel, the PAA answers (and so the FAQPage
JSON-LD) and `buildVenueOfferSentence` (meta description) state only those.
The table question is omitted when unknown. Live games load client-side and
are never claimed in server copy.

## 3. Social Feed friend check-ins

`SocialLayer` made one `/api/poker/checkins?user_id=<friend>` request per
friend (up to 50). New `friend_ids=` mode: JWT required; UUIDs only, deduped,
at most 50 (longer refused); accepted friendships read in both directions
against the JWT identity for every id via `idBatches`; check-ins read only for
the caller and those friends; response `{ users: { id: { checkins } } }`,
100 per user, `since` honoured, venue names attached, `private, no-store`.
A non-friend id is absent (no 403 per id). Venue-name enrichment is shared and
batched, so `pages/api/poker/checkins.js` leaves the unbatched-in baseline.

## 4. Painted utility well

The 11 `painted-controls-v1/utility-well.webp` references in five PNM
stylesheets now draw the chrome well (chrome-row rim, #06111d face), sizes
unchanged (the location card mark's padding drops 3px to keep its image box).
CHECK 30 retired-chassis baseline is now empty.

## Not verified

- Live production (not pushed by rule).
- The map marker/cluster wells and the review dialog were not opened in a
  browser; they are CSS-only changes checked by the source tests and CHECK 30.
- Heights are against fixtures, not the live 1828 record.
