# A league shows only what it has (January 2, 2027)

**A badge that verified nothing.** A league link carries a player's name (`?table=CODE&player=Ann`).
`fn_growth_link_table_or_social_conversion` gave the first new account that arrived by it the standing
of whoever has that name, and the league page, its embed, the recap and the pass card then called that
player "Verified Claimed Profile". The pass card also said VERIFIED to anybody who added `&verified=1` to
its address. Nobody had one: there are no league standings yet.

The three callers now pass no name, so no standing is taken over, and the badge is gone from every page,
list and card. The database function is unchanged; with no name it does that part no more.

**A season and a cutline nobody set.** `/league/<code>` for a code without a league said "2027 Season 1"
and "Playoff Cutline: Top 9". Pages, cards, lists and the AI tool now show them when the league has them.
A season its host did not name is filed under the year it is played in instead of always 2027.

**Left, in the database.** `growth_live_clocks.qualifying_spots` is 9 and `growth_league_standings.season_label`
is '2027 Season 1' by default. The host's own form offers 9, 18 or 27 and always sends one, and every
writer names the season, so neither default is reached today.

Guard: `__tests__/a-league-shows-only-what-it-has.law.test.mjs`.
