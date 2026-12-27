/**
 * THE SOURCED COMPARISON A SURVIVING PAGE CARRIES (2026-12-23).
 *
 * When a comparison under /compare is merged into another page, its table,
 * findings, questions and sources are not thrown away: they stay in
 * src/content/compare/pages.js, under the same sourcing law, and the page that
 * took over the address prints them. This module turns such an entry into
 * plain data a server function can pass as a prop, and into Markdown lines for
 * the page's text version, so the client never downloads the whole corpus.
 */
import {
  CARRIED_COMPARISONS,
  CHECKED_LABEL,
  PLAY_CREDIT_DISCLOSURE,
  PRODUCTS,
  SOURCES_NOTE,
  cellFor,
  comparePath,
  glossaryHref,
  pageSources,
} from '../../content/compare/pages.js';
import mergedPages from './mergedPages.js';

const textOf = (block) => block.text;

/** The carried comparison for the page at `pathname`, or null when it has none. */
export function carriedComparisonFor(pathname) {
  const entry = CARRIED_COMPARISONS.find((page) => mergedPages.mergedPageFor(comparePath(page.slug)).to === pathname);
  if (!entry) return null;
  const { table } = entry;
  return {
    checked: CHECKED_LABEL,
    summary: entry.summary.text,
    intro: entry.intro.text,
    disclosure: PLAY_CREDIT_DISCLOSURE.value,
    table: {
      caption: table.caption,
      subjectLabel: table.subjectLabel || 'Product',
      columns: table.columns.map((column) => column.label),
      rows: table.products.map((productId) => ({
        name: PRODUCTS[productId].name,
        own: Boolean(PRODUCTS[productId].own),
        cells: table.columns.map((column) => {
          const cell = cellFor(productId, column.key);
          return { value: cell.value, unknown: Boolean(cell.unknown) };
        }),
      })),
    },
    sections: entry.sections.map((section) => ({
      heading: section.heading,
      paragraphs: (section.paragraphs || []).map(textOf),
      bullets: (section.bullets || []).map(textOf),
    })),
    faqs: entry.faq.map((item) => ({ q: item.q, a: item.a.text })),
    glossary: entry.glossary.map((term) => ({ label: term, href: glossaryHref(term) })),
    sourcesNote: SOURCES_NOTE,
    sources: pageSources(entry).map(({ url, title }) => ({ url, title })),
  };
}

/** The same comparison as Markdown lines, for the page's text version. */
export function carriedComparisonMarkdown(carried) {
  if (!carried) return [];
  const row = (cells) => `| ${cells.map((cell) => String(cell).replace(/\|/g, '\\|')).join(' | ')} |`;
  return [
    '',
    '## What Each Source Says',
    '',
    carried.summary,
    '',
    carried.intro,
    '',
    `${carried.checked}. ${carried.disclosure}`,
    '',
    `### ${carried.table.caption}`,
    '',
    row([carried.table.subjectLabel, ...carried.table.columns]),
    row(['---', ...carried.table.columns.map(() => '---')]),
    ...carried.table.rows.map((item) => row([item.name, ...item.cells.map((cell) => cell.value)])),
    '',
    ...carried.sections.flatMap((section) => [
      `### ${section.heading}`,
      '',
      ...section.paragraphs.flatMap((text) => [text, '']),
      ...section.bullets.map((text) => `- ${text}`),
      ...(section.bullets.length ? [''] : []),
    ]),
    ...carried.faqs.flatMap((item) => [`### ${item.q}`, '', item.a, '']),
    '### Sources',
    '',
    carried.sourcesNote,
    '',
    ...carried.sources.map((source) => `- [${source.title}](${source.url})`),
    '',
  ];
}
