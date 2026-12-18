# 2026-12-17: the Vercel upload ceiling, and a live check for the Sign Up For VIP row

Dan, 2026-12-17: "BUILD ALL OF THESE ... once you are completed and verified ...
figure out why it broke and how. then harden each and every one of the issues".
Two of the items were infrastructure, not features. This records why each one
kept happening and what now stops it.

## 1. The 14,000-file Vercel upload ceiling

### What kept happening

The Sign Up For VIP menu row (World Hub #4257) was refused by
`check-vercelignore-parity.mjs`: the simulated merge put 14,002 tracked files in
the Vercel upload, over this repo's 14,000 ceiling (Vercel's hard limit is
15,000). The fix that day was the fourth of its kind in ten days. Each time a
pull request that touched nothing near the upload was refused, and each time
someone excluded one more family of tests by name:

| date | upload | excluded by hand |
| --- | --- | --- |
| 2026-12-07 | 13,998 | trivia-, horses-, video-, pnm-, bankroll-, poker-, messenger-, gsc-, reels-, otc-, social-, world-hub-phase, aeo-, magazine-, seo-, commander-, news-, openclaw-, push- |
| 2026-12-14 | 13,999 | reel- |
| 2026-12-16 | 13,998 | every-, no- |
| 2026-12-17 | 14,000 | the- |

### Why

`.vercelignore` excluded `/__tests__/*` and then re-included
`!/__tests__/*.test.mjs`: every Node test in the repository. The comment beside
it gave the reason: the Vercel build runs the Training authority gate, and
listing its members by hand risked one going missing. So the upload grew with
the test count, about 900 tests, while `build:vercel` runs about 240. Every new
CI-only test spent a Vercel upload slot it never used, and the only remedy
anyone reached for was another hand-written family exclusion, which only ever
bought a few days.

The real requirement was never "upload every test". It was "never drop a test
the Vercel build needs". The parity checker already knew exactly which files
those are: it walks `build:vercel`, the npm scripts it calls, and every import
they reach, to refuse an upload that would break the build.

### Not shipped: a generated test allowlist (withdrawn 2026-12-18)

A generated `.vercelignore` block that uploaded only the tests `build:vercel` runs cut the upload from 11,992 to
11,336 files, but it broke the build itself: `__tests__/training-surface-inventory-classifier.test.mjs` runs inside
`build:vercel` and counts every export's importers across the tree, tests included. With the other tests no longer
uploaded, 38 exports used only by tests read as unused and the Training inventory failed in Vercel Build Parity
(reproduced on a stripped copy: functionPhaseReview 0 locally, 38 on the upload set). The upload is a build input,
so a test the build runs may read any test; "upload only the tests it runs" is wrong for this build.

What already stops the ceiling from being hit silently: `scripts/ci/check-vercelignore-parity.mjs` counts the
upload (12,015 of 14,000 on 2026-12-18) and fails CI before a pull request crosses it, and the 2026-12-17 headroom
work (#4260) excluded unread migrations and root Markdown. No new mechanism was shipped for it.

## 2. The Sign Up For VIP row had no live proof

### What happened

The row shipped to both hamburger menus on 2026-12-17 after unit tests and one
rendered mock. Nobody saw it on production as the person it is for: the row is
hidden for VIP members, Dan's KingFish account is VIP, and no non-member account
was safe to sign in as (the CLAUDE.md rule forbids probing as a person's
account, and the brand account must not be used either). The release report said
so plainly: the live check was outstanding.

### Why

There was no isolated non-member identity and no browser check of either menu.
Every existing live check (Academy, Trivia PvP) proves its own feature as its
own fixture; nothing looked at the menus at all, so a row that vanished, said
the wrong price or led nowhere would have been found by a player.

### The fix

- `scripts/ci/vip-menu-qa-identity.mjs`: the isolated fixture
  `vip-menu@probe.smarter.poker`, built like the Trivia PvP fixture (probe
  domain, app_metadata marker, ordinary non-admin, not a horse, no password,
  password-less sign-in by a separate mint step). It imports the Trivia fixture's
  forbidden-account list, so the two can never disagree about who must never be
  used. It is refused if its profile is VIP, and it holds no credit, RPC or
  table write: it is never funded and never changes.
- `scripts/qualification/vipMenuLive.mjs`: at 375x812 it reads `menuOffer` from
  `/api/store/vip-membership-status`, opens the World Hub menu (`/hub`) and the
  Poker Arena menu (`/hub/club-arena/`), asserts the row is above Notifications
  (World Hub) and above Table Studio (Club Arena), that its words are the
  contract's words for that state (`vipMenuLiveExpectations.mjs`, including the
  wording-test split), and that a tap lands on the contract's destination. Every
  checkout, billing-portal and other non-GET `/api/store/` request is aborted in
  the browser before it leaves; for the $1 state the aborted checkout start IS
  the proof the purchase page works.
- `.github/workflows/vip-menu-nightly-live-check.yml`: daily 14:23 UTC and on
  dispatch; one named outcome per run (pass, row-missing, wrong-copy,
  wrong-destination, site-down, secret-missing, sign-in-refused,
  could-not-tell), "could not tell" never passes, one `vip-menu-nightly` issue
  opened and closed. On both schedule allowlists (CLAUDE.md 11.4, CHECK 6c).
- Pinned by `__tests__/vip-menu-check-uses-an-isolated-non-member.law.test.mjs`.

### Before the first run

The fixture does not exist yet. Dispatch the workflow once with
`identity_setup` after the `menuOffer` field is live; until then a run reports
`could-not-tell` ("carries no menuOffer"), which is correct and is not a pass.

## 3. First live runs of the check (2026-12-18), and why each one failed

The World Hub surface passed on the first run (state `intro`). The Poker Arena surface failed four times, each time
on a first-time-account obstacle a real new player also meets, which the check had never been run against:

1. **No menu on the lobby route.** `/hub/club-arena/` showed the brand-new fixture no global header. Fix: the check
   opens Poker Arena's menu from `/hub/club-arena/help`, which always carries it (#4298).
2. **Age gate.** Poker Arena's `AgeGate` (`role="alertdialog"`) covers every page until a date of birth is stated.
   Fix: the mint step answers it through the fixture's own session with the player RPCs `fn_my_age_gate_status` and
   `fn_set_my_birthday`, once (#4304).
3. **One device per account.** Every CI browser had a new random `ca_device_id`, so `activeLogin.ts` asked "Is This
   The Same Device?" every night. Fix: the fixture always uses one fixed device id and answers "This Is A New Device"
   the first night only (#4305). The check also now names whatever covers a menu instead of a bare click timeout.
4. **Welcome notice.** "Welcome To Poker Arena" (`ClubArenaWelcomeModal`) appears once per browser. Fix: the check
   ticks "I Understand And Agree To These Terms" and presses "Enter Poker Arena", never writing the acceptance into
   storage (#4306).

Why it broke: the check was proven only against unit fakes and the signed-out site, never against a brand-new signed-in
account, so every first-visit gate was unknown to it. Guard: each step is pinned in
`__tests__/vip-menu-check-uses-an-isolated-non-member.law.test.mjs`, and an unknown covering dialog is now reported by
name, so the next one is fixed in one run instead of guessed.
