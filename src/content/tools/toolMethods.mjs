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
import batchA1 from './methods/A1.mjs';
import batchA2 from './methods/A2.mjs';
import batchB1 from './methods/B1.mjs';
import batchB2 from './methods/B2.mjs';
import batchC1 from './methods/C1.mjs';
import batchD1 from './methods/D1.mjs';
import batchD2 from './methods/D2.mjs';
import batchE1 from './methods/E1.mjs';
import batchE2 from './methods/E2.mjs';
import batchF1 from './methods/F1.mjs';
import batchF2 from './methods/F2.mjs';

const BATCHES = [base, batchA1, batchA2, batchB1, batchB2, batchC1, batchD1, batchD2, batchE1, batchE2, batchF1, batchF2];
/* BATCHES:END */

export const TOOL_METHODS = Object.freeze(Object.assign({}, ...BATCHES));

export function toolMethodFor(pagePath) {
  const match = /^(?:https:\/\/smarter\.poker)?\/tools\/([a-z0-9-]+)\/?(?:[?#].*)?$/.exec(String(pagePath || ''));
  if (!match || !Object.prototype.hasOwnProperty.call(TOOL_METHODS, match[1])) return null;
  return { slug: match[1], ...TOOL_METHODS[match[1]] };
}
