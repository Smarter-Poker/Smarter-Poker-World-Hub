import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupCameraHost, roomAccess, GROUP_CAMERA_STAFF_ROLES } from '../src/lib/roomLive.mjs';

test('the owner and approved admin co-hosts may run the camera; ordinary members never', () => {
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'o' }), true);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'c', member: { role: 'admin', status: 'approved' } }), true);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'c', member: { role: 'owner' } }), true);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'm', member: { role: 'member', status: 'approved' } }), false);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'c', member: { role: 'admin', status: 'pending' } }), false);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'c', member: { role: 'admin', banned_at: '2026-01-01' } }), false);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: 'c', member: null }), false);
  assert.equal(groupCameraHost({ ownerId: 'o', userId: null }), false);
  assert.deepEqual([...GROUP_CAMERA_STAFF_ROLES], ['owner', 'admin']);
});

function db(member) {
  const rows = {
    commander_home_groups: [{ id: 'g', owner_id: 'o', name: 'Friday', is_active: true }],
    commander_home_members: member ? [{ group_id: 'g', status: 'approved', ...member }] : [],
  };
  return { from(table) {
    const f = [];
    const q = { select: () => q, eq: (k, v) => { f.push(r => r[k] === v); return q; },
      maybeSingle: async () => ({ data: (rows[table] || []).find(r => f.every(p => p(r))) || null, error: null }) };
    return q;
  } };
}

test('roomAccess marks a co-host as host and a member as viewer', async () => {
  const scope = { kind: 'group', id: 'g' };
  const owner = await roomAccess(db(null), scope, 'o');
  assert.equal(owner.host, true); assert.equal(owner.owner, true); assert.equal(owner.ownerId, 'o');
  const cohost = await roomAccess(db({ user_id: 'c', role: 'admin' }), scope, 'c');
  assert.equal(cohost.host, true); assert.equal(cohost.owner, false);
  const member = await roomAccess(db({ user_id: 'm', role: 'member' }), scope, 'm');
  assert.equal(member.host, false);
  assert.equal(await roomAccess(db({ user_id: 'b', role: 'admin', banned_at: 'x' }), scope, 'b'), null);
});

test('the route gates every camera control on access.host and keeps the owner able to watch a co-host broadcast', () => {
  const src = readFileSync(new URL('../pages/api/live/room-camera.js', import.meta.url), 'utf8');
  assert.match(src, /action === 'stop' && !access\.host/);
  assert.match(src, /publish && \(!access\.host \|\| consent !== true\)/);
  assert.match(src, /if \(!access\.host\) return res\.status\(403\)\.json\(\{ error: 'Host Access Required\.' \}\)/);
  assert.equal((src.match(/allowedViewers\(db, scope, secret, [a-z]+, user\.id, access\.ownerId\)/g) || []).length, 2);
});

test('GameDesk offers Stream The Room to staff, not only the owner', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /const stream=row\.staff&&/);
  assert.doesNotMatch(desk, /const stream=row\.owner/);
});
