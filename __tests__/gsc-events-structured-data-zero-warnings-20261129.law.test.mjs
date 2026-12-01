import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deriveEventEndDate,
  deriveOfferValidFrom,
  normalizeEventStructuredData,
} from '../src/lib/seo/eventSchemaHelpers.mjs';
import { buildSeriesSubEventSchema } from '../src/lib/seo/seriesEventSchema.mjs';
import { seriesSchema } from '../src/lib/poker-near-me/seriesSeo.mjs';
import { freerollEventSchema } from '../src/lib/seo/hubPageSchema.js';
import { buildDailyTournamentSchema } from '../src/lib/poker-near-me/structuredData.js';
import { tourSchema } from '../src/lib/seo/tourPageSeo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function assertCompleteGscEventNode(node, label) {
  assert.ok(node && typeof node === 'object', `${label}: node must be an object`);
  assert.ok(node.name && String(node.name).trim(), `${label}: missing name`);
  assert.ok(node.startDate && String(node.startDate).trim(), `${label}: missing startDate`);
  assert.ok(node.endDate && String(node.endDate).trim(), `${label}: missing endDate`);
  assert.ok(
    String(node.endDate) >= String(node.startDate),
    `${label}: endDate (${node.endDate}) must be >= startDate (${node.startDate})`,
  );
  assert.ok(node.description && String(node.description).trim(), `${label}: missing description`);
  const imageStr = typeof node.image === 'string' ? node.image : node.image?.url;
  assert.ok(
    typeof imageStr === 'string' && /^https:\/\//i.test(imageStr),
    `${label}: image must be an absolute https:// URL (got ${JSON.stringify(node.image)})`,
  );
  assert.ok(node.eventStatus, `${label}: missing eventStatus`);
  assert.ok(node.eventAttendanceMode, `${label}: missing eventAttendanceMode`);
  assert.ok(node.location && node.location['@type'], `${label}: missing location`);
  assert.ok(
    node.organizer && node.organizer['@type'] && node.organizer.name,
    `${label}: missing organizer`,
  );
  assert.ok(
    node.performer && node.performer['@type'] && node.performer.name,
    `${label}: missing performer`,
  );
  if (node.offers) {
    const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
    for (const offer of offers) {
      assert.ok(
        offer.validFrom && /^\d{4}-\d{2}-\d{2}/.test(String(offer.validFrom)),
        `${label}: offers missing ISO validFrom (got ${JSON.stringify(offer)})`,
      );
      assert.ok(offer.availability, `${label}: offers missing availability`);
      assert.ok(offer.priceCurrency, `${label}: offers missing priceCurrency`);
      assert.ok(offer.url && /^https:\/\//i.test(String(offer.url)), `${label}: offers missing absolute url`);
    }
  }
}

test('GSC EVENTS LAW 1: eventSchemaHelpers derives valid ISO endDate and offers.validFrom and normalizes sparse Event graphs', () => {
  assert.equal(deriveEventEndDate('2026-11-29T18:00:00'), '2026-11-29T22:00:00');
  assert.equal(deriveEventEndDate('2026-11-29T22:30:00-06:00'), '2026-11-29T23:59:00-06:00');
  assert.equal(deriveEventEndDate('2026-11-29'), '2026-11-29');
  assert.equal(deriveEventEndDate('2026-11-29', '2026-12-05'), '2026-12-05');

  assert.equal(deriveOfferValidFrom('2026-11-29T18:00:00'), '2026-11-29T00:00:00');
  assert.equal(deriveOfferValidFrom('2026-11-29T18:00:00-06:00'), '2026-11-29T00:00:00-06:00');
  assert.equal(deriveOfferValidFrom('2026-11-29'), '2026-11-29');

  const normalized = normalizeEventStructuredData({
    '@type': 'Event',
    name: 'Sunday Deepstack',
    startDate: '2026-11-29T14:00:00',
    location: { '@type': 'Place', name: 'The Lodge Card Club' },
    offers: { '@type': 'Offer', price: 200, priceCurrency: 'USD' },
  });
  assertCompleteGscEventNode(normalized, 'normalizeEventStructuredData');
});

test('GSC EVENTS LAW 2: seriesSchema and buildSeriesSubEventSchema emit all 6+ GSC Event fields on parent EventSeries and every subEvent', () => {
  const sampleSeries = {
    id: 5001388,
    name: 'Gardens Winter Classic',
    venueName: 'The Gardens Casino',
    city: 'Hawaiian Gardens',
    state: 'CA',
    startDate: '2026-12-01',
    mainEventBuyin: 1100,
    events: [
      {
        event_name: 'Event #1 Opening Deepstack',
        start_date: '2026-12-01',
        start_time: '12:00',
        buy_in: 400,
      },
    ],
  };

  const graph = seriesSchema(sampleSeries);
  const seriesNode = graph.find((n) => n['@type'] === 'EventSeries');
  assertCompleteGscEventNode(seriesNode, 'seriesSchema.EventSeries');
  assert.ok(Array.isArray(seriesNode.subEvent) && seriesNode.subEvent.length === 1);
  assertCompleteGscEventNode(seriesNode.subEvent[0], 'seriesSchema.subEvent[0]');

  const directSubs = buildSeriesSubEventSchema(sampleSeries, sampleSeries.events);
  assert.equal(directSubs.length, 1);
  assertCompleteGscEventNode(directSubs[0], 'buildSeriesSubEventSchema[0]');
});

test('GSC EVENTS LAW 3: freerollEventSchema emits complete image, performer, organizer, description, endDate, and offers.validFrom on EventSeries and all 5 daily subEvents', () => {
  const graph = freerollEventSchema();
  const seriesNode = graph.find((n) => Array.isArray(n['@type']) && n['@type'].includes('EventSeries'));
  assertCompleteGscEventNode(seriesNode, 'freerollEventSchema.EventSeries');
  assert.equal(seriesNode.subEvent.length, 5);
  seriesNode.subEvent.forEach((sub, idx) => {
    assertCompleteGscEventNode(sub, `freerollEventSchema.subEvent[${idx}]`);
  });
});

test('GSC EVENTS LAW 4: buildDailyTournamentSchema and tourSchema emit all GSC Event fields with zero missing warnings', () => {
  const schedule = buildDailyTournamentSchema(
    [
      {
        venue_id: 1828,
        venue_name: 'The Lodge Card Club',
        city: 'Round Rock',
        state: 'TX',
        tournament_name: 'Saturday $50K Guaranteed',
        event_date: '2026-11-29',
        start_time: '12:00 PM',
        buy_in: 300,
      },
    ],
    '2026-11-29T00:00:00Z',
    {
      canonical: 'https://smarter.poker/hub/tournaments/this-weekend',
      pageName: 'Poker Tournaments This Weekend',
      pageDescription: 'Live weekend poker tournaments.',
    },
  );
  const firstSportEvent = schedule?.mainEntity?.itemListElement?.[0]?.item;
  assertCompleteGscEventNode(firstSportEvent, 'buildDailyTournamentSchema.item[0]');

  const tourGraph = tourSchema({
    code: 'MSPT',
    name: 'Mid-States Poker Tour',
    stops: [
      {
        name: 'MSPT Venetian',
        venue: 'The Venetian',
        location: 'Las Vegas, NV',
        dates: 'Dec 1-10, 2026',
      },
    ],
  });
  const colPage = tourGraph.find((n) => n['@type'] === 'CollectionPage');
  const stopNode = colPage?.hasPart?.[0];
  assertCompleteGscEventNode(stopNode, 'tourSchema.hasPart[0]');
});

test('GSC EVENTS LAW 5: Weekend Hub, Venue Detail, Home Games, Poker Tours, and SEOHead all enforce zero-warning Event schemas', () => {
  const weekendSrc = read('pages/hub/tournaments/this-weekend.js');
  const venueSrc = read('pages/hub/venues/[id].js');
  const homeSrc = read('pages/hub/home-games/[slug].js');
  const toursSrc = read('pages/hub/poker-tours.js');
  const seoHeadSrc = read('src/components/seo/SEOHead.js');

  // The weekend page builds its events with the shared builder
  // (src/lib/poker-near-me/eventSchema.mjs, 2026-12-01), so the field rules
  // are read there and the page is held to calling it.
  assert.match(weekendSrc, /tournamentEventNode\(/, 'this-weekend.js must build events with the shared tournamentEventNode');
  const sharedEventSrc = read('src/lib/poker-near-me/eventSchema.mjs');
  for (const [label, src] of [
    ['eventSchema.mjs', sharedEventSrc],
    ['venues/[id].js', venueSrc],
    ['home-games/[slug].js', homeSrc],
  ]) {
    assert.match(src, /deriveEventEndDate/, `${label} must derive endDate`);
    assert.match(src, /deriveOfferValidFrom/, `${label} must set offers.validFrom`);
    assert.match(src, /performer:\s*\{/, `${label} must set performer`);
    assert.match(src, /organizer:\s*/, `${label} must set organizer`);
    assert.match(src, /image:\s*/, `${label} must set image`);
    assert.match(src, /description:\s*/, `${label} must set description`);
  }

  assert.doesNotMatch(
    toursSrc,
    /"@type":\s*"EventSeries"/,
    'poker-tours.js ItemList must use SportsOrganization rather than bare EventSeries without startDate/location',
  );
  assert.match(
    seoHeadSrc,
    /normalizeEventStructuredData/,
    'SEOHead normalizeJsonLdGraph must enforce site-wide Event structured data completeness',
  );
});
