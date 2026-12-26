# New Player Path Audit (2026-12-25)

Every sign-in door, the opening, the tutorial, the cards, phone verification, the
reward, the World Hub handoff, the counts and the live check. What was wrong, why,
and what stops it coming back.

| What A Player Met | Why | Guard |
| --- | --- | --- |
| One phone could verify two accounts (0 had) | Rules of thumb wrote the number; the guard accepted any spelling libphonenumber could read | `one-phone-has-one-spelling` tries every country with every prefix |
| Italian 391 to 393, Hungarian 06 and pasted numbers were refused | The same rules read 39 as the country code | same |
| A pasted +33 number was texted, then the right code was refused | The page rebuilt the number from its digits to check the code | the page checks the number the server says it texted; browser case |
| A Twilio outage cost an attempt and said the code was wrong | Every error was "not matched" | `verify-otp` answers 503 and gives the attempt back |
| The referral card promised 10 chips | The art printed what the inviter earns | live text from the signup date; law test |
| Reddit email signups never saw the opening | `/start` loads no React, so it was missed | shared record, byte-identical copy, browser case |
| Reddit players from Google could lose their bonus | The welcome cards stood in front of the page that pays it | `isBonusClaimPath` |
| Sign-in sheets and One Tap drew Step 2 before the opening | The opening was tied to buttons those doors do not have | browser case |
| One Tap lost friend, player and crew referrals | It looked for club links only | it asks the server; law test runs it |
| Coming back an hour later gave the referral offer | Two doors chose by account age or by themselves | `prepareSignInFirstScreen` |
| A second link made Step 2 refuse forever | Each retry sent the code that was refused | it asks again without it, and shows the account's referral |
| A promo code was lost through Google | Only the email form kept it | the OAuth handler test |
| A slow profile lost the offer | The referral lane depended on that one answer | law test |
| `step` and `next` were lost at the sign-in page | A static page does not know its address on the first render | `useRequireAuth` reads the latest path |
| The Hub could start its tutorial on the way out | Eligibility was published before the decision to leave | both are set together |
| Cards were 200px wide on a phone turned sideways | The art scales to height | plain card under 500px; browser case |
| The header covered the Waiting Next pill, a button's letters were cut, an error was off screen | Nobody had looked | browser cases measure them |
| Ad leads were never counted | Only the "choose" screen recorded the offer | recorded on either screen |
| The counts mixed lanes | The lane was read from a tap | migration 20261226021940 reads the account |
| A hung live check raised no alert | A job that hits its limit is cancelled, not failed | the browser step ends first; law test |
| The Hub's tutorial could play before the opening, about 1 visit in 40 and more on a slow connection | A second check ran while the next page loaded, read "already sent" and let the Hub carry on | the Hub sends a player once; browser cases hold the next page back and run the check in the gap |
