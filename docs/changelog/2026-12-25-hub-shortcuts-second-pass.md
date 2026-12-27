# The Hub strip and shortcuts, second pass: what two reviews found

| What a player saw | Why it broke | Fixed at | What refuses it now |
| --- | --- | --- | --- |
| A pin made on a new device erased the account's other pins; a pin made during a failed save vanished on the next visit | Each device saved its whole copy over the account's, and a read could overtake a save | `mergeShortcuts`: only what a device changed is applied to what the account holds. Reads and saves share one queue | `hub-shortcuts.test.mjs`, two devices and failed save |
| Full browser storage brought back an old choice | The next edit was read back from storage that had refused the last one | `shortcuts.mjs` keeps this visit's copy | Same file, full storage |
| An agent's Cash Out Requests box opened a screen without their queue | The cashier shows the queue to management only; agents decide on the agent dashboard | `myGames.mjs` follows `staff` from `hub_my_games` | Same file, agent and management links |
| A long name in the second box squeezed the club out of the strip | The second box had no upper size; it only ever held short fixed words before | `HubGames.module.css`, half at most | Same file |
| The editor said a club was "No Longer Here" when clubs had not loaded | "Not in the list" and "no list yet" were the same thing | `clubs` is null until answered | Same file, a club the player left |
| A club member's pin of their private club page was called gone | The pin check allowed only the owner; the page itself allows members and staff | One rule, `privatePageViewer.mjs`, used by both | `hub-places-api.test.mjs` |
| Members stored as `approved` were refused club chat, their club's private page and club notices | Two words mean a current member; eight places asked for one | `clubMembership.mjs` | `a-current-member-is-active-or-approved.law.test.mjs` scans every file |
| Agent analytics and club health judged absence by the join date | `club_members.last_active` has no writer after the join | `withRealActivity`, from sign-ins and visits | Same law |
| Live counts on pins stayed old while the Hub was open; a guest's tap on Customize did nothing; keyboard focus was lost after each edit | Asked once per opening; no sign-in step; the focused button left with its row | `useHubShortcuts.js`, `WorldHub.tsx`, `HubShortcutsPanel.jsx` | Checked in a browser |
| The blue boxes stayed English in every language | Their sentences were built in code, not from the phrase list | `myGames.mjs` speaks through `words.mjs` | `hub-shortcuts.test.mjs`, four languages |

The pattern: two places held their own copy of one rule (who is a member, who may read a page, what the account has saved) and only one of them was right. Each rule now has one home.

The newsletter and welcome back offers also read the join date, but only as one of several real records, so it can never make an active player look absent. They are listed in the law with that reason.
