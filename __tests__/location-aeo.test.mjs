import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocationPaaQuestions, buildLocationFaqJsonLd } from '../src/lib/seo/locationAeo.mjs';

test('buildLocationPaaQuestions generates valid Q&A for state landing pages', () => {
  const questions = buildLocationPaaQuestions({
    stateName: 'Nevada',
    stateCode: 'NV',
    venueCount: 35,
    topVenues: [{ name: 'Bellagio Poker Room', city: 'Las Vegas', has_tournaments: true }, { name: 'Aria Poker Room', city: 'Las Vegas' }],
  });

  assert.ok(Array.isArray(questions));
  assert.equal(questions.length, 5);
  assert.equal(questions[0].question, 'Is Poker Legal In Nevada?');
  assert.equal(questions[1].question, 'How Many Poker Rooms Are In Nevada?');
  assert.ok(questions[1].answer.includes('35 listed poker venues'));
  assert.ok(questions[1].answer.includes('Bellagio Poker Room'));
});

test('buildLocationPaaQuestions generates valid Q&A for city landing pages', () => {
  const questions = buildLocationPaaQuestions({
    stateName: 'Nevada',
    stateCode: 'NV',
    city: 'Las Vegas',
    venueCount: 20,
    topVenues: [{ name: 'Bellagio Poker Room', games_offered: ['NLH'] }],
  });

  assert.ok(Array.isArray(questions));
  assert.equal(questions.length, 3);
  assert.equal(questions[0].question, 'Are There Poker Rooms In Las Vegas, Nevada?');
  assert.ok(questions[0].answer.includes('20 Listed Poker Rooms'));
  assert.ok(questions[1].question, 'Where Can I Play Poker In Las Vegas?');
});

test('buildLocationFaqJsonLd creates Schema.org compliant FAQPage structured data', () => {
  const schema = buildLocationFaqJsonLd({
    stateName: 'Texas',
    stateCode: 'TX',
    city: 'Austin',
    venueCount: 5,
    topVenues: [{ name: 'The Lodge Card Club', games_offered: ['NLH', 'PLO'] }],
    canonicalUrl: 'https://smarter.poker/hub/poker-near-me/in/tx/austin',
  });

  assert.ok(schema);
  assert.equal(schema['@type'], 'FAQPage');
  assert.equal(schema['@id'], 'https://smarter.poker/hub/poker-near-me/in/tx/austin#faq');
  assert.equal(schema.mainEntity.length, 3);
  assert.equal(schema.mainEntity[0]['@type'], 'Question');
  assert.equal(schema.mainEntity[0].acceptedAnswer['@type'], 'Answer');
});

test('a metro page says its rooms are near the city, never in it', () => {
  // Chicago's answer put Rockford Charitable Games and Horseshoe Hammond "In Chicago, Illinois".
  const [schema] = [buildLocationFaqJsonLd({
    stateName: 'Illinois', stateCode: 'IL', city: 'Chicago', venueCount: 13, metro: true,
    topVenues: [{ name: 'Horseshoe Hammond', games_offered: ['NLH'] }], canonicalUrl: 'https://smarter.poker/hub/poker-near-me/in/il/chicago',
  })];
  const text = schema.mainEntity.map((item) => `${item.name} ${item.acceptedAnswer.text}`).join('\n');
  assert.match(text, /13 Listed Poker Rooms Near Chicago, Illinois/);
  assert.doesNotMatch(text, / In Chicago/);
  assert.match(readFileSync(new URL('../src/components/poker-near-me/PokerNearMeLocationPage.jsx', import.meta.url), 'utf8'), /metro: metroPage,/);
});
