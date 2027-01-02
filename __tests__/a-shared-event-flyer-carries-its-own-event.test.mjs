/**
 * The flyer a host shares is drawn from the event behind its table code.
 *
 * Until 2027-01-02 the read asked growth_live_clocks for two columns it does not
 * have. The database refused the read, the route took the refusal for "no such
 * event", and a home game or bar league flyer carried the standard title. The
 * columns are checked by scripts/ci/check-world-hub-schema-contract.mjs; this
 * checks what the flyer does with the row.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { fetchPublicFlyerDataByCode, buildEventFlyerModel } = await import('../pages/api/og/event-flyer.js');

const clock = {
  table_code: 'HG-TUES77', vertical: 'home_games', event_title: 'Tuesday Night At The Garage',
  league_city: 'Plano', league_state: 'TX', cobrand_vendor_name: null, listing_origin: 'host',
  blind_structure: [{ level: 1, smallBlind: 25, bigBlind: 50, minutes: 20 }, { level: 2, smallBlind: 50, bigBlind: 100, minutes: 20 }],
};
const answering = (rows) => async (url) => ({ ok: true, json: async () => (url.includes('/growth_live_clocks?') ? rows : []) });

const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEY: 'test-key' };
/** The flyer drawn from the saved rows, with the route's settings put back afterwards. */
async function flyer(rows) {
  const before = Object.keys(ENV).map((key) => [key, process.env[key]]);
  Object.assign(process.env, ENV);
  try {
    return buildEventFlyerModel({ code: 'HG-TUES77' }, await fetchPublicFlyerDataByCode('HG-TUES77', answering(rows)));
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('a home game flyer carries its own title, town and starting blinds', async () => {
  const model = await flyer([clock]);
  assert.equal(model.eventTitle, 'Tuesday Night At The Garage');
  assert.equal(model.locationLine, 'Plano, TX');
  assert.match(model.stakesOrGoalHeadline, /^STARTING BLINDS 25\/50 /);
});

test('an event with no levels saved keeps its title and claims no blinds', async () => {
  const model = await flyer([{ ...clock, blind_structure: [] }]);
  assert.equal(model.eventTitle, 'Tuesday Night At The Garage');
  assert.doesNotMatch(model.stakesOrGoalHeadline, /BLINDS/);
});
