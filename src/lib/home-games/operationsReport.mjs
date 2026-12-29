import { redactMessage } from './diagnostics.mjs';
// Sections of the staff Home Game Operations report. One list, so the page
// and its test agree on which figures exist and what each is called. Every
// key is a figure /api/admin/pnm-search-gaps?home=1 already returns; nothing
// here identifies a player, a host or an address.
export const OPERATIONS_SECTIONS = Object.freeze([
  { title: 'Tonight', figures: [
    ['today', 'Events Today'], ['live', 'Running Now'], ['tables', 'Running Tables'], ['reservations', 'Reserved Seats'],
  ] },
  { title: 'Hosts And Groups', figures: [
    ['games', 'Active Groups'], ['hosts', 'Owners'], ['created', 'Groups Created In 30 Days'],
    ['onboarded', 'Active Groups With A Game And Another Member'], ['verifiedPhones', 'Owners With Verified Phones'],
    ['inactive', 'Quiet For 45 Days'], ['possibleDuplicates', 'Possible Duplicate Name And City Sets'],
  ] },
  { title: 'Players', figures: [
    ['memberships', 'Approved Memberships'], ['pending', 'Pending Requests'],
    ['invites', 'One-Time Invitations In 30 Days'], ['accepted', 'Redeemed From Those Invitations'],
  ] },
  { title: 'Room Cameras', figures: [
    ['cameras', 'Live Camera Tracks'], ['pausedOrStarting', 'Muted Or Starting Cameras'], ['unavailable', 'Rooms Without A Reachable Camera'],
  ] },
  { title: 'Failures', attention: true, figures: [
    ['failedPush', 'Failed Push Jobs In Seven Days'], ['claimFailures', 'Rejected Seat Claims In Seven Days'],
    ['claimConflicts', 'Claim Conflicts'], ['claimErrors', 'Internal Claim Errors'],
  ] },
  { title: 'Support', attention: true, figures: [
    ['support', 'Unresolved Support Reports'], ['reports', 'Pending Reports'],
  ] },
]);

// A figure the report did not return is "Unavailable", never zero: a missing
// camera reading must not look like a healthy room.
export function figureText(report, key) {
  const value = report?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : 'Unavailable';
}

// Sections that need a person: a failure or support figure above zero.
export function attentionCount(report) {
  let total = 0;
  for (const section of OPERATIONS_SECTIONS) {
    if (!section.attention) continue;
    for (const [key] of section.figures) {
      const value = report?.[key];
      if (typeof value === 'number' && value > 0) total += value;
    }
  }
  return total;
}

// Figures added on 2026-12-17 (alert delivery and operational alerts). Kept
// apart from OPERATIONS_SECTIONS, which mirrors the original embedded report
// one for one, so that comparison stays exact.
export const DELIVERY_SECTIONS = Object.freeze([
  { title: 'Alert Delivery', attention: true, figures: [
    ['emailFailed', 'Fallback Emails Failed In Seven Days'], ['opsAlerts', 'Open Operational Alerts'],
    ['claimFailuresHour', 'Rejected Seat Claims This Hour And Last'],
  ] },
  { title: 'Alert Volume', figures: [
    ['emailSent', 'Fallback Emails Accepted In Seven Days'], ['emailSkipped', 'Fallback Emails Not Needed Or Not Allowed'],
    ['cappedPush', 'Updates Kept In The Bell By The Daily Cap'],
  ] },
]);

// The Player Journey section: report.journey from hg_journey_ops(days).
export const JOURNEY_FIGURES = Object.freeze([
  ['listingViews', 'Listing Views'], ['joinRequests', 'Join Requests'], ['approvals', 'Approvals'],
  ['firstRsvp', 'First RSVP'], ['firstSeatLock', 'First Seat Locked'], ['firstCheckIn', 'First Check-In'],
  ['returnedForSecond', 'Returned For A Second Game'],
]);

// Every section that counts toward "needs review", in display order.
export function allAttentionCount(report) {
  let total = attentionCount(report);
  for (const section of DELIVERY_SECTIONS) {
    if (!section.attention) continue;
    for (const [key] of section.figures) {
      const value = report?.[key];
      if (typeof value === 'number' && value > 0) total += value;
    }
  }
  return total;
}

// Share of the previous journey step, for the page. Unavailable, never 0%,
// when either figure is missing or the previous step is zero.
export function journeyRate(journey, index) {
  if (index <= 0) return '';
  const current = journey?.[JOURNEY_FIGURES[index][0]];
  const previous = journey?.[JOURNEY_FIGURES[index - 1][0]];
  if (typeof current !== 'number' || typeof previous !== 'number' || previous <= 0) return '';
  return `${Math.round((current / previous) * 100)}% Of Previous Step`;
}

const DIAGNOSTIC_LABELS = Object.freeze([
  ['pushPermission', 'Push Permission'], ['pushSubscribed', 'Push Subscription'], ['browser', 'Browser'],
  ['browserVersion', 'Browser Version'], ['appVersion', 'App Version'], ['online', 'Online'], ['timeZone', 'Time Zone'],
]);

// Rows for a support case's diagnostics. Only known keys, as text.
export function diagnosticRows(diagnostics) {
  if (!diagnostics || typeof diagnostics !== 'object' || Array.isArray(diagnostics)) return [];
  const rows = [];
  for (const [key, label] of DIAGNOSTIC_LABELS) {
    const value = diagnostics[key];
    if (!['string','boolean','number'].includes(typeof value)) continue;
    rows.push([label, typeof value === 'boolean' ? (value ? 'Yes' : 'No') : redactMessage(String(value))]);
  }
  const errors = Array.isArray(diagnostics.errors) ? diagnostics.errors.filter(e=>typeof e==='string').slice(0, 5).map(redactMessage) : [];
  errors.forEach((message, i) => rows.push([`Recent Error ${i + 1}`, message]));
  return rows;
}

export function incompleteReport(report) {
  return !Array.isArray(report?.review?.safety) || !Array.isArray(report?.review?.ageFlags) ||
    [...OPERATIONS_SECTIONS,...DELIVERY_SECTIONS].some(section=>section.attention &&
      section.figures.some(([key])=>!Number.isSafeInteger(report[key]) || report[key]<0));
}
