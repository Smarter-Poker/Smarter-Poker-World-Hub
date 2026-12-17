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

const BATCHES = [base];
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
