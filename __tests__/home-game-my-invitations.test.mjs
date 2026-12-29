import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openInvitations, invitationRequest, invitationTitle, invitationDetail } from '../src/lib/home-games/myInvitations.mjs';

const now = Date.parse('2026-12-17T20:00:00Z');
const offer = { kind: 'seat_offer', id: 'o1', game: 'g1', name: 'Friday', title: 'Friday Game', table: 1, seat: 4, date: '2026-12-18', time: '19:00:00', zone: 'America/Chicago', until: '2026-12-17T20:05:00Z' };
const swap = { kind: 'seat_swap', id: 's1', game: 'g1', seat: 2, table: 1, until: '2026-12-17T20:09:00Z' };
const oneTime = { kind: 'one_time', id: 'i1', name: 'Friday', until: '2026-12-18T20:00:00Z' };

test('keeps only open, well-formed invitations', () => {
  assert.deepEqual(openInvitations([offer, swap, oneTime], now).map((i) => i.id), ['o1', 's1', 'i1']);
  assert.deepEqual(openInvitations([{ ...offer, until: '2026-12-17T19:59:00Z' }, { kind: 'other', id: 'x' }, { ...offer, game: null }, null], now), []);
  assert.deepEqual(openInvitations(undefined), []);
});

test('answers through the existing lineup paths', () => {
  assert.deepEqual(invitationRequest(offer, 'accept'), { p_game: 'g1', p_action: 'accept', p_input: { offer: 'o1' } });
  assert.deepEqual(invitationRequest(offer, 'decline'), { p_game: 'g1', p_action: 'decline', p_input: { offer: 'o1' } });
  assert.deepEqual(invitationRequest(swap, 'accept'), { p_game: 'g1', p_action: 'cmd_accept_swap', p_input: { swap: 's1' } });
  assert.deepEqual(invitationRequest(swap, 'decline'), { p_game: 'g1', p_action: 'cmd_decline_swap', p_input: { swap: 's1' } });
  assert.equal(invitationRequest(oneTime, 'accept'), null, 'one-time keys are never stored; the Messenger link redeems');
  assert.equal(invitationRequest(offer, 'maybe'), null);
});

test('titles and details', () => {
  assert.equal(invitationTitle(offer), 'Seat Offer · Friday Game');
  assert.equal(invitationTitle(swap), 'Seat Swap Request · Home Game');
  assert.equal(invitationTitle(oneTime), 'Invitation To Join · Friday');
  assert.equal(invitationDetail(offer), 'Friday · 2026-12-18 19:00 America/Chicago · Table 1 · Seat 4');
});

test('My Poker Nights shows the invitations from hg_my_nights', () => {
  const page = readFileSync(new URL('../pages/hub/my-poker-nights.js', import.meta.url), 'utf8');
  assert.match(page, /const \{events,rooms,invitations,error,offline,stale,refresh\}=usePokerNights\(userId\)/);
  assert.match(page, /<Invitations list=\{invitations\} refresh=\{refresh\} blocked=\{Boolean\(offline \|\| stale\)\} conflicts=/);
  assert.match(page, /supabase\.rpc\('hg_lineup_action',request\)/);
  const hook = readFileSync(new URL('../src/components/home-games/usePokerNights.js', import.meta.url), 'utf8');
  assert.match(hook, /invitations:Array\.isArray\(data\.invitations\)\?data\.invitations:\[\]/);
});

test('repeated invitations collapse by type and id with the nearest deadline first',()=>{
  assert.deepEqual(openInvitations([oneTime,swap,{...offer,id:''},offer,swap],now),[offer,swap,oneTime]);
});
