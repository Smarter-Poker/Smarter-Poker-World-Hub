# A partner link names one player

In a local test an Offery link holding `{USER_ID}` came out as `.../{<player id>}`.

**Can production do that?** Only if Offery writes the placeholder in braces. Its documentation writes a bare
`USER_ID`, which the adapter handled, so no broken Offery link is known to have been served. The same code runs in
production and its check could not catch one: it asked whether the id was in the link, and it was, inside the braces.

**Cause.** Each adapter and the feed had its own list of placeholder spellings. Offery's had no braces; none knew the
percent-encoded or double-braced forms.

**Second fault, found in the sweep.** The daily sync reads partners as its own player, so a stored link names the sync
player. The adapter saw that link before the name was replaced. GemiAd's adapter, finding no player it knew, added
`userId=<player>` beside the sync player when the id was anywhere but `userId`. GemiAd's recorded links use `userId`,
so this is a fault the next partner link shape would have hit, not one seen live.

**Fix.** `fillPlayerPlaceholder` in `adapters/contract.mjs` is the one place that knows the spellings, and it takes the
brackets with the word. `stampCatalogRowClickUrl` puts the player in place of the sync player before any adapter looks.

**Checked and sound.** AdMantum, OGAds, Offerwall.GG, Torox, PerkOX, BitLabs, CPX, Prime Surveys, RapidoReach,
RewardTym and Bradium set their own player field or ask the partner for each player. No payout, postback or signature
code changed.

**Prevention.** `__tests__/a-partner-link-names-one-player.law.test.mjs` opens a stored link of each catalog partner in
every spelling, with and without settings, and refuses a leftover bracket or the sync player.

**GemiAd's list.** Why it did not load on December 28 and 30 cannot be told from the code. The adapter now records the
reason (`gemiad_rate_limited`, `gemiad_bad_key`, `gemiad_timeout` and so on) in `micro_task_providers.last_error`, so
the next failure names it. Nothing was guessed at here.
