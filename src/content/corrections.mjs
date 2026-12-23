/**
 * Public corrections log. Newest first.
 *
 * Every entry is a real defect that was published and then fixed: what the
 * page said, what was wrong with it, what it says now, and the test that pins
 * the fix. /corrections renders this list and each affected tool page links
 * to it. Entries stay in the log permanently.
 *
 * The entries live in ./corrections/<batch>.mjs, written with each audited
 * batch. Law: __tests__/tool-pages-state-their-method.law.test.mjs
 * BATCHES:START
 */
import base from './corrections/base.mjs';
import batchA1 from './corrections/A1.mjs';
import batchA2 from './corrections/A2.mjs';
import batchB1 from './corrections/B1.mjs';
import batchB2 from './corrections/B2.mjs';
import batchBT from './corrections/BT.mjs';
import batchC1 from './corrections/C1.mjs';
import batchD1 from './corrections/D1.mjs';
import batchD2 from './corrections/D2.mjs';
import batchE1 from './corrections/E1.mjs';
import batchE2 from './corrections/E2.mjs';
import batchF1 from './corrections/F1.mjs';
import batchF2 from './corrections/F2.mjs';
import batchMD from './corrections/MD.mjs';
import batchMU from './corrections/MU.mjs';
import batchSAT2 from './corrections/SAT2.mjs';
import batchTX2 from './corrections/TX2.mjs';
import batchTK1 from './corrections/TK1.mjs';
import batchFC1 from './corrections/FC1.mjs';
import batchPF1 from './corrections/PF1.mjs';
import batchCF1 from './corrections/CF1.mjs';
import batchAU1 from './corrections/AU1.mjs';
import batchRT1 from './corrections/RT1.mjs';

const BATCHES = [base, batchA1, batchA2, batchB1, batchB2, batchBT, batchC1, batchD1, batchD2, batchE1, batchE2, batchF1, batchF2, batchMD, batchMU, batchSAT2, batchTX2, batchTK1, batchFC1, batchPF1, batchCF1, batchAU1, batchRT1];
/* BATCHES:END */

export const CORRECTIONS = Object.freeze(
  BATCHES.flat().slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id.localeCompare(b.id)))
);

export const CORRECTIONS_AS_OF = CORRECTIONS.reduce((latest, c) => (c.date > latest ? c.date : latest), '2026-12-17');

export const ERROR_REPORT_EMAIL = 'support@smarter.poker';

export function correctionsFor(path) {
  const clean = String(path || '').replace(/^https:\/\/smarter\.poker/, '').split(/[?#]/)[0].replace(/\/+$/, '');
  return CORRECTIONS.filter((c) => c.affected.includes(clean));
}

/** mailto link a reader uses to report a wrong number, with the page prefilled. */
export function errorReportHref(pageTitle, pageUrl) {
  const subject = `Error Report: ${pageTitle}`;
  const body = `Page: ${pageUrl}\n\nWhat I entered:\n\nWhat the page showed:\n\nWhat I expected, and how I checked:\n`;
  return `mailto:${ERROR_REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
