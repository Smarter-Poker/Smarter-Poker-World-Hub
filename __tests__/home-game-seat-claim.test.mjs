// A seat claim survives a dropped connection without a second reservation (2026-12-17).
// The server half (a repeated claim returns the same reservation) is proven on
// PostgreSQL 17 in home-game-reliability-postgres.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CLAIM_ATTEMPTS, CLAIM_LABELS, CLAIM_URL, claimIntent, claimOutcome, claimRequest, sendClaim } from '../src/lib/home-games/seatClaim.mjs';

const table = '9b1f6a3e-0000-4000-8000-000000000001';
let minted = 0;
const key = () => 'key-' + (++minted);
const offline = () => Object.assign(new TypeError('Failed to fetch'), {});
const refused = (status, code) => Object.assign(new Error(code), { status, code });

test('one tap is one intent: every attempt carries the same key and the same body', async () => {
  const intent = claimIntent({ tableId: table, seatNumber: '4' }, key);
  assert.equal(intent.key, 'key-' + minted);
  assert.ok(Object.isFrozen(intent));
  const sent = [];
  const outcome = await sendClaim(intent, async request => {
    sent.push(request);
    if (sent.length === 1) throw offline();
    return { success: true, reservationId: 'r-1' };
  });
  assert.deepEqual(outcome, { state: 'confirmed', reservationId: 'r-1' });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1], 'a retry is byte-identical to the first attempt');
  assert.equal(sent[0].key, intent.key);
  assert.equal(sent[0].url, CLAIM_URL);
  assert.deepEqual(JSON.parse(sent[0].body), { tableId: table, seatNumber: 4, isGuest: false });
  // A new tap is a new intent with a new key.
  assert.notEqual(claimIntent({ tableId: table, seatNumber: 4 }, key).key, intent.key);
  assert.deepEqual(claimRequest(intent), sent[0]);
});

test('a claim stays Pending until the server returns a reservation', async () => {
  const states = [];
  let release;
  const answer = new Promise(resolve => { release = resolve; });
  const flight = sendClaim(claimIntent({ tableId: table, seatNumber: 2 }, key), () => answer, { onState: s => states.push(s.state) });
  await Promise.resolve();
  assert.deepEqual(states, ['pending']);
  release({ success: true, reservationId: 'r-2' });
  assert.equal((await flight).state, 'confirmed');
  assert.deepEqual(states, ['pending', 'confirmed']);
  // A 2xx without a reservation id is not a confirmation.
  assert.deepEqual(claimOutcome({ ok: true }), { state: 'pending' });
  assert.equal(CLAIM_LABELS.pending, 'Pending');
});

test('a lost connection is retried, a refusal is final, and an unanswered claim is never called taken', async () => {
  let calls = 0;
  const lost = await sendClaim(claimIntent({ tableId: table, seatNumber: 1 }, key), async () => { calls += 1; throw offline(); });
  assert.deepEqual(lost, { state: 'pending' });
  assert.equal(calls, CLAIM_ATTEMPTS);
  calls = 0;
  const taken = await sendClaim(claimIntent({ tableId: table, seatNumber: 1 }, key), async () => { calls += 1; throw refused(409, 'SEAT_TAKEN'); });
  assert.equal(taken.state, 'taken');
  assert.equal(calls, 1, 'a refusal is not retried');
  const other = await sendClaim(claimIntent({ tableId: table, seatNumber: 1 }, key), async () => { throw refused(403, 'NOT_A_MEMBER'); });
  assert.equal(other.state, 'refused');
  assert.equal(other.code, 'NOT_A_MEMBER');
});

test('a duplicate server answer confirms one reservation, not two', async () => {
  // The server answers a repeated claim with the reservation the player holds.
  const held = new Map();
  const server = async request => {
    const { tableId, seatNumber } = JSON.parse(request.body);
    const seat = tableId + '/' + seatNumber;
    if (!held.has(seat)) held.set(seat, 'r-' + (held.size + 1));
    return { success: true, reservationId: held.get(seat) };
  };
  const intent = claimIntent({ tableId: table, seatNumber: 7 }, key);
  let first = true;
  const outcome = await sendClaim(intent, async request => {
    const body = await server(request);
    if (first) { first = false; throw offline(); } // committed, but the answer was lost
    return body;
  });
  assert.deepEqual(outcome, { state: 'confirmed', reservationId: 'r-1' });
  assert.equal(held.size, 1);
});

test('the lineup and seat picker use the intent, and host moves name the seat they saw', () => {
  const picker = readFileSync(new URL('../src/components/home-games/HomeGamesSeatReservation.jsx', import.meta.url), 'utf8');
  assert.match(picker, /import \{ claimIntent, sendClaim \} from '\.\.\/\.\.\/lib\/home-games\/seatClaim\.mjs'/);
  assert.match(picker, /const intent = claimIntent\(\{ tableId, seatNumber, isGuest \}\);/);
  assert.match(picker, /idempotencyKey: request\.key/);
  assert.match(picker, /'X-Idempotency-Key': idempotencyKey \|\| makeIdemKey\(\)/);
  assert.match(picker, /if \(outcome\.state === 'confirmed'\) return outcome\.reservationId;/);
  const lineup = readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
  assert.match(lineup, /await claimLineupSeat\(input\.table,input\.seat\);/);
  assert.match(lineup, /act\('move',\{reservation,table,seat:Number\(target\),from:\{table:t\.id,seat:seat\.seat\}\}\)/);
  assert.match(lineup, /SEAT_CHANGED:'Seat Status Has Changed\.'/);
});
