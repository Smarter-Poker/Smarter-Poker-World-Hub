# Series And Tours: Any State Can Be Chosen

Found on a real iPhone near Chicago. Events showed "0 Series" with All States
selected. No series was coming up within 50 miles, so the zero was true, but the
state menu only searched inside those miles: any state but the player's own gave 0.

- The first choice now says In My Area. All States and single states search the
  whole country, and only states that have something are offered.
- An empty list says "No Upcoming Series Within 50 Miles" with a button to see all.
- Until the schedule answers it says it is looking, and a failed load says so.
  Before, both looked the same as finding nothing.

**Why it broke.** The mileage limit was added in front of the lists later, and the
state menus kept filtering whatever they were handed.
Guard: `__tests__/pnm-series-and-tours-beyond-my-area.law.test.mjs`.
