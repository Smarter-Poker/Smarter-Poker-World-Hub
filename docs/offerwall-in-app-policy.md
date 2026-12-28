# Offerwall in-app policy

Earn Diamonds shows a curated native list. Offers that require a purchase, deposit, wager, credit card, loan, insurance quote, or paid trial stay out of that list. Hosted iframes stay off until a provider can filter categories server-side.

## Store-safe mode (native app)

The website keeps the full reviewed feed. Inside a native app or its webview, `/api/offerwall/feed`, `/launch`, and `/start` keep surveys and first-party tasks and hide game-install and other store-install offers.

Detection is server-side and is an OR of:

- Origin or Referer `capacitor://localhost`, `https://localhost`, or `ionic://localhost`
- User-Agent containing `Capacitor`, `SmarterPokerApp`, or `ClubArenaApp`
- Header `X-Smarter-Native-App: 1`

A query, body, or cookie cannot turn store-safe mode off. Adding a native signal on the website only hides more.

Country and device targeting uses provider geo and device lists. The website hides a stated country or device the player cannot use. In store-safe mode, unknown country or device hides every partner offer. First-party tasks stay.

### Policy citations (read 2026-12-27)

- Apple App Review Guidelines, last updated October 16, 2026: https://developer.apple.com/app-store/review/guidelines/
  - **3.2.2(x):** "Apps must not force users to rate the app, review the app, download other apps, or other store-related actions in order to access functionality, content, or use of the app. Apps may otherwise incentivize users to take specific actions within apps (such as by completing a level or watching an ad)."
  - **3.1.5(v):** cryptocurrency apps may not offer currency for completing tasks such as downloading other apps.
  - **3.2.2(i):** an interface that displays third-party apps similar to the App Store is unacceptable.
  - **5.1.1:** privacy policy, consent before sharing personal data, and account deletion.
- Google Play Developer Program Policy, effective December 9, 2026: https://support.google.com/googleplay/android-developer/answer/18977446
  - **User Ratings, Reviews, and Installs:** developers must not manipulate placement, including "incentivizing users to install other apps as the app’s main functionality." Full page: https://support.google.com/googleplay/android-developer/answer/9898684
  - Rewarded ads the user opts into are a separate allowed case (Ads policy).
  - User Data: privacy policy, prominent disclosure, and account deletion.

## Navigation

The in-app navigation guard still applies to every offer click.

- A native offer click may open an in-app frame. Hosted partner walls stay hidden until they can be filtered.
- External navigation is allowed only to the app stores, and only for a credited app install: `apps.apple.com`, `itunes.apple.com`, `play.google.com`, `market://`, and `itms-apps://`.
- A task whose way leaves the sites our `frame-src` allows opens in its own browser tab (2026-12-25). A frame there is refused by the browser and shows an empty page. `/api/offerwall/launch` decides it from the one list in `src/lib/security/frameHosts.js` and answers `openIn: 'tab'` with `tabUrl`. Surveys always open in a tab: they move on to survey companies nobody can name ahead.
- The page opens `tabUrl` from a link the player presses (`target="_blank" rel="noopener noreferrer"`). An iPhone refuses a tab that a script opens after waiting for an answer.
- Every other external link or redirect our origin starts is blocked and the player is sent back to the wall.

The web iframe is cross-origin, so the parent page cannot rewrite a click or a popup that happens inside the provider wall. The iframe sandbox allows scripts, forms, and same-origin for the provider, and it does not allow top navigation or popups. `/api/offerwall/out?u=` is the same-origin exit for a navigation our origin starts. It redirects only to the store allowlist. Any other URL returns a blocked page with a link back to the wall.

`lib/offerwall/allowedExternal.ts` is the shared allowlist. The native app calls it from its webview `shouldStartLoad` or navigation handler before a URL is allowed to leave.

## Why these gaps existed

- Store-safe mode: Earn Diamonds was built for the website. Native CORS listed Club Arena API prefixes and never named `/api/offerwall/`. Nothing asked whether the caller was the store app, so a future native build would have shown the same install offers Apple 3.2.2(x) and Play's install rule reject.
- Survey matching: `buildSurveyTargetingParams` collected age and phone OS and passed them into `loadRegisteredOffers`, but no adapter read `surveyTargeting`. CPX documents gender, country, and zip; those answers sat unused. There was also no separate opt-in, so wiring the unused params later would have shared survey answers without a yes.
- Consent and terms: the Player Survey already asked for consent. Partner offers did not. Holds and reversals lived in settlement code and the terms page, not on the Earn Diamonds screen a player sees before the first offer.
- Export and deletion: Settings exported from the browser, which cannot read private survey answers. Account close soft-deletes Auth, so survey CASCADE never ran. `offerwall_player_profile` is ON DELETE NO ACTION.

Pinned by `__tests__/micro-tasks-store-privacy-consent.law.test.mjs`.
