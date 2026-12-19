# A stale write is answered once

**What people saw.** Saving a welcome message or a notice that had changed in another window, or escalating a payout twice, could hang instead of showing the conflict message.

**Cause.** Those database functions refuse with code `40001`. PostgREST 14 reruns a request that ends in `40001` with no limit and keeps its database connection.

**Why it came back.** Club Arena banned the code in October, but its guard reads only Club Arena migrations, and all three repos share one database.

**Fix.** The notice board and welcome message routes recognise `PT409`, which PostgREST returns straight away as HTTP 409. The functions move to `PT409` in a Club Arena migration, installed after this release is live.

**Guard.** `__tests__/a-stale-write-is-answered-once.law.test.mjs`, plus a refusal in the shared database that covers every repo.
