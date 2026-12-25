# A Facebook deletion is proven end to end

**What broke.** Until #4751 no Facebook data deletion request could close an account: the route sent `fn_close_account` a parameter it does not take. The tests passed, because they answered for the database.

**The proof.** `__tests__/facebook-data-deletion-postgres.test.mjs` sends the real route a request signed the way Meta signs one and checks the whole result on a real PostgreSQL with the production function bodies: the profile, the login, the assistant data, the pictures, the erasure record, the public status answer, a second request, an account with another sign-in method, a running membership, and that nobody else is touched. It runs in the PostgreSQL gate.

The same cases also ran once, on December 25, against a restored copy of the production schema with all 132 production triggers on the tables a closure touches. Every case passed.

**What it found.** The request was recorded after the account was closed. If that write had failed, an account would have been erased with no record of who asked. It is now written first, as `received`, and finished afterwards. A request that cannot be recorded closes nothing.

**What it does not prove.** Three things stand in for the real ones: the app secret is made up, Supabase's HTTP layer is a small gateway, and the login's soft delete is a copy of what Supabase Auth does. Nobody has sent production a real signed request, because it would close a real account.

**Keeping it true.** `__tests__/fixtures/close-account-production.sql` holds the functions as production has them. CHECK 26b asks the live database about each call's name, parameters and permission on every pull request.
