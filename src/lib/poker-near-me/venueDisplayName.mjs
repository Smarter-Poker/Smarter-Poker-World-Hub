/**
 * A venue's display name: every word starts with a capital (the site's Title
 * Case rule), and nothing else about the name changes.
 *
 * The venues API used to lowercase every letter after a word's first, so 62
 * listed rooms showed broken names: "Mgm Grand", "Tch Social Austin",
 * "Vip Social Club", "Kojack's Poker Club", "One-eyed Jacks Poker",
 * "Ocalabets" (2026-12-01). Acronyms, brand casing and hyphenated words are
 * the venue's own; only a lowercase first letter is raised.
 */
export function venueDisplayName(name) {
  if (typeof name !== 'string' || !name) return name;
  return name.replace(/(^|[\s(/"“])([a-z])/g, (_m, lead, letter) => lead + letter.toUpperCase());
}
