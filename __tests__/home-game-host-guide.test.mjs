// The public host guide (2026-12-18).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOST_GUIDE_FAQ, HOST_GUIDE_PATH, HOST_GUIDE_SECTIONS } from '../src/lib/home-games/hostGuide.mjs';

test('the guide covers every topic hosts ask about and states the rules plainly', () => {
  const ids = HOST_GUIDE_SECTIONS.map((s) => s.id);
  for (const id of ['start', 'seats', 'alerts', 'rules', 'money', 'law', 'safety', 'after']) assert.ok(ids.includes(id), id);
  const text = JSON.stringify(HOST_GUIDE_SECTIONS) + JSON.stringify(HOST_GUIDE_FAQ);
  assert.match(text, /may not take a rake/);
  assert.match(text, /not legal advice/);
  assert.match(text, /call 911 first/);
  assert.doesNotMatch(text, /[\u2013\u2014]/);
});

test('the page renders the shared content, is in the sitemap and is linked from host setup', () => {
  assert.equal(HOST_GUIDE_PATH, '/hub/home-games/host-guide');
  const page = readFileSync(new URL('../pages/hub/home-games/host-guide.js', import.meta.url), 'utf8');
  assert.match(page, /HOST_GUIDE_SECTIONS\.map/);
  assert.match(page, /'@type': 'FAQPage'/);
  assert.match(page, /<PnmImageHeader route="home-games"/);
  assert.match(readFileSync(new URL('../pages/sitemap.xml.js', import.meta.url), 'utf8'), /path: '\/hub\/home-games\/host-guide'/);
  assert.match(readFileSync(new URL('../pages/hub/commander/home-games/create.js', import.meta.url), 'utf8'), /href="\/hub\/home-games\/host-guide"/);
});

test('city pages list only public, visible groups', () => {
  const city = readFileSync(new URL('../pages/hub/home-games/in/[state]/[city].js', import.meta.url), 'utf8');
  assert.match(city, /isGroupPubliclyVisible/);
});
