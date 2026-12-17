/**
 * How each calculator computes its numbers, and what it leaves out.
 *
 * One entry per /tools/<slug>. CitationBacklinkBox renders the entry on the
 * tool page, so every calculator states its method next to its results.
 * A tool with no entry shows nothing, and
 * __tests__/tool-pages-state-their-method.law.test.mjs lists which tools must
 * have one.
 *
 * The entries live in ./methods/<batch>.mjs, written with each audited batch.
 * BATCHES:START
 */
import base from './methods/base.mjs';

const BATCHES = [base];
/* BATCHES:END */

export const TOOL_METHODS = Object.freeze(Object.assign({}, ...BATCHES));

export function toolMethodFor(pagePath) {
  const match = /^(?:https:\/\/smarter\.poker)?\/tools\/([a-z0-9-]+)\/?(?:[?#].*)?$/.exec(String(pagePath || ''));
  if (!match || !Object.prototype.hasOwnProperty.call(TOOL_METHODS, match[1])) return null;
  return { slug: match[1], ...TOOL_METHODS[match[1]] };
}
