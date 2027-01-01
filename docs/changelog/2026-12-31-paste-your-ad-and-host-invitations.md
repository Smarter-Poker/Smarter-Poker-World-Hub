# Paste an ad, see who is waiting, and invite game organizers

December 31, 2026

**Paste Your Ad.** Step 1 of Host A Home Game reads the host's own ad in the
browser (`src/lib/home-games/adPrefill.mjs`) and fills in the game, blinds,
buy-in, seats, weekly days, start time, city and state, name and description.
Every field found is shown and can be unchecked. Anything unclear or said two
ways stays blank. A sentence with an address, phone number, email, link, account
name, payment wording or a house fee never reaches a field, and the host is told
which kinds were left out. The text is not sent or stored. Files still start
unchecked, because one file may hold many games.

**Players near you.** Once a city and state are filled, the form shows "N Players
Near City Are Looking For A Game". It counts different players with an open request
in the last 30 days, through the existing public interest route. Below three, or
when the read fails, there is no card. A remainder of one or two beside a published
group is left off, because subtraction would reveal it.

**Inviting hosts.** A member with an unfinished setup sees it on My Poker Nights and
can finish or discard it. Public games and leagues collected from an organizer's own
calendar join the claim invitation queue: one per organization, only a role mailbox
published on that same website, inside the same three-a-day limit, claim check,
opt-out and launch area as venues. The daily Poker Near Me job queues them, and it
reads at most three organizer websites a day. Private and home games are excluded.

`claim-invitations.law.test.mjs` was named by no workflow, so CI never ran it. It now
runs with the Home Games contracts.

Pinned by `home-game-ad-prefill.test.mjs`, `home-game-local-interest.test.mjs`,
`home-game-host-loop.test.mjs` and `claim-invitations.law.test.mjs`.
