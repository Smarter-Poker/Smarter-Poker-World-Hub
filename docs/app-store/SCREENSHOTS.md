# Screenshot Generation For App Review

Capture production pages. Do not screenshot localhost.

## Required frames

Use a phone viewport first (375 x 812), then a desktop viewport (1280 x 800).

1. Privacy Policy: https://smarter.poker/privacy
   Show the App Review section covering Diamonds, offers, country and device,
   native app, tracking, and deletion.
2. Diamonds: https://smarter.poker/diamonds
   Show No Cash Value and 100 Diamonds Equal $1.00.
3. Diamonds Terms: https://smarter.poker/diamonds-terms
4. Offerwall Disclosure: https://smarter.poker/offerwall-disclosure
5. Earn Diamonds on the website: https://smarter.poker/hub/smarter-rewards
   Signed-in list. Do not start a paid offer for a screenshot.
6. Native store-safe list, if a native build is available: surveys and
   Smarter.Poker tasks only. Game-install offers must be absent.

## How to capture

1. Open the production URL in a private window.
2. Set the viewport. Do not use a full-page capture for a fixed footer.
3. Save PNG files named `privacy-phone.png`, `diamonds-phone.png`,
   `offerwall-disclosure-phone.png`, `earn-diamonds-phone.png`.
4. Record the production commit from https://smarter.poker/api/health
   beside the files.

## What not to capture

- A purchase, deposit, or card form
- A rejected campaign
- A personal or owner account
- Localhost or a preview URL presented as production

## Real-device kit screenshots

The designated test account checklist is evidence only after a real phone
saves a result. A screenshot of the checklist with Certification Off is the
honest state until that happens.
