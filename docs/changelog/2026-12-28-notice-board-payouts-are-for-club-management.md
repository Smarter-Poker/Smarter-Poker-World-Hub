# Notice Board Payouts Are For Club Management (2026-12-28)

Dan: "EVERY SINGLE SUPER AGENT, NEEDS TO BE ADDED TO THIS CHAT AS A MEMBER AUTOMATICALLY AS SOON AS THEY ARE PROMOTED ... REGULAR AGENTS AS WELL", and of the board's payouts, "A REGULAR MEMBER SHOULD NEVER BE ABLE TO SEE THIS".

**Joining already worked.** Triggers on `club_members`, `agents`, `clubs` and `profiles` enrol every active agent when the promotion commits and remove them when the role ends (since October 19). Read on production: all 76 agents of KINGS CLUB were enrolled. The screenshot's club, Deep Stack Society, had no agents, only an owner and an admin.

**Payouts were open to every agent.** Players were shut out (0 of 2,936 had a board role), but each payout notice, its replies and manager notes reached every agent through the board, search, unread counts, realtime and reply notifications. No club had posted a notice yet, so nobody had seen one.

| Role | Sees |
| --- | --- |
| Player | Nothing |
| Sub agent, agent, super agent | Notices, polls, replies, the member list |
| Owner, co-owner, admin | All of it, with payouts, Ops & SLA and staff tools |

`fn_notice_is_payout` is the one definition; the board function, the unread count, the row policies and the Payouts tab all follow it. An agent still handles a request of the agent's own players on the request itself.

Two faults found on the way:

- `fn_cashout_request_card` answered any signed in account that held a request id. Its check (Club Arena 20261023173104) was lost when 20261117203000 replaced the function. Restored.
- Editing, pinning, marking paid and deleting a notice, and payout notes, had failed since 20261125020000 on `club_notice_board.updated_by`, a column that never existed. The audit table already records who did it.

Pinned by `__tests__/notice-board-membership-and-payouts-postgres.test.mjs`, which runs the bodies production held and the migration on a real PostgreSQL.
