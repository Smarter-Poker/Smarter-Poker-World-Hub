import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAlertRsvpIntent, decideAlertRsvp, withoutAlertRsvpParams } from '../src/lib/home-games/alertRsvpIntent.mjs';

const now = new Date(2026, 11, 17, 12, 0, 0);
const events = [
  { id: 'e1', scheduled_date: '2026-12-20', status: 'scheduled' },
  { id: 'e2', scheduled_date: '2026-12-10', status: 'scheduled' },
  { id: 'e3', scheduled_date: '2026-12-21', status: 'cancelled' },
  { id: 'e4', scheduled_date: '2026-12-17', status: 'confirmed' },
];
const intent = (eventId, action = 'seat') => ({ eventId, action });

test('reads the alert link parameters', () => {
  assert.deepEqual(readAlertRsvpIntent('?lineupEvent=e1&rsvpAction=SEAT'), { eventId: 'e1', action: 'seat' });
  assert.deepEqual(readAlertRsvpIntent('?lineupEvent=e1'), { eventId: 'e1', action: '' });
  assert.equal(readAlertRsvpIntent('?rsvpAction=seat'), null);
  assert.equal(readAlertRsvpIntent(''), null);
});

test('an approved member opens the dialog for an upcoming game', () => {
  const d = decideAlertRsvp({ intent: intent('e1'), events, isHost: false, membershipStatus: 'approved', now });
  assert.equal(d.open, true);
  assert.equal(d.event.id, 'e1');
  assert.equal(decideAlertRsvp({ intent: intent('e4', ''), events, isHost: false, membershipStatus: 'approved', now }).open, true);
});

test('hosts, non-members, past, cancelled, unknown and acknowledgement links never open it', () => {
  const base = { events, now };
  assert.equal(decideAlertRsvp({ ...base, intent: intent('e1'), isHost: true, membershipStatus: 'approved' }).reason, 'host');
  for (const status of ['pending', 'banned', undefined]) {
    assert.equal(decideAlertRsvp({ ...base, intent: intent('e1'), isHost: false, membershipStatus: status }).reason, 'not_member');
  }
  assert.equal(decideAlertRsvp({ ...base, intent: intent('e2'), isHost: false, membershipStatus: 'approved' }).reason, 'past');
  assert.equal(decideAlertRsvp({ ...base, intent: intent('e3'), isHost: false, membershipStatus: 'approved' }).reason, 'cancelled');
  assert.equal(decideAlertRsvp({ ...base, intent: intent('zz'), isHost: false, membershipStatus: 'approved' }).reason, 'unknown_event');
  assert.equal(decideAlertRsvp({ ...base, intent: intent('e1', 'ack'), isHost: false, membershipStatus: 'approved' }).reason, 'acknowledgement');
});

test('the parameters are removed and everything else is kept', () => {
  assert.equal(withoutAlertRsvpParams('/hub/commander/home-games/g1?lineupEvent=e1&rsvpAction=seat&tab=x#lineup'), '/hub/commander/home-games/g1?tab=x#lineup');
  assert.equal(withoutAlertRsvpParams('/hub/commander/home-games/g1?lineupEvent=e1'), '/hub/commander/home-games/g1');
});

test('the group page wires the helper before its early returns and replaces the URL without a reload', () => {
  const src = readFileSync(new URL('../pages/hub/commander/home-games/[id].js', import.meta.url), 'utf8');
  const effect = src.indexOf('decideAlertRsvp(');
  assert.ok(effect > 0, 'the page calls decideAlertRsvp');
  assert.ok(effect < src.indexOf('if (loading) {'), 'the effect sits before the early returns');
  assert.match(src, /window\.history\.replaceState\([^)]*withoutAlertRsvpParams/);
  assert.match(src, /setSelectedRsvpEvent\(decision\.event\)/);
});
