import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  organizerId, organizerAuthLinks, organizerDetails, organizerProof, readOrganizerInvite,
  registrationPath, organizerSsoUrl, lookAtOrganizerInvite, rememberInvitedEmail,
} from '../src/components/poker-near-me/organizerInviteClient.mjs';

const require = createRequire(import.meta.url);
const { ORGANIZER_PROOF_SCRIPT } = require('../src/lib/security/inlineScripts.js');
const id = 'da778c19-a310-449d-b201-2101aacc1e32';
const otherId = 'da778c19-a310-449d-b201-2101aacc1e33';
const claim = '/hub/poker-near-me/claim-venue';
const organizer = '?organizer=' + id;
const proof = 'dc'.repeat(32);
const next = '/commander/register' + organizer;
const registration = 'https://commander.smarter.poker' + next;
const contact = { name: 'A. Sample', phone: '+1 (555) 010-2222', confirmed: true };
const receipt = { success: true, kind: 'venue', listing: { name: 'Example Room' }, email: 'sandbox@example.org' };

function capture({ pathname = claim, search = organizer, hash = '#proof=' + proof, blocked = false } = {}) {
  const store = new Map();
  const location = { pathname, search, hash, replace(value) { this.destination = value; } };
  const win = { location, URLSearchParams,
    history: { state: { id: 1 }, replaceState(state, title, value) {
      assert.equal(state, this.state);
      location.destination = value;
    } },
    get sessionStorage() {
      if (blocked) throw Error('Blocked');
      return { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) };
    },
  };
  runInNewContext(ORGANIZER_PROOF_SCRIPT, win);
  return win;
}

test('the invitation proof leaves the address before app scripts and stays in this tab for that invitation only', () => {
  const doc = readFileSync(new URL('../pages/_document.js', import.meta.url), 'utf8');
  assert.ok(doc.includes("ctx.pathname === '" + claim + "'"));
  assert.ok(doc.indexOf('__html: ORGANIZER_PROOF_SCRIPT') < doc.indexOf('<NextScript'));
  const win = capture();
  assert.equal(win.location.destination, claim + organizer);
  assert.equal(organizerProof(id, win), proof);
  assert.equal(organizerProof(otherId, win), null);
  organizerProof(id, win, true);
  assert.equal(organizerProof(id, win), null);
  const blocked = capture({ blocked: true });
  assert.equal(blocked.location.destination, claim + organizer);
  assert.equal(organizerProof(id, blocked), null);
  assert.equal(capture({ pathname: '/hub' }).location.destination, undefined);
  assert.equal(capture({ hash: '#other' }).location.destination, undefined);
  assert.equal(organizerProof(id, capture({ hash: '#proof=' + proof + '&x=1' })), null);
  assert.equal(organizerProof(id, capture({ search: organizer + '&organizer=' + otherId })), null);
});

test('sign-in and signup preserve only one canonical invitation ID', () => {
  for (const invalid of [[id], id + '&x=1', '', null, id + '#proof=' + proof]) {
    assert.equal(organizerId(invalid), null);
    assert.equal(organizerAuthLinks(invalid), null);
  }
  const links = organizerAuthLinks(id.toUpperCase());
  for (const key of ['login', 'signup']) {
    assert.equal(links[key], '/auth/' + key + '?redirect=' + encodeURIComponent(claim + organizer));
  }
});

test('acceptance requires contact details and affirmative organizer authority', () => {
  for (const bad of [{ name: '  ' }, { name: 'x'.repeat(121) }, { confirmed: 'true' }, { confirmed: false },
    { phone: '123456' }, { phone: '1234567890123456' }, { phone: '555-INVALID' }]) {
    assert.equal(organizerDetails({ ...contact, ...bad }), null);
  }
  assert.deepEqual(organizerDetails({ ...contact, name: '  A. Sample ', email: 'other@example.org' }), contact);
});

test('preview and acceptance send bounded fields to the fixed endpoint and never trust local ownership or email', async () => {
  const requests = [];
  const handler = async (url, init) => {
    assert.equal(url, '/api/public/venue/organizer-invite');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers.Authorization, 'Bearer fixture');
    const body = JSON.parse(init.body);
    requests.push(body);
    return Response.json({ ...receipt, status: body.action === 'accept' ? 'accepted' : 'pending' });
  };
  const request = { id, proof, token: 'fixture' };
  await readOrganizerInvite(request, handler);
  await readOrganizerInvite({ ...request, contact: { ...contact, owner: true, email: 'other@example.org', id: otherId } }, handler);
  assert.deepEqual(requests, [{ id, proof, action: 'preview' }, { id, proof, action: 'accept', ...contact }]);
  await assert.rejects(readOrganizerInvite({ id }, handler), { status: 401 });
  await assert.rejects(readOrganizerInvite({ ...request, contact: {} }, handler));
  assert.equal(requests.length, 2);
});

test('unacknowledged acceptance never succeeds, while a fresh user-specific read can recover a receipt', async () => {
  const request = { id, proof, token: 'fixture', contact };
  for (const reply of [{}, { ...receipt, status: 'pending' }, { ...receipt, status: 'unknown' },
    { ...receipt, status: 'accepted', email: '' }, { ...receipt, status: 'accepted', kind: 'unknown' }]) {
    await assert.rejects(readOrganizerInvite(request, async () => Response.json(reply)));
  }
  await assert.rejects(readOrganizerInvite(request, async () => Response.json({ success: false, error: 'Expired' }, { status: 410 })),
    { status: 410, confirmedRefusal: true });
  const result = await readOrganizerInvite({ id, token: 'fixture' }, async (_, init) => {
    assert.deepEqual(JSON.parse(init.body), { id, action: 'preview' });
    return Response.json({ ...receipt, status: 'accepted' });
  });
  assert.equal(result.status, 'accepted');
});

test('Commander handoff binds the session and the exact organizer and cannot carry a redirect or proof', () => {
  const sso = 'https://commander.smarter.poker/auth/sso?uid=fixture&token=mock';
  const href = organizerSsoUrl(id, registration, 'fixture', sso + '&redirect=https://example.org&proof=' + proof);
  assert.equal(href, 'https://commander.smarter.poker/auth/sso?token=mock&uid=fixture&organizer=' + id);
  assert.equal(registrationPath(id, next), next);
  for (const bad of [registration + '&other', registration.replace(id, otherId), '//example.org', undefined]) {
    assert.equal(organizerSsoUrl(id, bad, 'fixture', sso), null);
  }
  for (const bad of [sso.replace('fixture', 'wrong'), sso.replace('.poker', '.poker.invalid'), sso.replace('https:', 'http:'),
    sso.replace('/auth/sso', '/other'), sso.replace('mock', ''), '/local', null]) {
    assert.equal(organizerSsoUrl(id, registration, 'fixture', bad), null);
  }
});

test('the invitation stays private while the public claim page remains indexable', () => {
  const source = readFileSync(new URL('../pages/hub/poker-near-me/claim-venue.js', import.meta.url), 'utf8');
  assert.ok(source.includes('name="robots" content={organizer !== undefined ? \'noindex,nofollow\' : \'index,follow\'}'));
});

test('the private link shows its own listing before sign-in and fills in the invited address', async () => {
  const seen = { ...receipt, id, status: 'pending' };
  const answer = await lookAtOrganizerInvite({ id, proof }, async (url, init) => {
    assert.equal(url, '/api/public/venue/organizer-invite');
    assert.equal(init.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(init.body), { id, action: 'look', proof });
    return Response.json(seen);
  });
  assert.equal(answer.listing.name, 'Example Room');
  let asked = 0;
  const count = async () => { asked += 1; return Response.json({ ...seen, id: otherId }); };
  assert.equal(await lookAtOrganizerInvite({ id, proof: null }, count), null);
  assert.equal(asked, 0, 'no proof, no request');
  assert.equal(await lookAtOrganizerInvite({ id, proof }, count), null, 'another invitation is refused');
  assert.equal(await lookAtOrganizerInvite({ id, proof }, async () => new Response('{}', { status: 503 })), null);
  assert.equal(await lookAtOrganizerInvite({ id, proof }, async () => { throw new Error('offline'); }), null, 'sign-in still works');
  const store = {};
  rememberInvitedEmail('info@example.org', { sessionStorage: { setItem: (k, v) => { store[k] = v; } } });
  assert.deepEqual(store, { signup_email_prefill: 'info@example.org', login_email_prefill: 'info@example.org' });
  const { organizerPreview } = await import('../src/lib/poker-near-me/organizerInviteServer.mjs');
  const calls = [];
  const db = (data, error = null) => ({ rpc: async (name, args) => { calls.push([name, args]); return { data, error }; } });
  assert.equal((await organizerPreview(db(null), { id, proof })).status, 403);
  assert.equal((await organizerPreview(db(null), { id, proof: 'short' })).status, 400);
  assert.equal((await organizerPreview(db(null, { code: 'PGRST202' }), { id, proof })).status, 503);
  const ok = await organizerPreview(db({ id, kind: 'venue', listing: { name: 'Example Room' }, email: 'a@b.co', expiresAt: 'x' }), { id, proof });
  assert.equal(ok.body.status, 'pending');
  assert.ok(calls.every(([name, args]) => name === 'organizer_invite_preview' && args.p_hash !== proof), 'only a digest of the proof is sent');
});
