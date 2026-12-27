/**
 * One comparison table, for a feature page and its plain-text twin.
 *
 * Our own cells are written in the table. A competitor cell is never written:
 * a row names a fact, and the cell is that competitor's record. A row where a
 * competitor has no record throws, so a cell cannot be left to a guess.
 */
import { competitorSources, competitorSourcesMarkdown } from '../competitorSources.mjs';

export function comparisonTable({ title, ourName, competitors, rows, firstColumn = 'Feature' }) {
  const used = [];
  const cell = (competitor, key) => {
    const fact = competitor.facts[key];
    if (!fact) throw new Error(`${competitor.id} has no record for "${key}"`);
    used.push(fact);
    return fact.value;
  };
  return {
    title,
    headers: [firstColumn, ourName, ...competitors.map((c) => c.name)],
    rows: rows.map(([label, ours, key]) => [label, ours, ...competitors.map((c) => cell(c, key))]),
    checked: competitorSources(used),
  };
}

/** The twin's lines: the same rows, then the same dated sources. */
export function comparisonTableMarkdown(table) {
  return [
    `## Comparison: ${table.title}`,
    `| ${table.headers.join(' | ')} |`,
    `| ${table.headers.map(() => ':---').join(' | ')} |`,
    ...table.rows.map((row) => `| ${row.join(' | ')} |`),
    '',
    ...competitorSourcesMarkdown(table.checked),
  ];
}
