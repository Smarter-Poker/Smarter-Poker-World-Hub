# The Hub strip and shortcuts: what broke, why, and what stops it now

| What a player saw | Why | Fixed at | What refuses it now |
| --- | --- | --- | --- |
| The strip named a club they never play in (Dan: Club Savage; Mason: The Felt Society) | It sorted by `club_members.last_active`, which is stamped at the join and never again | `hub_my_games`, Club Arena #14419: the club last left a seat from | Club Arena `the-hub-strip-opens-on-the-club-you-play-in.law.test.ts`; the live check compares the strip with the first of the player's own clubs |
| "Every member is inactive" advice in Admin Dashboard | It read `last_active_at`, which has no writer, and counted empty as inactive | Club Arena #14426: `clubInactivity.ts` counts from the real roster | Club Arena `club-inactivity-reads-real-activity.law.test.ts` refuses any screen that selects either column |
| A registered player was shown somebody else's Free Buy | The strip knew a held seat and never asked about tournament entries | `entered` in `hub_my_games`; `myGames.mjs` | `hub-shortcuts.test.mjs`, the tournament cases |
| One club page became the general Social Media card | Visits were recorded by route family, not by page | `recentWorldVisits.mjs`, `PinToHubButton.jsx` | `hub-shortcuts.test.mjs`, the visit cases |
| A pin could lead to a page that is gone | A pin kept its name and address with nothing to ask whether it still exists | `/api/hub/places` | `hub-places-api.test.mjs`: gone only on a real answer, never on a failed read; the live check opens a gone pin |
| News on the Hub was named by its position | `new-0`, `new-1`: adding news would have renamed old news in every language | `whatsNew.mjs` names each phrase | `hub-find-your-way.test.mjs` |

Caught before release: the strip's text used a lookbehind pattern. Safari before iOS 16.4 cannot load a file that holds one, so the Hub would not have opened there. `hub-shortcuts.test.mjs` refuses one in any Hub file.

The pattern behind the first two: a column that reads without error looks like a fact. Before sorting or judging by a date, find what writes it.
