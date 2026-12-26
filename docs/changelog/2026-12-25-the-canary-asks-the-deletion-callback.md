# The canary asks the deletion callback

**What broke.** `FACEBOOK_APP_SECRET` is not set in the World Hub's production settings. Without it the data deletion callback and the deauthorize callback cannot check Meta's signature, so both answer 503 to every request. No Facebook data deletion request can be honoured, however correct the code behind it is.

**Why nothing said so.** The daily Meta canary read the `/data-deletion` page and reported ok. A refused request is never recorded, so an empty table looked like "no request has arrived yet".

**What changed.** The canary posts an unsigned request to both callbacks and expects 400, "not signed". A 503 fails the canary and opens its critical alert, which closes by itself once the secret is set.

**Still to do outside the code.** Somebody with access to the Meta app and the Vercel project has to add `FACEBOOK_APP_SECRET` (App `838993589254717`) to hub-vanguard, Production, and redeploy.
