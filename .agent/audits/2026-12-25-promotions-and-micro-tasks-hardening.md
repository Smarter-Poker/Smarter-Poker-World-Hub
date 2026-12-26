# Promotions And Micro Tasks: Audit And Hardening (2026-12-25)

Owner request: check the Promotions scope for bugs, gaps, stubs, regressions and wiring faults, then harden it.

| Fault | Cause | Fix |
|---|---|---|
| A player could set the reward used for a screen-out | `/api/offerwall/start` and `/activity` stored the browser's `listedDiamonds`, and settlement read that row before the catalog. Bounded by the 500 Diamonds a day house limit. The ledger holds no screen-out, so nobody used it | `listedTerms.mjs`: catalog amount, or an amount the feed signed for that player. Settlement reads the catalog first. A missing-Diamonds claim no longer takes an amount from the request |
| No Offerwall.GG task showed its steps, though 189 said "Complete all steps listed" | The partner's offer list omits steps; only `GET /offers/{offer}` has `goals`, and nothing called it | The daily sync reads them, 55 offers a run (the endpoint allows 60 a minute), missing ones first. The sentence is dropped where no steps are known |
| A paid Offerwall.GG task could never be matched to its offer | Our postback URL asked for neither the offer nor the step, and the partner names offers by the network id | URL asks for `offerId` and `goalId`; `external_offer_id` maps the id. **The URL saved in the partner's dashboard must match `postbackUrl` in providers.mjs** |
| `&euro;`, `category:GAME_STRATEGY` and event keys in task text | Tags were stripped, entities and tracker fields were not | `plainPartnerText` |
| Terms cut at 150 characters even in the open task | One shortened string served both places | `details` carries the whole text |
| Finished tasks showed as "Other" with a stand-in picture | History rows had no category or image | Both are sent |
| The survey said 5 minutes in four places and 8 in one | Hand-written numbers. Real players took 290 to 562 seconds | `SURVEY_MINUTES` (7) |
| A pass whose write failed was paid past | The update's error was ignored | It is thrown |
| "Report Missing Diamonds" offered on our own survey | Every started task over 24 hours old qualified | Our survey is excluded |

Pinned by `__tests__/promotions-tasks-stay-honest.law.test.mjs`.
