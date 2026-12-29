/**
 * CANCELLING VIP IS TWO TAPS, IN PLAIN WORDS (2026-12-24).
 *
 * The button used to be called "Schedule End Of Membership", sat at the bottom
 * of the second panel, and opened a dialog that told the member what they were
 * giving up, sold the yearly plan, made Keep Membership the bright button and
 * put the real one below the fold of a phone. This law fails when any of that
 * comes back, or when a pause, a cheaper card or a second question is put in
 * front of the button.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement, loadJsx, renderToStaticMarkup } from './helpers/render-jsx.mjs';
import { vipCancelTerms } from '../src/lib/store/vipCancelTerms.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path) => read(path).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, '$1');
const END = '2027-01-11T21:30:37+00:00';
const firstMonth = {
  isVip: true, tier: 'monthly', recurring: true, canCancel: true, currentPeriodEnd: END, expiresAt: END,
  history: { partial: false, originalSignup: '2026-12-11T21:30:37.000Z', events: [{ kind: 'Signup' }],
    billing: { switchLocked: true, nextAmountCents: 2000 } },
};
const later = { ...firstMonth, history: { ...firstMonth.history, events: [{ kind: 'Renewal' }, { kind: 'Signup' }],
  billing: { switchLocked: false, nextAmountCents: 2000 } } };

const { VipCancelBody } = await loadJsx('src/components/vip/VipCancelBody.jsx');
const noop = () => {};
const draw = (membership, props = {}) => renderToStaticMarkup(createElement(VipCancelBody, {
  membership, reason: 'unspecified', details: '', detailsMaxLength: 500, busy: false, error: null,
  onReason: noop, onDetails: noop, onKeep: noop, onCancel: noop, ...props,
}));

test('the screen says what stays, until when, and what stops, for the first $20 charge and for later ones', () => {
  const first = vipCancelTerms(firstMonth);
  assert.equal(first.lead, 'VIP Stays On Until January 11, 2027. Your Card Will Not Be Charged Again.');
  assert.equal(first.stop[0], 'Your First $20 Charge On January 11, 2027, And Every Charge After It');
  assert.equal(vipCancelTerms(later).stop[0], 'Your Next $20 Charge On January 11, 2027, And Every Charge After It');
  assert.match(vipCancelTerms({ ...later, tier: 'yearly' }).stop[1], /Each Yearly Charge/);
});

test('an amount or date that was not read is left out, not guessed', () => {
  const blind = vipCancelTerms({ ...firstMonth, history: undefined });
  assert.equal(blind.stop[0], 'Your Next Charge On January 11, 2027, And Every Charge After It');
  assert.doesNotMatch(JSON.stringify(blind), /\$/);
  assert.doesNotMatch(draw({ isVip: true, tier: 'monthly' }), /null|undefined|Invalid|NaN/);
});

test('a member whose payment failed is not told VIP is on or that nothing can be charged', () => {
  const terms = vipCancelTerms({ isVip: false, tier: 'monthly', paymentDue: true, currentPeriodEnd: '2027-02-11T21:30:37Z', expiresAt: END });
  assert.equal(terms.lead, 'Your Card Subscription Ends On February 11, 2027 And Will Not Renew.');
  assert.doesNotMatch(JSON.stringify(terms), /Stays On|Not Be Charged|VIP Access You Already Have/);
  assert.equal(terms.note, 'An Invoice That Is Already Open May Still Be Charged.');
});

test('Cancel VIP is enabled with nothing filled in, in a bar that never scrolls away', () => {
  const html = draw(firstMonth);
  const bar = html.slice(html.indexOf('class="cancelBar"'));
  assert.match(bar, /<button(?![^>]*disabled)[^>]*>(?:<span[^>]*>)?Cancel VIP/);
  assert.match(bar, /Keep VIP/);
  assert.ok(bar.indexOf('Cancel VIP') < bar.indexOf('Keep VIP'));
  assert.doesNotMatch(html, /required/);
  assert.match(html, /Why Are You Leaving\? \(Optional\)/);
  assert.match(read('src/components/vip/VipManage.module.css'), /\.cancelBar \{\s*position: sticky;[^}]*bottom: 0;/);
  assert.match(draw(firstMonth, { error: 'Try Again' }).split('cancelBar')[1], /role="alert">Try Again/);
});

test('one tap on it cancels: no second question, wait, offer or plea', () => {
  const body = code('src/components/vip/VipCancelBody.jsx');
  assert.match(body, /onClick=\{onCancel\}/);
  assert.doesNotMatch(body, /setTimeout|useState|confirm\(/);
  const words = [draw(firstMonth), draw(later), draw({ ...firstMonth, tier: 'yearly' }), draw(firstMonth, { reason: 'not_using' }), draw(firstMonth, { reason: 'too_expensive' })].join(' ');
  assert.doesNotMatch(words, /Give Up|Lose|Losing|\bMiss\b|Sorry|Are You Sure|Pause|9\.99|Yearly:|Two Months Free|Diamond VIP Pass|Before You Go/i);
  const page = code('pages/hub/vip-membership/manage.js');
  assert.match(page, /onCancel=\{scheduleCancellation\}/);
  assert.match(page, /const scheduleCancellation = \(\) => \{\s*const details = [^;]+;\s*return runAction\(\s*'\/api\/store\/cancel-vip'/);
});

test('the button is at the top of the page by its own name, and again beside the card controls', () => {
  const page = code('pages/hub/vip-membership/manage.js');
  assert.match(page, /const cancelControl = accountView\.status === 'ready' && membership\.canCancel \? \([\s\S]{0,140}>Cancel VIP</);
  assert.equal((page.match(/\{cancelControl\}/g) || []).length, 2);
  const masthead = page.slice(page.indexOf('masthead={'), page.indexOf('structuredData={schema}'));
  assert.match(masthead, /\{cancelControl\}/);
  assert.doesNotMatch(page, /Schedule End Of|Confirm End At Renewal/);
});

test('confirmed cancellation is in focus and survives a membership reread without an action', async () => {
  const { vipCancellationReceipt } = await import('../src/lib/store/vipCancelTerms.mjs');
  assert.equal(vipCancellationReceipt(firstMonth), null);
  const canceled = { ...firstMonth, cancelAtPeriodEnd: true };
  assert.match(vipCancellationReceipt(canceled).message, /Automatic Renewal Is Off.*Until January 11, 2027/);
  const due = vipCancellationReceipt({ ...canceled, paymentDue: true, isVip: false });
  assert.doesNotMatch(due.message, /Privileges Continue/);
  assert.match(due.message, /Already Open May Still Be Charged/);
  assert.doesNotMatch(vipCancellationReceipt({ ...canceled, expiresAt: null, currentPeriodEnd: null }).message, /Invalid|undefined|null/);
  const page = read('pages/hub/vip-membership/manage.js');
  assert.match(page, /vipCancellationReceipt\(membership\)/);
  assert.match(page, /receiptRef\.current\.focus/);
  assert.match(page, /receiptRef\.current\.scrollIntoView/);
});
