// Fixed search templates keep arbitrary instructions, operator identity, and
// player data out of the request. Adding a metro does not approve any source.
export const metros = [
  ['amarillo', 'Amarillo', 'TX', 'Chicago'],
  ['atlanta', 'Atlanta', 'GA', 'New_York'],
  ['austin', 'Austin', 'TX', 'Chicago'],
  ['boston', 'Boston', 'MA', 'New_York'],
  ['charlotte', 'Charlotte', 'NC', 'New_York'],
  ['chicago', 'Chicago', 'IL', 'Chicago'],
  ['dallas', 'Dallas', 'TX', 'Chicago'],
  ['denver', 'Denver', 'CO', 'Denver'],
  ['detroit', 'Detroit', 'MI', 'Detroit'],
  ['houston', 'Houston', 'TX', 'Chicago'],
  ['las-vegas', 'Las Vegas', 'NV', 'Los_Angeles'],
  ['los-angeles', 'Los Angeles', 'CA', 'Los_Angeles'],
  ['miami', 'Miami', 'FL', 'New_York'],
  ['minneapolis', 'Minneapolis', 'MN', 'Chicago'],
  ['new-york', 'New York', 'NY', 'New_York'],
  ['orlando', 'Orlando', 'FL', 'New_York'],
  ['philadelphia', 'Philadelphia', 'PA', 'New_York'],
  ['phoenix', 'Phoenix', 'AZ', 'Phoenix'],
  ['portland', 'Portland', 'OR', 'Los_Angeles'],
  ['san-antonio', 'San Antonio', 'TX', 'Chicago'],
  ['san-diego', 'San Diego', 'CA', 'Los_Angeles'],
  ['san-francisco', 'San Francisco', 'CA', 'Los_Angeles'],
  ['seattle', 'Seattle', 'WA', 'Los_Angeles'],
  ['tampa', 'Tampa', 'FL', 'New_York'],
  ['washington', 'Washington', 'DC', 'New_York'],
].map(([id, city, state, zone]) => ({ id, city, state, country: 'US', timezone: 'America/' + zone }));

export const intents = {
  home: 'Weekly Home Poker Games',
  league: 'Social Poker League Calendars',
  omaha: 'Home Omaha And PLO Games',
  players: 'Home Poker Hosts Looking For Players',
};
