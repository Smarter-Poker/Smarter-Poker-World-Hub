# Offerwall adapters

The Earn Diamonds tab lives on `/hub/smarter-rewards` (wrapper around `pages/hub/diamond-store.js`, panel `src/components/diamond-store/OfferwallEarnPanel.jsx`). Existing hosted walls and postbacks stay in `src/lib/offerwall/providers.mjs` and `pages/api/offerwall/`.

This folder is the shared feed contract. A later partner is one adapter file plus env vars. The UI does not change.

## Add a partner

1. Create `src/lib/offerwall/adapters/<id>.mjs` that default-exports an object matching `OfferwallAdapter` in `contract.mjs`:

```js
export default {
  id: 'partner',
  name: 'Partner',
  requiredEnv: ['PARTNER_API_KEY', 'PARTNER_SECRET'],
  async fetchOffers(ctx) { return []; },
  async buildClickUrl(ctx) { return ''; },
  verifyPostback(ctx) { return { verified: false }; },
  async getFallbackTile(ctx) { return null; },
};
```

2. Import it in `index.mjs` and add it to `BUNDLED_ADAPTERS`, add the partner to `MICRO_TASK_PROVIDERS` in `../engine/registry.mjs` (set `wallOnly` when it has no per-offer API, or `perPlayer` when its links belong to one player), and add its signing rule to `../postbackCanary.mjs`. The law `__tests__/earn-diamonds-root-causes.law.test.mjs` fails until all three exist. Never look an adapter up on disk: that works in tests and fails in production.
3. Set the env keys on Vercel project hub-vanguard. Optional `PARTNER_ENABLED=0` keeps a configured partner out of the feed.

`fetchOffers` returns rows that `normalizeOffer` can read. `payoutDiamonds` is whole Diamonds. A missing or zero payout is dropped. `clickUrl` must carry our stable user subid (the Supabase auth UUID) so the existing postback can credit. If `fetchOffers` returns nothing, `getFallbackTile` may return one repeatable wall tile for a survey router with no per-offer API.

Give each offer `geo: statedCountries(row)`, and call `ctx.onIncomplete(reason)` when part of the partner's answer is missing: without it a failed request reads as "no tasks" and the partner's list is taken down. A partner with a single-offer address can add `stillListed`.

`verifyPostback` should call the existing provider parser in `providers.mjs`. Credits still go through `/api/offerwall/<id>` and `fn_offerwall_settle`.

## Categories

Surveys, Games, App Installs, Videos, Sign-ups/Trials, Shopping/Cashback, Quizzes, Other.

## Shared money and safety rules

- `OFFERWALL_USER_SHARE` default `1`
- `OFFERWALL_DAILY_DIAMOND_CAP` default `5000`
- 100 Diamonds per USD (`DIAMONDS_PER_USD` in `src/lib/offerwall/money.mjs`)
- In-app navigation guard: `lib/offerwall/allowedExternal.ts` and `pages/api/offerwall/out.js`. External exits are app stores only.

## RapidoReach

RapidoReach surveys are asked for per player, and stay off the feed unless `RAPIDOREACH_ENABLED` is on. Its postback stays active while `RAPIDOREACH_APP_ID`, `RAPIDOREACH_APP_KEY`, and `RAPIDOREACH_SECRET` are set. Do not change that hide rule in an adapter PR.

## Do not

- Add a second home such as `src/lib/offerwalls/`. The existing home is `src/lib/offerwall/`.
- Put provider secrets in client code.
- Require a UI change to list a new partner.
