# Every shared link keeps its referrer (2026-12-22)

Owner report: bubbaflex referred Leigh2775 and the player did not appear in his
downline; not the first such report.

**What the rows say.** Since 2026-10-15 every player with a recorded referrer is
placed under that referrer's agent, or was moved by staff. The losses are before
the record: three players named or were sent by an agent and had no referral row.

| Player | Referrer | Where it was lost |
| --- | --- | --- |
| Mighty0521 | plataoplomo007 | Account saved `/tournaments/<id>?i=4D83858`; nothing read a code there |
| ARCHIKNOCK | elzevach | Social signup saved the referrer, skipped Step 2, joined under the owner |
| Leigh2775 | bubbaflex (owner statement) | Reached sign-in with no code at all |

bubbaflex's only shares were two tournament links and one copied `/i/` link that
was never opened. Which link Leigh2775 used is NOT proven by the logs.

**Causes fixed here.**
1. `/t/[id]` never kept the sender's code; `/g` and `/l` did. One shared
   `keepSharedInvite` now serves all three.
2. `linkedSignupReferral` read a return path only under `/invite/<club>`.
3. Login and signup bound only `?invite=` on the server.

The database half (a join reads the referrer saved on the account itself) is a
Club Arena migration. Pinned by
`__tests__/every-shared-link-keeps-its-referrer.law.test.mjs`, which fails on the
previous code and scans for any new landing page that reads a sender's code.

## Follow-up the same day: ticket wording on member links

J3TheGoat's invitee (Ciara223) was shown "Send This Username To Your Host For Your Tournament Ticket" and a prefilled text "ready for my KINGS CLUB tournament ticket". `resolveClubInvitePromo` showed that wording on every offer-less KINGS CLUB link, whoever sent it. Only the host issues those tickets (by hand, from the admin queue), so a member's invitee was promised something nothing delivers. The wording now shows only for an automatic ad offer or the host's own link (player number 1). Pinned in `invite-signup-funnel-polish.law.test.mjs`, Law A.

Not changed: `club_invite_ticket_queue` still receives a pending row for member-link signups; that is the host's manual tool.
