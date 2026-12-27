# Micro Task offer intelligence (2026-12-27)

Payment rules are unchanged: $1 = 100 Diamonds, a single reward of 5,000
Diamonds or more stays on the 7-day hold, screen-out consolation stays
capped at 500 a day, and the Player Survey still pays 1,000 Diamonds.
No postback is invented, replayed or deduped off.

## What shipped

- Each offer records view, click, start and credit. The owner funnel
  shows those four counts per offer. Auto-pull uses first-party drop-off
  and missing-credit rates after a minimum sample.
- Displayed time and success still use measured data when the sample is
  large enough, otherwise the partner figure labeled `Partner:`.
- Postback health now also judges credit latency against each partner's
  own baseline, and alerts when credits slow or stop.
- The default feed order is the quality score: credit rate, credit
  speed, complaints and drop-off. The 4-star / 80% catalog rules stay.
- After a credit the player can send thumbs up or thumbs down. Eight
  votes with half or more down hide the offer.
- When the same store listing is on two networks, the feed keeps the
  copy that pays more and credits more reliably. Title-only matches stay
  separate. A rejected listing is never chosen.
- The daily Micro Task sync checks each live partner's postback path,
  feed load, and Diamond ledger balance, and alerts only on problems.

## Production install

`fn_micro_task_offer_funnel` and the `view` activity event were installed
as version `20261227173629`, name `micro_task_offer_intelligence`. The
same SQL bytes live in
`supabase/migrations/20261227174000_micro_task_offer_intelligence.sql`.
