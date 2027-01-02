# Which Poker Near Me tools to retire, on or after January 31, 2027

Counting of taps began January 1, 2027. Two days are not enough to retire anything, so the less used tools are folded and nothing is removed yet.

- **The one number:** of the people who open a room page, how many tap Directions, Call, Save or an alert. On January 1 and 2: 46 room pages opened on phones, 1 Directions, 1 Save.
- **The rule:** a tool opened on under 1 in 100 phone visits over thirty days leaves the menus, and its page sends people to the closest useful one.
- **Look at:** Road Trip Planner, Compare, Trip Cost Calculator, Best Time To Go, Social Feed, Near Me Now.
- **Where the counts are:** `supabase/migrations/20270101042818_poker_near_me_keeps_its_usage_counts.sql` explains the table. Leave out automated visits: the tournament page (145) and Home Games (1,136) from computers on day one were not people.
