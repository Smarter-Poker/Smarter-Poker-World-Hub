# The Commander demo login never replaces a player (2026-12-31)

**Reported:** a VIP was shown the VIP offer every time they opened Create Custom Avatar.

**Cause:** the gate was right about the account it was asked about. The browser was no
longer signed in as the player. `smarter.poker/commander/demo` (Club Commander, proxied
onto this origin) signs itself in as the shared Club JAQK demo account on load, and
Commander and the Hub share the localStorage key `smarter-poker-auth`. The demo's login
overwrote the player's, and /hub then showed "Marcus Sterling", Not VIP.

**Fix**
- `/commander/demo` redirects to `commander.smarter.poker`, keeping its query. Storage
  there is separate. Every existing link and emailed address still works.
- `putAwayDemoSession` (`src/lib/supabaseBrowserResilience.mjs`) removes a demo login already sitting on this
  origin, before the client restores it. Other accounts are untouched.
- The sample-login card opens the Commander origin's sign-in page.

Commander's own guard (the demo page and the sign-in form) ships in its repository.
Pinned by `__tests__/the-demo-login-never-replaces-a-player.law.test.mjs`.
