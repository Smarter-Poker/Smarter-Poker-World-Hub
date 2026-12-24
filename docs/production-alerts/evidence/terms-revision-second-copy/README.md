# terms-revision-second-copy (alert 463579, 2026-12-24)

Club Arena #14220 changed the Terms of Service at 10:15Z. Its next client sends `2026-12-24-8dec828dc0465029`.

| place | accepts the new revision |
|---|---|
| Club Arena client on main | sends it |
| Published client (`7de79897e`, live 10:24:36Z) | sends it |
| Database `fn_ca_accept_terms_revision` (read 10:35Z) | no; companion Club Arena migration `20261224103524` |
| This route, before this change | no; its own list held the December 23 and November 16 revisions |

Players were therefore refused from 10:24:36Z. The last acceptance before that was at 10:09:22Z. World Hub #4697 and Club
Arena #14233 end the lockout; this change removes the second list.

After this change the route checks only the shape of a revision and passes it to the database, which already refuses any
revision it does not hold (`22023`, shown to the player as the same "Refresh" message).
