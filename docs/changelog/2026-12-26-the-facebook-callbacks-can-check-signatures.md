# The Facebook callbacks can check signatures

`FACEBOOK_APP_SECRET` (App `838993589254717`) was added to hub-vanguard, Production, at 11:43 Central on 2026-12-26. The
deployment this change publishes is the first to carry it, so Meta's data deletion and deauthorize requests can be verified.
Until now both callbacks answered 503 to every request.

**How to tell.** An unsigned POST to `/api/auth/facebook-data-deletion` or `/api/auth/facebook-deauthorize` answers 400. A 503
means the secret is missing again, and the daily Meta canary opens its critical alert.
