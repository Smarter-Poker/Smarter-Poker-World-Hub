# App Review Prep For Micro Tasks

This folder is the reviewer packet for Earn Diamonds. It does not certify a
real-phone run. Certification stays off until the designated test account
records real-device evidence.

## Public pages a reviewer can open without signing in

| Page | URL | What it states |
| --- | --- | --- |
| Privacy Policy | https://smarter.poker/privacy | Collection, sharing, deletion, native app, Diamonds, offers, country and device |
| Diamonds | https://smarter.poker/diamonds | No cash value, 100 Diamonds = $1.00 accounting, holds, Player Survey 1,000 |
| Diamonds Terms | https://smarter.poker/diamonds-terms | Holds, reversals, fraud, partner confirmation |
| Offerwall Disclosure | https://smarter.poker/offerwall-disclosure | What is listed, tracking, native-app hiding, restricted frame |

## App-store-safe mode

Inside a native app or its webview, `/api/offerwall/feed`, `/launch`, and
`/start` keep surveys and first-party tasks and hide game-install offers.

Unknown country or device hides partner offers in that mode. A query cannot
turn the mode off.

Policy citations live in [docs/offerwall-in-app-policy.md](../offerwall-in-app-policy.md).

## Payment rules that review copy must not change

- $1 = 100 Diamonds
- Single rewards of 5,000 or more wait 7 days
- Screen-out consolation is capped at 500 a day
- Credit only after the partner confirms
- Player Survey pays 1,000 Diamonds

## Real-device kit

Owner page: https://smarter.poker/admin/micro-task-device-test

Designated account: `micro-tasks-device@probe.smarter.poker`

The owner completes one no-spend free game offer and one survey on a real
phone. Simulated rows never certify. Do not mark either item certified until
that evidence exists.

## What this packet does not claim

Unit, integration, and simulated checks can pass while a real phone still
fails. This repository does not treat those checks as real-device proof.
