# Earn Diamonds offer pictures were refused by our own page policy

No alert row yet: found on 2026-12-23 while reading `CspViolationSpike` 463152. No shape had reached five visitors on
three pages, so the detector had not fired.

## Measured (PokerIQ-Production `smarter_private.csp_violation_shapes`, enforced `img-src`, read 11:10 UTC)

| blocked host | total | first seen |
| --- | --- | --- |
| `api.lootably.com` | 47 | 08:14:33 |
| `cdn.trkoffer.org` | 9 | 08:14:33 |
| `cdn.admantum.com` | 6 | 09:33:13 |
| `cdndn.s3.us-west-1.amazonaws.com` | 4 | 08:14:33 |

Production logs from 11:04 to 11:07 UTC also show `static.mylead.global`, all on
`/hub/club-arena/clubs/kings-club/promotions`.

## Cause

`/api/offerwall/feed` passed on each partner's own picture address. The hub's card draws our art and ignores that field
(#4601), but Club Arena's `MicroTaskCard` draws `offer.image`. The hosts are chosen by partners, so a list cannot keep up.

## Fix

The feed sets `image` with `microTaskArtSrc`, the art the hub card already uses.

## Proof

`offerwall-feed-aggregator.test.mjs` (build-safety-gate) drives the real feed with partner pictures from three refused
hosts. It fails on the old feed and passes on the new one. It also checks each picture file exists and that the page
policy allows it. `CspViolationSpike` stays the detector and carries `target_task_id`.

Not tested: a real Kings Club Promotions page in a browser.
