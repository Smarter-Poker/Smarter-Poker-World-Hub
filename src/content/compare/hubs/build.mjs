/**
 * The other products on a "best of" page, for the page and its plain-text twin.
 *
 * Every word about a competitor is one of its records. `price`, `focus` and
 * `highlight` name facts; a missing record throws. Ranks follow list order,
 * after our own entry at 1.
 */
import { competitorSources, competitorSourcesMarkdown } from '../competitorSources.mjs';

export function hub(entries) {
  const used = [];
  const say = (competitor, key) => {
    const fact = competitor.facts[key];
    if (!fact) throw new Error(`${competitor.id} has no record for "${key}"`);
    used.push(fact);
    return fact.value;
  };
  const options = entries.map(([competitor, price, focus, highlight], i) => ({
    rank: i + 2,
    name: competitor.name,
    price: say(competitor, price),
    focus: say(competitor, focus),
    highlight: `${say(competitor, highlight)}.`,
  }));
  return { options, checked: competitorSources(used) };
}

/** The competitor rows of the twin's four-column table. */
export const hubRows = ({ options }) =>
  options.map((o) => `| ${o.name} | ${o.price} | ${o.focus} | ${o.highlight.slice(0, -1)} |`);

export const hubSourceLines = ({ checked }) => competitorSourcesMarkdown(checked);
