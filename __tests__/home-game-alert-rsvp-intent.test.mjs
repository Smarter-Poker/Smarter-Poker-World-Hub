import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAlertRsvpIntent } from '../src/lib/home-games/alertRsvpIntent.mjs';

import { homeGamePushActions } from '../src/lib/push/push-actions.mjs';

test('reads the alert link parameters', () => {
  assert.deepEqual(readAlertRsvpIntent('?lineupEvent=e1&rsvpAction=SEAT'), { eventId: 'e1', action: 'seat' });
  assert.deepEqual(readAlertRsvpIntent('?lineupEvent=e1'), { eventId: 'e1', action: '' });
  assert.equal(readAlertRsvpIntent('?rsvpAction=seat'), null);
  assert.equal(readAlertRsvpIntent(''), null);
});

test('fallback and social notification actions survive the trip to the same event board', () => {
  const eventId = '12345678-1234-4123-8123-123456789012';
  for (const path of ['/hub/commander/home-games/12345678-1234-4123-8123-123456789013','/hub/home-games/our-game']) {
    const url = path+'?lineupEvent='+eventId+'#lineup';
    for (const homeIntent of ['new','available','reconfirm','promoted','confirmed','cancelled','changed']) {
      const {actionUrls} = homeGamePushActions({event:'home_game_reminder',homeIntent,url});
      for (const [key,href] of Object.entries(actionUrls)) {
        const link = new URL(href,'https://smarter.poker');
        assert.equal(link.pathname,path);
        assert.equal(link.hash,'#lineup');
        const action = ['details','view'].includes(key) ? '' : key;
        assert.deepEqual(readAlertRsvpIntent(link.search),{eventId,action});
      }
    }
  }
});

test('the fallback does not consume or replace the intended action with a generic RSVP', () => {
  const src = readFileSync(new URL('../pages/hub/commander/home-games/[id].js', import.meta.url), 'utf8');
  assert.match(src,/group.id === id && currentUserId && typeof router.query.lineupEvent/);
  assert.match(src,/<HomeGameLineup groupId=\{group.id\} userId=\{currentUserId\}/);
  assert.doesNotMatch(src,/withoutAlertRsvpParams|decideAlertRsvp|setSelectedRsvpEvent\(decision/);
  const board = readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
  assert.match(board,/readAlertRsvpIntent\(window.location.search\)/);
  assert.match(board,/intent==='ack' && wanted && board\?\.canReserve && !readOnly/);
});
