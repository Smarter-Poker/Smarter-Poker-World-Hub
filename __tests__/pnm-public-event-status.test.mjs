import assert from 'node:assert/strict';
import test from 'node:test';
import { tournamentEventNode } from '../src/lib/poker-near-me/eventSchema.mjs';
import { seriesSchema, toSeoSeries } from '../src/lib/poker-near-me/seriesSeo.mjs';
import { buildPokerVenueSitemapUrls } from '../src/lib/poker-near-me/sitemapRoutes.js';

const row = { name: 'Winter Open', venue_name: 'Main Room', start_date: '2027-01-10', buy_in: 200 };
const series = { ...row, id: 11, main_event_buyin: 500, events: [{ ...row, event_name: 'Day 1' }] };

test('posted changes preserve the original date without an available offer or promotional description', () => {
  for (const [evidence, status] of [
    [{ status: 'cancelled' }, 'EventCancelled'],
    [{ flags: ['canceled'] }, 'EventCancelled'],
    [{ flags: { cancelled: true }, status: 'scheduled' }, 'EventCancelled'],
    [{ is_postponed: true }, 'EventPostponed'],
    [{ event_status: 'POSTPONED' }, 'EventPostponed'],
    [{ name: 'Winter Open (Cancelled)' }, 'EventCancelled'],
    [{ name: '[Postponed] Winter Open' }, 'EventPostponed'],
  ]) {
    const event = tournamentEventNode({ ...row, ...evidence }, { description: () => 'Register now' });
    assert.equal(event.eventStatus, 'https://schema.org/' + status);
    assert.equal(event.startDate, row.start_date);
    assert.equal(event.offers, undefined);
    assert.doesNotMatch(event.description, /Register now/);
  }
  const unchanged = tournamentEventNode({ ...row, flags: { cancelled: false }, name: 'Not Cancelled' });
  assert.equal(unchanged.eventStatus, 'https://schema.org/EventScheduled');
  assert.equal(unchanged.offers.price, 200);
});

test('series projection preserves a withdrawal through server props and suppresses active child offers', () => {
  for (const [change, status] of [
    [{status:'canceled'}, 'EventCancelled'],
    [{name:'Winter Open - POSTPONED'}, 'EventPostponed'],
  ]) {
    const projected = JSON.parse(JSON.stringify(toSeoSeries({ ...series, ...change })));
    const nodes = seriesSchema(projected);
    const event = nodes.find(n => n['@type'] === 'EventSeries');
    assert.equal(event.eventStatus, 'https://schema.org/' + status);
    assert.equal(event.startDate, series.start_date);
    assert.equal(event.offers, undefined);
    assert.equal(event.subEvent, undefined);
    assert.equal(nodes.some(n => n['@type'] === 'FAQPage'), false);
  }
  const projected = toSeoSeries({ ...series, events: [...series.events,
    { ...row, event_name: 'Day 2 - Canceled' }, { ...row, event_name:'Final', flags:['postponed'] },
    { ...row, event_name:'Private', is_sandbox:true }] });
  assert.deepEqual(projected.events.map(e => e.name), ['Day 1']);
  const event = seriesSchema(projected).find(n => n['@type'] === 'EventSeries');
  assert.equal(event.eventStatus, 'https://schema.org/EventScheduled');
  assert.deepEqual(event.subEvent.map(e => e.name), ['Day 1']);
});

test('a sandbox cannot create a room URL, metro, game or structured event', () => {
  const rooms = [1,2,3,4].map(id => ({ id, name:'Test ' + id, city:'Rosemont', state:'IL',
    venue_type:'casino', latitude:41.98, longitude:-87.87, games_offered:['NLH'], is_sandbox:true }));
  assert.deepEqual(buildPokerVenueSitemapUrls(rooms), []);
  assert.equal(tournamentEventNode(row, {venue:rooms[0]}), null);
  assert.equal(tournamentEventNode({...row,is_sandbox:true}), null);
  assert.equal(toSeoSeries({...series,is_sandbox:true}), null);
  assert.deepEqual(seriesSchema({...toSeoSeries(series),venueFacts:rooms[0]}), []);
});
