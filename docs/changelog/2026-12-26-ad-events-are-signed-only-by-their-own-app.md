# Ad events are signed only by their own app

**What happened.** From the noon publish on December 26 (12:12 PM Central) every event sent to Meta's Conversions API was refused.
The seven by 1:17 PM were sign-ups, phone verifications, club joins and first hands. Before it, all 254 in the previous day had arrived.
Players saw nothing wrong. Meta did not receive the results its ads learn from.

**Why.** That publish was the first to carry `FACEBOOK_APP_SECRET`, added for the data deletion and deauthorize callbacks.
`conversionsApi.mjs` had always been written to add an `appsecret_proof` made from that same setting, but the setting did not
exist, so the line had never run. Meta accepts a proof only from the app that issued the token. `META_CAPI_TOKEN` is made in
Events Manager and does not belong to the Facebook Login app.

**Fix.** A proof is made only from `META_CAPI_APP_SECRET`, the secret of the token's own app, which is optional and unset. The
Login app's secret is no longer read there. A test sets it and proves the event goes out unsigned. The hourly replay sends every
refused event again with its original id and time, so none is lost.
