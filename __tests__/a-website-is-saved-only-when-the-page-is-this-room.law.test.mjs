import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { firstBusinessPhone } from '../src/lib/growth/pokerLeadEngine.mjs';

// The scraper imports server modules, so the two pure functions are read out of
// the file and run on their own.
const source = readFileSync(new URL('../src/lib/growth/autonomousLeadScraper.server.mjs', import.meta.url), 'utf8');
const cut = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const words = /const GENERIC_VENUE_NAME_WORDS = new Set\(\[[\s\S]*?\]\);/.exec(source)[0];
const context = vm.createContext({});
vm.runInContext(`${words}\n${cut('function extractDistinctiveVenueTokens', '/**')}\n${
  cut('export function pageIsThisVenue', '/**').replace('export ', '')}\nthis.check = pageIsThisVenue;`, context,
  { filename: pathToFileURL('autonomousLeadScraper.server.mjs').href });
const { check } = context;

const katy = { name: '101 Poker Club', address: '20900 Katy Fwy, Suite N-1', phone: '(281) 717-8500' };
const star = { name: 'Lone Star Social', address: '1525 Cypress Creek Road, Suite L', phone: '(512) 294-2647' };
const spades = { name: 'Spades Poker House Baytown', address: '6952 Garth Rd.', phone: '(346) 977-6537' };

test('the four sites saved by mistake on 2026-12-30 are refused', () => {
  assert.equal(check('<title>Harkins Theatres</title> 101 Dalmatians. Showtimes 1:00pm', katy), false);
  assert.equal(check('<title>star | Cambridge Dictionary</title> lone star social: a poker hand', star), false);
  assert.equal(check('<title>Spades | CardGames.io</title> Play Spades, Hearts and Poker free. Baytown house', spades), false);
  assert.equal(check('<title>River</title> casino poker river spirit', { name: 'River Spirit Casino', address: '8330 Riverside Pkwy.', phone: '(918) 995-8183' }), false);
});

test("a room's own page is accepted by its phone or its street", () => {
  assert.equal(check('<h1>101 Poker Club</h1><a href="tel:+12817178500">281.717.8500</a>', katy), true);
  assert.equal(check('<h1>101 Poker Club</h1><p>20900 Katy Freeway, Katy</p>', katy), true);
  assert.equal(check('<h1>Lone Star Social</h1> poker <p>1525 Cypress Creek Rd</p>', star), true);
  assert.equal(check('<h1>101 Poker Club</h1><p>20901 Katy Freeway</p> 281-717-8501', katy), false);
  assert.equal(check('<h1>Other Poker Club</h1> 281-717-8500', katy), false);
  assert.equal(check('<script>101 poker 281-717-8500</script>', katy), false);
  assert.equal(check('', katy), false);
});

test('nothing writes a found website without that proof', () => {
  const resolver = cut('export async function resolveMissingPokerVenueWebsites', 'function getVenueOutreachPriority');
  assert.match(resolver, /if \(!pageIsThisVenue\(probe\.html, venue\)\) continue;/);
  assert.match(resolver, /'id, name, slug, address, phone, /);
  assert.doesNotMatch(resolver, /matchesPreFetch|rssTitleLower/);
});

test('a saved website is replaced only by a page with the club\'s phone or street', async () => {
  // 2026-12-31: a second path "healed" saved websites through this search and
  // replaced three clubs' own sites with the British Council and an affiliate.
  assert.match(source, /const healed = !workedLastTime && \(venue\.phone \|\| venue\.address\) && await discoverVerifiedPokerWebsiteViaBing\(\{/,
    'a room with no phone and no address keeps the link it has');
  assert.equal(source.split("'id, name, slug, address, city, state, website, email, phone, ").length, 3, 'both reads carry the address');

  const page = (body) => ({ ok: true, html: `<title>The Game</title>${body} poker club `.padEnd(500, 'x'), finalUrl: 'https://found.example/' });
  const search = vm.createContext({ pageIsThisVenue: check, URL, AbortSignal, encodeURIComponent, globalThis: {} });
  vm.runInContext(`
    const CRAWLER_USER_AGENT = ''; const PARKED_OR_OFF_TOPIC_HOSTS = [], NEWS_AND_AGGREGATOR_DOMAINS = [], DIRECTORY_AGGREGATOR_DOMAINS = [];
    const POKER_VENUE_HOMEPAGE_SIGNAL_RE = /poker/; const registrableDomainApprox = (h) => h;
    const hostMatchesDomainList = () => false; const isLikelyValidPokerVenueHomepage = () => true;
    const extractDistinctiveVenueTokens = () => ['game']; const extractVisibleTextAndMetaFromHtml = (h) => h;
    const cleanXmlOrHtmlToPlainText = (h) => h; const parseDuckDuckGoOrBingWebResults = () => [{ url: 'https://found.example/', title: 'The Game' }];
    const fetchPublicOrgWebsiteSafe = async () => found; let found;
    ${cut('async function discoverVerifiedPokerWebsiteViaBing', '/**')}
    this.run = (page, venue) => { found = page; return discoverVerifiedPokerWebsiteViaBing({
      query: 'the game', venue, fetchImpl: async () => ({ ok: true, text: async () => '' }) }); };`, search);
  const game = { name: 'The Game', address: '9220 SW Barbur Blvd., Suite 104', phone: '(503) 244-4079' };
  assert.equal(await search.run(page('definite article'), game), null);
  assert.equal(await search.run(page('(503) 244-4079')), null, 'a caller that names no room finds nothing');
  assert.equal((await search.run(page('(503) 244-4079'), game))?.originUrl, 'https://found.example');
});

test('a problem gambling helpline is never a club\'s phone', () => {
  // 2026-12-31: Mad River Poker Club was listed with 1-800-522-4700.
  assert.equal(firstBusinessPhone(['1-800-522-4700', '(937) 555-0142']), firstBusinessPhone(['(937) 555-0142']));
  assert.equal(firstBusinessPhone(['1-800-GAMBLER', '800 426 2537', '+1 (800) 522-4700']), null);
  assert.ok(firstBusinessPhone(['(309) 901-9797']));
  assert.equal(firstBusinessPhone([]), null);
  const reader = source.slice(source.indexOf('// Phone extraction'), source.indexOf('// Geo fallback'));
  assert.equal((reader.match(/firstBusinessPhone\(/g) || []).length, 2);
  assert.match(source, /jsonLdPhone = firstBusinessPhone\(\[telMatch\[1\]\]\)/);
  assert.doesNotMatch(reader, /= normalizePhoneE164\(/);
});
