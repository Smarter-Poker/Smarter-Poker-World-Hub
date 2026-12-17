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
