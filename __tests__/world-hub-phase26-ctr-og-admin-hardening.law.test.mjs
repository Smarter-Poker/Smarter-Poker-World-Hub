import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { needsEmailRepair } from '../src/lib/acquisition/emailValidation.mjs';
import ogPokerIqHandler from '../pages/api/og/poker-iq.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 26: /api/og/poker-iq renders escaped 1200x630 SVG with bounded score and public edge cache', () => {
  const headers = {};
  let statusCode = 0;
  let sentBody = '';
  const res = {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { statusCode = code; return this; },
    send(body) { sentBody = String(body); return this; },
    json(body) { sentBody = JSON.stringify(body); return this; },
  };

  ogPokerIqHandler(
    { method: 'GET', query: { score: '96', verdict: 'Solver <script>Approved</script>', spot: '18 BB Final Table' } },
    res,
  );

  assert.equal(statusCode, 200);
  assert.match(headers['content-type'], /image\/svg\+xml/);
  assert.match(headers['cache-control'], /s-maxage=86400/);
  assert.match(sentBody, /96\/100/);
  assert.ok(!sentBody.includes('<script>'), 'Must XML-escape untrusted query params');
});

test('Phase 26: needsEmailRepair flags pre-Phase-24 typo accounts like derrick170.ds@gmail', () => {
  const broken = needsEmailRepair('derrick170.ds@gmail');
  assert.equal(broken.needsRepair, true);
  assert.equal(broken.suggestion, 'derrick170.ds@gmail.com');

  const healthy = needsEmailRepair('player@gmail.com');
  assert.equal(healthy.needsRepair, false);
  assert.equal(healthy.suggestion, null);
});

test('Phase 26: dynamic city CTR metadata, GOAT quiz viral share, and admin KINGS CLUB invite funnel wiring exist', () => {
  const cityPage = read('pages/daily-tournaments/[state]/[city].js');
  assert.match(cityPage, /lowestBuyIn/);
  assert.match(cityPage, /What Is The Lowest Buy-In Daily Poker Tournament In/);
  assert.match(cityPage, /starting from \$/);

  const goatQuiz = read('src/components/seo/SmarterGoatBraceletSpotQuiz.jsx');
  assert.match(goatQuiz, /goat-quiz-share-cta/);
  assert.match(goatQuiz, /goat-quiz-sms-group-cta/);
  assert.match(goatQuiz, /sms:&body=/);

  const adminApi = read('pages/api/admin/auth-health-data.js');
  assert.match(adminApi, /club_invite_chip_offers/);
  assert.match(adminApi, /kingsClubInvites/);
});
