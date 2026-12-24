# terms-revision-second-copy (alert 463579, 2026-12-24)

Club Arena #14220 changed the Terms of Service at 10:15Z. Its next client sends `2026-12-24-8dec828dc0465029`.

| place | accepts the new revision |
|---|---|
| Club Arena client on main | sends it |
| Published client (`23a65074d`, 10:01Z) | no, it still sends `2026-12-23-18f2aacce0a36ac0` |
| Database `fn_ca_accept_terms_revision` (read 10:35Z) | no; companion Club Arena migration `20261224103524` |
| This route, before this change | no; its own list held the December 23 and November 16 revisions |

No player has been refused by the new revision: a Club Arena law failed on main and stopped the client publishing.
Had it published, every player would have been asked for the new terms and refused.

After this change the route checks only the shape of a revision and passes it to the database, which already refuses any
revision it does not hold (`22023`, shown to the player as the same "Refresh" message).
