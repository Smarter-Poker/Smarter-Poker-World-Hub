/**
 * The "Competitor Details Checked ..." line and its links, built from the
 * records in ./competitors so a page cannot show a date nobody checked.
 * Plain data in, plain data out: no competitor is imported here.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** `facts` is a list of records. The label is the newest check; an older source says its own day. */
export function competitorSources(facts) {
  const byUrl = new Map();
  for (const fact of facts) {
    const known = byUrl.get(fact.source);
    if (!known || known.dateChecked > fact.dateChecked) byUrl.set(fact.source, fact);
  }
  const sources = [...byUrl.values()];
  const newest = sources.reduce((day, s) => (s.dateChecked > day ? s.dateChecked : day), '');
  return {
    label: `Competitor Details Checked ${longDate(newest)}`,
    sources: sources.map((s) => ({
      url: s.source,
      title: s.dateChecked === newest ? s.sourceTitle : `${s.sourceTitle} (Read ${longDate(s.dateChecked)})`,
    })),
  };
}

/** Every record of the competitors a page names. */
export const factsOf = (...competitors) => competitors.flatMap((c) => Object.values(c.facts));

/** The same line for a plain-text twin. */
export function competitorSourcesMarkdown({ label, sources }) {
  return [`${label}: ${sources.map((s) => `[${s.title}](${s.url})`).join(', ')}`];
}
