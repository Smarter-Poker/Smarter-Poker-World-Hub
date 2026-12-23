# Offerwall adapters

The Earn Diamonds feed on `/hub/smarter-rewards` and the club promotions Micro Tasks list both read this registry. A partner appears in both places when its adapter is registered and its env keys are set.

## Add a partner

1. Create `src/lib/offerwall/adapters/<id>.mjs` that default-exports:

```js
export default {
  id: 'partner',
  name: 'Partner',
  category: 'offers', // or surveys
  requiredEnv: ['PARTNER_API_KEY'],
  async fetchOffers(ctx) { return []; },
  async buildClickUrl(ctx) { return ctx.offer?.clickUrl || ''; },
  verifyPostback(input) { return { verified: false }; },
  getFallbackTile(ctx) { return null; },
};
```

2. Import the adapter in `index.mjs` and add it to `OFFERWALL_ADAPTERS`.
3. Set the env keys on hub-vanguard. Optional `PARTNER_ENABLED=0` keeps a configured partner out of the feed.

`fetchOffers` returns raw offers. The feed drops a missing or zero payout, converts USD at 100 Diamonds per dollar, and dedupes by title. If `fetchOffers` returns nothing, `getFallbackTile` may return one repeatable wall tile. That tile opens inside the app.

`verifyPostback` should call the existing provider parser. Credits still go through `/api/offerwall/<id>` and `fn_offerwall_settle`, the same wallet used by Smarter Rewards.

RapidoReach stays hidden until `RAPIDOREACH_ENABLED` is on. Its postback route stays active either way.
