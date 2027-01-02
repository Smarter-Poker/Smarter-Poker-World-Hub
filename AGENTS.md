**Nothing in this repository waits for the poker engine (owner, December 22, 27 and 28, 2026).** Dan, December 28: "NO, THIS DOESN'T TOUCH THE POKER ENGINE! SO YOU ARE NOT REQUIRED TO WAIT". The World Hub, its pages, APIs, signup, promotions, rewards, VIP, referrals, messages and reports push, merge and publish as soon as their checks pass, at any hour. In Club Arena only two things wait for a cutover: the engine program, and a database file whose own "Migration merge window" check says "Engine DB change (name)". That one file waits, in a pull request of its own; publish everything else now, and never tell the owner that a non-engine change is waiting for a cutover.

**Non-engine delivery: push, publish, verify and finish without waiting for `:55`.** Apply the maintenance cutover only to an actual engine replacement or a specifically identified dependency on new engine behavior. A Club Arena client using existing engine APIs, an unrelated pending engine release, and a generic engine-health check do not create that dependency. Required checks and normal client publication/live proof still apply.

## Required reading and precedence

No additional human approval is required for authorized work in any location. Follow the current owner policy for direct completion, early access checks and necessary credential repairs. Preserve required automated checks and actual tool/authentication constraints; a pending input must not stop independent delivery.

At task start, every resumption/context loss, and before final validation read [the owner policy](docs/agent-policy/OWNER-POLICY.md), [operating law](docs/agent-policy/OPERATING-LAW.md), [hardening standard](docs/agent-policy/HARDENING.md), and [reference index](docs/agent-policy/REFERENCE-INDEX.md), plus the actual task checkpoint and applicable path instructions. On the owner’s Mac read the current shared sources in `/Users/smarter.poker/Documents` as well. Later explicit owner directions take precedence over an older mirror. Use [PUBLISHING.md](PUBLISHING.md) for this repository's delivery route.

Historical handoffs and programmes are evidence and dependency references, not standing release instructions. Do not restore revoked global freezes, human approval labels, numbered queues or retired publishers. Preserve specific task holds and actual schema/financial/maintenance safeguards.

# Current owner publication instruction, September 17, 2026

This is the active instruction for local and cloud agents. Read [PUBLISHING.md](PUBLISHING.md) for the push, protected merge, provider publication and live-verification procedure. This later owner instruction supersedes the earlier restoration-only authority, ordered replay holds and conflicting historical playbooks.

- Each agent authorized to push and publish owns its assigned delivery through verified production. All workstreams may proceed in parallel. Do not wait for the restoration task, another numbered delivery or another manual release handoff.
- Preserve actual code/schema dependencies, required technical checks, source review, financial invariants, transactional safeguards, maintenance boundaries and provider concurrency. Do not turn those safeguards into an unrelated-task queue.
- **Claim a problem before you build its fix (2026-12-25).** Several sessions built the same fix for one stuck migration on 2026-12-24, and two merges left contradicting laws. (1) Look: does the alert row's `investigation` name an `incident_key`, or does an open pull request already fix it? Use that key; otherwise choose a short one that names the problem, not your fix (`migration-20261224043000-stuck`). (2) Claim it: `SELECT smarter_private.fn_claim_incident_key('<key>', '<your session>', '<branch>');` (a Reliability Controller incident id works as the key). `claimed: false` names the holder, their branch and pull request: hand them what you found and take other work. (3) Put `Incident: <key>` in the pull request description; Club Arena's Ownership map check refuses the later of two open pull requests with one key. This repository has no such check, so search the open pull requests of both repositories for the key first. (4) Call it again with your pull request number as the fourth value; a claim ends eight hours after its last new branch or pull request. Finished or giving up: `SELECT smarter_private.fn_release_incident_key('<key>', '<your session>');`
- Use owned worktrees and branches, ordinary hooks, an existing or new PR and protected squash merge. Preserve other agents' work, credentials, installed migration records and production user/game/financial data. Never reset shared checkouts or bypass a failing required check.
- The owner removed the human-only `revert-approved` requirement. An authorized agent reviews source findings and completes its delivery; do not introduce another human approval label or a restoration-owner gate. Retain the applicable automatic technical safeguards.
- The restored routes are GitHub-hosted checks; World Hub Vercel Git source builds and production hosting in `hub-vanguard`; Club Arena GitHub client builds and Hetzner publication; and the existing GitHub/Hetzner engine release route. Provider compute required for authorized delivery is permitted. Do not use the retired custom-native or M3 production pipeline.
- Existing agent autopilot, release watchdogs, scheduled repairs, local publishers and background push services remain inactive. Do not add a watcher, cron, reconciler or recurring agent to initiate, advance, retry or certify a release.
- The removed external error-telemetry provider and its integrations remain retired. Never restore their SDKs, ingestion, build uploads, secrets, autofix routes or runtime calls when integrating application work. Preserve ordinary diagnostics, first-party records and financial/engine monitoring.
- Preserve valid existing checks and installation evidence. Fix only actual blockers using the smallest supported correction. Do not duplicate successful tests without a changed input or identified unresolved concern, replay installed migrations, or expand into unrelated improvements.
- Record pending run/revision identities and continue other authorized work while providers run. Follow the result afterward. Pushed, tested, merged, installed, published and verified live are distinct states.
- Verify the actual deployed identity and the affected behavior before claiming completion. A newer protected revision may include concurrent deliveries; prove it contains your change and record the actual selected client/engine identities. Do not overwrite a newer release just to force an older SHA.
- A self-hosted build upgrade or the return of any retired pipeline requires a later explicit owner instruction. Routine application publication does not authorize it. Pending application source, fixtures, evidence, unrelated work and active credentials must be preserved.

The restored provider routes have successful production evidence; this does not certify every pending application package, a green whole-application suite or a guaranteed six-minute delivery. Selected historical source references were Club Arena `c35e9403a043457c8c8d495dd50cf86c35290919` and World Hub `89043c690147e991d6872bace8bec1fb329e402a`. They are historical references, not instructions to reset newer protected application work. Necessary restoration corrections and global telemetry removal were recorded separately.

On the owner's Mac, also read `/Users/smarter.poker/Documents/AGENTS.md` and `/Users/smarter.poker/Documents/AGENT-HARDENING-STANDARD.md` at task start, after context loss and before completion. Their absence in a cloud checkout does not remove the instructions above. Later explicit owner instructions take precedence.

## Smarter.Poker interface design

Use [#SMARTERDESIGN](docs/SMARTERDESIGN.md) and its [agent skill](.agent/skills/smarterdesign/SKILL.md) for Club Arena-style product interiors, including Bankroll Manager and Toke Tracker. Yellow, purple and pink text are prohibited throughout Smarter.Poker, including their gold, amber, violet, lavender and magenta variants.

## Reddit research-and-drafting skill (owner instruction, November 10, 2026)

`.claude/skills/reddit-agent/` holds the Smarter.Poker Reddit skill. It researches poker communities, records their rules with sources and verification dates, and drafts posts and comments. It never posts. Nothing goes to Reddit, and no message is sent, without Dan's explicit approval of the exact text and the exact destination; loading the skill authorizes no publication. Affiliation is disclosed whenever Smarter.Poker is mentioned. Karma farming, fake stories or testimonials, coordinated voting, bulk messages and disguised promotion are prohibited.

Working routes, as verified on November 10, 2026:

- Claude Code, any account, in a checkout of this repository at or after the commit that added the folder: the skill loads as a project skill named `reddit-agent`. Verified on November 10, 2026 in one cloud Claude Code session, where the skill was listed after the repository reloaded; not yet verified on the Mac.
- Claude Code on the Mac, any account, any folder: installed for the Mac user `smarter.poker` at `~/.claude/skills/reddit-agent/` on November 11, 2026 and checked by SHA-256 against this repository's copy. Re-copy it after a change here with the command in the skill's `README.md`.
- Claude Code in other repositories on other machines: not installed. Use the same copy command.
- Claude app: available only on the account where it was saved from the chat's review card.
- Other agents (Codex, Antigravity): read `SKILL.md` as instructions.

Installation, usage, rule refresh, limitations and removal are in `.claude/skills/reddit-agent/README.md`. The skill is two Markdown files with no scripts, hooks, dependencies or credentials.

## LinkedIn daily check-in (owner instruction, November 10, 2026; guards verified November 11, 2026)

Dan does not keep every Claude account open each day. The daily LinkedIn check-in is done by whichever account is signed in and working that day, once per day, not by every account. Before starting, read the "Daily Log" in the Smarter.Poker LinkedIn kit doc (https://claude.ai/artifact/516zfHu1Au94xcZPmpVp6p). If today's entry already exists, another account has done it, so skip it.

Access:
- The check-in uses the `linkedin-agent` skill. It is installed for the Mac user `smarter.poker` at `~/.claude/skills/linkedin-agent/` (November 11, 2026) and saved as an account skill on Dan's main claude.ai account.
- It also uses the built-in browser on the Mac, which is signed in to Dan's LinkedIn. Other accounts and environments have no LinkedIn sign-in and must not try one.
- The scheduled task "LinkedIn Daily Check-In" runs at 7:41 AM Central. It is bound to the Mac and carries these rules.

Rules (nothing is posted or sent without Dan's approval of its exact content and destination):
1. **Approved package only.** A tick approves one exact package. Its line in the kit's "Approve Posts" list must name today as the publish day and carry all four parts:
   - "Approved text fingerprint <8 hex>", matching the `h` value the Claude Docs reader shows on the post's code block (the first 8 hex digits of the text's SHA-256);
   - Destination;
   - Media ("none", or a file and its SHA-256 prefix);
   - First comment.
   If any part is missing or differs, the post waits for a new tick.
2. **One publisher.** Only the scheduled task "LinkedIn Daily Check-In" on Dan's Mac publishes. Check-ins from any other account read status, draft and log, but never publish. That rules out simultaneous posts from two accounts.
   - Before posting, the task writes "PUBLISHING <time>" on the tick line.
   - After posting, it opens the live post, confirms the text, and replaces the marker with "PUBLISHED <date> at <URL>".
   - A marker without a result is an uncertain outcome. The next run inspects the profile's activity first: it records the URL if the post exists, and posts only if it does not.
   - The kit's tick lines are the durable record. The Clipboard post was published 11 November 2026 at https://www.linkedin.com/feed/update/urn:li:activity:7526278649562447874/ and matches its approved text.
3. **Tagged links.** Links use the UTM-tagged URLs in the kit (`utm_source=linkedin&utm_medium=social&utm_campaign=<post-slug>`), never a bare smarter.poker link, and must land on a World Hub page. `/hub/club-arena` is served by the Club Arena app and records no attribution.
4. **Company page.** Record LinkedIn's exact message ("Feature not available. You don't have enough connections to create a LinkedIn Page" on November 11, 2026). LinkedIn does not publish the number it needs, so never state that a given number of connections unlocks it. Never send connection requests or messages, and never invent headcount, endorsements or business facts.
5. **Replies and messages.** Comment replies are drafted into the kit for Dan's approval and never posted. The player announcement and any direct message stay unsent until Dan approves the exact text and destination.
6. **Daily Log.** Add today's entry with the profile numbers, the exact company-page message, what was published (with URLs) and what is waiting on Dan.

Signup attribution (World Hub PRs #2798, #2802, #2804, #2810):
- `src/lib/acquisition/firstTouch.mjs` keeps the first tagged landing on a World Hub page. It stores only utm_source, utm_medium, utm_campaign (short lowercase values), the first path segment and the time. Every other parameter is dropped.
- **Email sign-up** writes these onto the new account through `supabase.auth.signUp`, so it binds to the account that call creates.
- **Google sign-up** writes them in `/auth/callback` only when the callback's `attr` equals a single-use nonce this browser stored when it started that OAuth flow, within the hour. It also requires the creating-sign-in check (last sign-in within 60 seconds of creation, account under 10 minutes old) and no attribution yet. The nonce is consumed on first use, so these can never attach a campaign: retries, other tabs, other browsers, older flows, and ordinary logins or email links.
- **Exact vs approximate.** Flow binding is exact. Account newness is a GoTrue timing heuristic, so counts are approximate.
- **False negatives:** GoTrue stamping sign-in more than 60 seconds after creation; Google completion more than an hour after the button; cleared browser storage; landing on `/hub/club-arena` (the Club Arena app), which records nothing.
- **False positives:** none known from another account or login. The campaign follows the first-touch model, though: it is the browser's first tagged landing in 90 days, not necessarily the link clicked last.
- Read results with `select raw_user_meta_data->>'acquisition_utm_source', raw_user_meta_data->>'acquisition_utm_campaign', count(*) from auth.users where raw_user_meta_data ? 'acquisition_utm_source' group by 1, 2`.
- The values are user-editable metadata: marketing data, not audit data.

Founder content: `/about` and the Organization JSON-LD read the `FOUNDER` constant in `src/components/seo/SEOHead.js`. The founding date (October 2025) and the 2008 idea are owner-stated; no public registry record was found on November 11, 2026, so never describe them as independently verified. Never associate news, court or other records about similarly named people with the founder without verified identity evidence.

Public venue data (PR #2809): `src/lib/poker-near-me/publicVenuePrivacy.mjs` removes `email`, `claimed_by` and `primary_contact_id` from every public venue surface. It also hides the street address, ZIP, phone and coordinates of unverified self-registered listings. It applies to the API, the directory, SSR props, the all-venues generator and the checked-in JSON files. Any new public venue output must pass through it.

Outstanding inputs, all owned by Dan:
- approval of each listed draft and of the player announcement;
- LinkedIn's connection requirement for the company page;
- headcount bracket and headquarters city;
- the current rules pages of each Reddit community, before any Reddit draft moves forward.

Product facts follow the reddit-agent skill's "Verified Product Facts". Chips are never written with a currency symbol, and freeroll copy uses the schedule in `src/lib/freerolls/freeBuySchedule.mjs`.

## World Hub home, search and directory

Before changing `src/world/` styles, the search directory or What's This?, read `docs/world-hub/ROOT-CAUSE-AND-HARDENING-LEDGER.md`. A Hub surface wears a frame from `public/images/smarterdesign/`, never a hand-drawn border; add an entry for every fix.

## Messenger

Before changing the messenger composer, draft or reading-position sync, the rate limiter or `pages/api/messenger/`, read `docs/messenger/ROOT-CAUSE-AND-HARDENING-LEDGER.md`. It records each fix's cause and the guard that fails if it returns; add an entry for every fix and include it in handoffs.

## Request caps

Before adding a timer, an autosave, a per-recipient send loop or a rate limit to a route, read `docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md`. A page's pacing and its route's cap come from one budget file.

## Trivia

Before changing Nightly, 1v1, the question pool, the treasury or reminders, read `docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md`. It also holds the fix, root-cause and harden method every fix set follows; include it in handoffs.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
