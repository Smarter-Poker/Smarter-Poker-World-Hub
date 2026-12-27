// EACH OPEN CSP SPIKE HAD A CAUSE (2026-12-25).
//
// eval: the training arena imported card helpers from poker-engine/Deck.js,
// which needs Node's crypto to shuffle. The page therefore downloaded the
// browser copy of crypto, whose util part calls Function(), and the page policy
// refused it on every arena visit (chunk 1126, position 64000).
// properties: the Facebook app on Android asks for its own `properties:` address
// from inside every page it opens. 50 of 50 logged refusals came from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClientImportGraph } from '../scripts/ci/lib/clientImportGraph.mjs';
import { compactReport, fromVisitorsApp, recordCspReports } from '../src/lib/security/cspReports.mjs';
import { errorText } from '../src/lib/push/pushHealthOperationalAlerts.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const NODE_ONLY = /(?:from\s*|require\(\s*|import\(\s*)['"](?:node:)?(?:crypto|stream|util|assert)['"]/;

test('nothing the training arena loads needs a Node module that calls Function()', () => {
  const g = createClientImportGraph(ROOT).walk('src/components/training/GodModeArena.jsx');
  assert.ok(g.files.size > 60, `graph has only ${g.files.size} files; the walker is broken`);
  const rels = [...g.files.keys()].map((f) => g.rel(f));
  assert.ok(rels.includes('src/lib/training/clubArenaTableParity.js'), 'the walk must reach the module that pulled it in');
  assert.deepEqual([...g.files.keys()].filter((f) => NODE_ONLY.test(readFileSync(f, 'utf8'))).map((f) => g.chainTo(f)), []);
});

test('the welcome-back page loads no Node module either', () => {
  const g = createClientImportGraph(ROOT).walk('pages/promo/welcome-back.js');
  assert.ok([...g.files.keys()].some((f) => g.rel(f) === 'src/lib/promoCampaigns/welcomeBackLink.mjs'), 'the walk must reach the offer helpers');
  assert.deepEqual([...g.files.keys()].filter((f) => NODE_ONLY.test(readFileSync(f, 'utf8'))).map((f) => g.chainTo(f)), []);
});

test('the deck still shuffles with crypto and keeps every helper', () => {
  const deck = require('../src/lib/poker-engine/Deck.js');
  const cards = require('../src/lib/poker-engine/cards.js');
  assert.match(readFileSync(resolve(ROOT, 'src/lib/poker-engine/Deck.js'), 'utf8'), /crypto\.randomBytes\(/);
  for (const name of Object.keys(cards)) assert.equal(deck[name], cards[name], name);
  assert.equal(new Set(new deck.Deck().shuffle().dealMultiple(52)).size, 52);
  assert.equal(cards.cardsToString(cards.parseCards('AhTc2d')), 'Ah Tc 2d');
});

const refusal = { disposition: 'enforce', directive: 'connect-src', blocked: 'properties', document: 'https://smarter.poker/auth/signup' };

test('only the properties: address from a Meta app is the visitor\'s own', () => {
  assert.equal(compactReport(refusal, 'Facebook/Android').blocked, 'visitors-app:properties');
  for (const browser of ['Chrome/Android', 'Safari/iOS', 'WebView/Android', 'not reported', undefined]) {
    assert.deepEqual(compactReport(refusal, browser), { disposition: 'enforce', directive: 'connect-src', blocked: 'properties', page: '/auth/signup' });
  }
  for (const other of [{ blocked: 'eval' }, { blocked: 'https://evil.example' }, { directive: 'script-src' }]) {
    assert.equal(fromVisitorsApp({ ...refusal, ...other }, 'Facebook/Android'), false);
  }
});

test('it is still counted, and a spike from any other browser still alerts', async () => {
  const run = async (browser) => {
    const sent = []; const alerts = [];
    await recordCspReports([refusal], {
      reporter: 'a:0123456789abcdef', browser, alertEventKey: () => 'k', recordAlerts: async (e) => alerts.push(...e),
      db: { rpc: async (name, args) => {
        if (name === 'check_rate_limit_strict') return { data: true };
        sent.push(...args.p_reports);
        const hot = args.p_reports.filter((r) => r.disposition === 'enforce');
        return { data: { recorded: 1, alerts: hot.map((r) => ({ shape_key: 's', episode: 'e', directive: r.directive, blocked: r.blocked, pages: [] })) } };
      } },
    });
    return { sent, alerts };
  };
  const app = await run('Facebook/Android');
  assert.equal(app.sent.length, 1);
  assert.equal(app.alerts.length, 0);
  const chrome = await run('Chrome/Android');
  assert.equal(chrome.alerts.length, 1);
});

test('a push-health read that fails without a message says so (alerts 283044, 288761)', () => {
  assert.doesNotMatch(errorText({ message: '' }), /object Object/);
  assert.match(errorText({ message: '', status: 503 }), /503/);
  assert.equal(errorText(new Error('boom')), 'boom');
  assert.equal(errorText('plain'), 'plain');
});
