import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { toSeoSeries, seriesHeading } from '../src/lib/poker-near-me/seriesSeo.mjs';

const ROOT = process.cwd();

test('Phase 28: toSeoSeries derives distinct venueName from series_uid when DB venue/city columns are null (fixes GSC duplicate canonicals)', () => {
  const dallas = toSeoSeries({
    id: 5001035,
    name: 'Trailblazer Satellite Leaderboard',
    series_uid: 'pa_trailblazer-satellite-leaderboard-texas-card-house-dallas-2026',
    venue_name: null,
    city: null,
    state: null,
    events: [],
  });
  const irving = toSeoSeries({
    id: 5001036,
    name: 'Trailblazer Satellite Leaderboard',
    series_uid: 'pa_trailblazer-satellite-leaderboard-tch-social-las-colinas-irving-2026',
    venue_name: null,
    city: null,
    state: null,
    events: [],
  });
  assert.equal(dallas.venueName, 'Texas Card House Dallas');
  assert.equal(irving.venueName, 'TCH Social Las Colinas Irving');
  assert.notEqual(seriesHeading(dallas), seriesHeading(irving));
  assert.match(seriesHeading(dallas), /Texas Card House Dallas/);
  assert.match(seriesHeading(irving), /TCH Social Las Colinas Irving/);
});

test('Phase 28: pages/hub/series/[id].js uses seriesHeading for H1s and renders SmarterScheduleAlertBar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/hub/series/[id].js'), 'utf8');
  assert.match(src, /seriesHeading\(/);
  assert.match(src, /<SmarterScheduleAlertBar/);
  assert.match(src, /variant="series"/);
});

test('Phase 28: pages/hub/venues/[id].js pads short venue meta descriptions >= 125 chars honestly and wires SmarterScheduleAlertBar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/hub/venues/[id].js'), 'utf8');
  assert.match(src, /description \+= buildVenueOfferSentence\(venue, scheduleCount\);/);
  assert.match(src, /if \(description\.length < 125\)/);
  assert.match(src, /<SmarterScheduleAlertBar/);
  assert.match(src, /variant="venue"/);
});

test('Phase 28: top Bing landing pages (/tools/icm-calculator & /hub/poker-near-me/[pnmTab]) wire above-the-fold SmarterScheduleAlertBar', () => {
  const icmSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/icm-calculator.js'), 'utf8');
  const pnmSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/poker-near-me/[pnmTab].js'), 'utf8');
  const barSrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterScheduleAlertBar.jsx'), 'utf8');
  assert.match(icmSrc, /<SmarterScheduleAlertBar[\s\S]*variant="icm"/);
  assert.match(pnmSrc, /<SmarterScheduleAlertBar[\s\S]*variant="map"/);
  assert.doesNotMatch(barSrc, /[\u2014\u2013]/, 'SmarterScheduleAlertBar must not contain em/en dashes');
});
