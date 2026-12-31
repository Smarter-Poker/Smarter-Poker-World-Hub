# Home game listing limits, host figures and a live check of the host tools

December 31, 2026

**Free listing had no working limit.** An account could be capped at twenty
groups, but that check skips the service role, and the site creates groups as the
service role, so nothing made on the site was ever counted. The limits now belong
to the group's owner, whoever writes the row: twenty active groups, three new
groups in 24 hours, five public groups, and one public listing for each name, city
and state. A group that is already public is never closed and never refused an
edit. A listing that copies another host's stays listed and goes to the Home Game
reports staff already answer.

**Three alerts had switches the database did not know.** The review request, the
local demand alert and the host invite are now under Game Reviews and Hosting
Opportunities in the database map too.

**The daily email shows hosts.** Hosts Signed Up, Listings Published and First
Games Played, for the day and the last seven days, without test accounts.

**The live check covers the new host tools.** The two test accounts check in to a
game an hour away. The review request, demand alert and host invite, which the
database sends hours or weeks later, are played for that pair and undone in one
transaction, so no player is told anything.

**Two default prices were old.** A subscription written with no price fell back to
99 for a home game and 399 for a club. They are 0 and 299 now, and the one unpaid
home game trial row that still carried 99 is active at 0.

Database files, installed before this change merges:
`20261231061000_home_game_listing_limits.sql`,
`20261231061100_home_game_host_figures_and_alert_switches.sql` and
`20261231061200_home_game_subscription_default_prices.sql`.
