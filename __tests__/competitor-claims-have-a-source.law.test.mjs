/**
 * LAW: what we say about another company has a source and a date (2026-12-23).
 *
 * WHAT BROKE. Competitor prices, "None" cells and hardware claims were typed by
 * hand into feature pages, buyer guides, twins, the MCP server and llms files,
 * with no source and no day. A check of 110 of them found 26 wrong, 20 out of
 * date and 35 nobody could support. The same product had three prices on three
 * pages, Equilab was called Windows-only two months after it moved to the
 * browser, and one table printed misconduct allegations with no source at all.
 *
 * THE RULE. src/content/compare/competitors holds one record per competitor:
 * value, https source, day read. Tables are built from it, prices in prose are
 * checked against it, and a record older than 180 days is named here for a recheck.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPETITORS } from '../src/content/compare/competitors/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** Every source file under a folder. Finding none fails, so no loop below can pass by reading nothing. */
function walk(dir) {
  const found = fs.readdirSync(path.join(ROOT, dir), { recursive: true })
    .filter((f) => /\.(js|jsx|mjs|ts|tsx)$/.test(f)).map((f) => path.join(dir, f));
  assert.ok(found.length > 0, `${dir} has source files`);
  return found;
}

const MAX_AGE_DAYS = 180;
const RECORDS = Object.values(COMPETITORS).flatMap((c) =>
  Object.entries(c.facts).map(([key, fact]) => ({ id: c.id, where: `${c.name}: ${key}`, ...fact })));

/** Everything public that names a competitor. */
const SURFACES = [
  ...walk('pages/features'), ...walk('pages/compare'), ...walk('pages/club-commander'), ...walk('pages/api/ai'),
  ...walk('src/content/seo'), ...walk('src/content/commander'), ...walk('src/components/commander'),
  ...walk('src/content/compare').filter((f) => !f.includes('/competitors/')),
  'pages/api/compare-markdown.js', 'src/lib/seo/markdownIngestion.mjs', 'src/lib/seo/outreachEngine.mjs',
  'src/lib/seo/backlinkCatalog.mjs', 'src/lib/mcp/mcpServer.mjs', 'public/llms.txt', 'public/llms-full.txt',
];

const stale = (today) => RECORDS.filter((r) => (Date.parse(today) - Date.parse(r.dateChecked)) / 86400000 > MAX_AGE_DAYS);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (c) => new RegExp(`(^|[^A-Za-z])(${[c.name, ...c.aliases].map(escape).join('|')})([^A-Za-z]|$)`);
const pricesIn = (text) => [...String(text).matchAll(/[$€](?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)].map((m) => m[0]).filter((p) => p !== '$0');
const recordPrices = (c) => new Set(pricesIn(JSON.stringify(c.facts)));

test('every record names an https page, its title and the day it was read', () => {
  assert.ok(RECORDS.length > 80, 'the records were read');
  for (const r of RECORDS) {
    assert.ok(r.value && r.value.length > 2, `${r.where} has a value`);
    assert.match(r.source || '', /^https:\/\/\S+$/, `${r.where} needs an https source`);
    assert.ok(r.sourceTitle, `${r.where} names its source`);
    assert.match(r.dateChecked || '', /^\d{4}-\d{2}-\d{2}$/, `${r.where} needs the day it was read`);
    assert.ok(Date.parse(r.dateChecked) <= Date.now() + 86400000, `${r.where} was read in the future`);
    assert.doesNotMatch(r.value, /[\u2014\u2013~]/, `${r.where} house style`);
  }
});

test(`records older than ${MAX_AGE_DAYS} days are named, without blocking a release`, (t) => {
  // Pages print the day each record was read, so an old one is honest. A date on
  // the calendar must never stop every unrelated release of the site.
  for (const r of stale(new Date().toISOString().slice(0, 10))) {
    t.diagnostic(`RECHECK ${r.where} (read ${r.dateChecked}) ${r.source}`);
  }
  assert.equal(stale('2099-01-01').length, RECORDS.length, 'the age check can name a record');
});

test('a competitor price in public copy is a price in that competitor\'s record', () => {
  const problems = [];
  for (const file of SURFACES) {
    read(file).split('\n').forEach((line, i) => {
      if (!/[$€]\d/.test(line) || /^\s*(\*|\/\/)/.test(line) || /typicalBuyInRange/.test(line)) return;
      // One claim at a time: a sentence, a table cell or a string.
      for (const part of line.split(/(?<=[.;?!])\s|\s\|\s|'\s*,\s*'|, (?:While|Whereas|whereas|while|And Deepsolver|DTO Cash) /)) {
        const named = Object.values(COMPETITORS).filter((c) => names(c).test(part));
        if (!named.length || /Club Commander|Smarter\.Poker (Is|Costs)/.test(part)) continue;
        const known = new Set(named.flatMap((c) => [...recordPrices(c)]));
        for (const price of pricesIn(part)) {
          if (!known.has(price)) problems.push(`${file}:${i + 1} says ${price} about ${named.map((c) => c.name).join(' / ')}, which has no such record`);
        }
      }
    });
  }
  assert.deepEqual(problems, []);
});

test('the sourced comparison pages and the records agree on price', async () => {
  const { PRODUCTS } = await import('../src/content/compare/pages.js');
  for (const c of Object.values(COMPETITORS)) {
    for (const product of Object.values(PRODUCTS).filter((p) => !p.own && names(c).test(p.name))) {
      for (const price of pricesIn(JSON.stringify(product.facts))) {
        assert.ok(recordPrices(c).has(price), `${product.name} is ${price} in compare/facts.js but not in its record`);
      }
    }
  }
});

test('a feature comparison is built from the records, on the page and in its twin', async () => {
  const featurePages = walk('pages/features');
  assert.ok(featurePages.length >= 15, 'found the feature pages');
  for (const file of featurePages) {
    const inline = (read(file).match(/headers: \[[^\]]*\]/g) || []).filter((h) => Object.values(COMPETITORS).some((c) => names(c).test(h)) || /Meetup|HomePokerGames|Pokerface|Instagram|TikTok|Poker Trainer|DownCount|Legacy/.test(h));
    assert.deepEqual(inline, [], `${file}: put the table in src/content/compare/tables, where a cell is a record`);
  }
  const twins = await import('../src/lib/seo/markdownIngestion.mjs');
  const text = Object.entries(twins).filter(([n]) => /^render\w+Markdown$/.test(n)).map(([, f]) => { try { return f(); } catch { return ''; } }).join('\n');
  for (const file of walk('src/content/compare/tables').filter((f) => !f.endsWith('build.mjs'))) {
    const { default: table } = await import(`../${file}`);
    assert.ok(table.checked.sources.length >= 1 && table.checked.label.startsWith('Competitor Details Checked '), `${file} shows its sources`);
    for (const row of table.rows) assert.ok(text.includes(`| ${row.join(' | ')} |`), `${file}: the twin prints "${row[0]}"`);
    assert.ok(text.includes(table.checked.label), `${file}: the twin shows the day`);
  }
});

/** A cell under or beside a competitor's name is that competitor's record. */
function checkMatrix(where, columns, rows) {
  const problems = [];
  const owner = (label) => Object.values(COMPETITORS).find((c) => [c.name, ...c.aliases].includes(label));
  const values = (c) => new Set(Object.values(c.facts).map((f) => f.value));
  for (const row of rows) {
    const rowOwner = owner(row[0]);
    row.forEach((cell, i) => {
      const c = i > 0 && (rowOwner || owner(columns[i]));
      if (c && !values(c).has(cell)) problems.push(`${where}: "${cell}" about ${c.name} has no record`);
    });
  }
  return problems;
}

test('a guide\'s "None", "No" or "Only" about a competitor is a record, never typed', async () => {
  const problems = [];
  for (const [file, list] of [['aiFanOutWave1Guides', 'AI_FANOUT_WAVE1_LIST'], ['aiFanOutWave2Guides', 'AI_FANOUT_WAVE2_LIST']]) {
    const guides = (await import(`../src/content/seo/${file}.mjs`))[list];
    for (const g of guides) {
      problems.push(...checkMatrix(g.slug, g.matrixColumns, g.matrixRows));
      const compares = g.matrixRows.some((r) => Object.values(COMPETITORS).some((c) => c.aliases.includes(r[0])))
        || g.matrixColumns.some((h) => Object.values(COMPETITORS).some((c) => c.aliases.includes(h)));
      if (compares && !g.checked?.sources?.length) problems.push(`${g.slug} compares products but shows no dated sources`);
    }
  }
  const { COMMANDER_PAGES } = await import('../src/content/commander/seoCatalog.mjs');
  for (const [slug, column] of [['vs-bravo-poker-live', 'Bravo'], ['migrate-from-bravo-poker-live', 'Bravo'], ['vs-pokeratlas-tablecaptain', 'TableCaptain'], ['migrate-from-pokeratlas-tablecaptain', 'TableCaptain']]) {
    const page = COMMANDER_PAGES.find((p) => p.slug === slug);
    problems.push(...checkMatrix(slug, ['Feature', column], page.comparisonRows.map((r) => [r.feature, r.competitor])));
    if (!page.checked?.sources?.length) problems.push(`${slug} shows no dated sources`);
  }
  assert.deepEqual(problems, []);
  assert.equal(checkMatrix('proof', ['Feature', 'Equilab'], [['Devices', 'Windows Only']]).length, 1, 'the check can fail');
});

test('the compare index and the hub pages read competitor cells from the records', () => {
  const index = read('pages/compare/index.js');
  for (const table of index.split('<table').slice(1).map((t) => t.split('</table>')[0])) {
    if (table.split('</thead>')[0].match(/<th /g).length < 3) continue;
    for (const row of table.split('<tbody>')[1].split('</tr>').filter((r) => r.includes('<td'))) {
      const last = row.slice(row.lastIndexOf('<td')).replace(/^<td[^>]*?}}>/, '').split('</td>')[0];
      assert.ok(last.includes('.facts.') || last === 'Browser Version, Or An Optional Windows Download', `compare index: "${last}" is typed, not a record`);
    }
  }
  assert.match(index, /<CompetitorSources checked=/);
  for (const file of walk('src/content/compare/hubs').filter((f) => !f.endsWith('build.mjs'))) {
    const slug = path.basename(file, '.mjs');
    const page = read(`pages/compare/${slug}.js`);
    assert.match(page, /\.\.\.rivals\.options/, `${slug} lists the hub's records`);
    assert.match(page, /<CompetitorSources checked=\{rivals\.checked\}/, `${slug} shows its sources`);
    assert.doesNotMatch(page, /rank: [2-9],/, `${slug} types no competitor of its own`);
    assert.ok(read('pages/api/compare-markdown.js').includes(`compare/hubs/${slug}.mjs`), `${slug} twin reads the same records`);
  }
});

test('no page ships every competitor to the browser', () => {
  const index = /compare\/competitors\/index\.mjs/;
  for (const file of [...walk('pages').filter((f) => !f.startsWith('pages/api/')), ...walk('src/components')]) {
    assert.doesNotMatch(read(file), index, `${file}: import the competitors it names, one file each`);
  }
  assert.doesNotMatch(read('src/content/commander/seoCatalog.mjs'), index, 'the catalog ships to the browser');
});

/** Claims we removed because nothing supported them. None of these may come back. */
const REMOVED = [
  [/Third-Party Allegations/i, 'an allegation with no source'],
  [/\$5,000\+? (Upfront|On-Premise)|\$10,000\+ Legacy|\$6(50|,?500)\+? ?(Proprietary|On-Prem)|\$500 To \$850|legacyServerHardware|legacyPerTvBox|6500 \+ tv/i, 'an invented hardware price for another system'],
  [/On-Prem(ise)? (Windows )?(Server & Display|Servers? And (Proprietary|Locked))|Yes \(On-Prem|High \(On-Prem|Proprietary (Boxes Required|Hardware Contracts|Display Box Hardware)|Requires Proprietary/i, 'an unsupported hardware claim'],
  [/Not Accessible Or Practical For/i, 'a claim that a product does not suit a kind of room'],
  [/Banned In Most US|Must Deposit \$20|250MB Executable/i, 'an unsupported claim about real-money sites'],
  [/Burns Through Gold|Consumes Gold|Run Out Of Gold|Force Hosts To Buy|Gold Packs Required|Paid In-App Host Gold/i, 'an unsupported claim about hosting costs'],
  [/Frequently Hallucinate|App Store Takedown Risk|Enterprise Contracts Only|Costly Diamond|Manual Spreadsheets'?, '?Manual/i, 'an unsupported negative claim'],
  [/Windows[- ]Only (Desktop|Equilab|Installs)|Equilab \(Windows Only\)|Free But Windows Only|\$100[- ](To |to )?\$?300/i, 'an out-of-date claim about Equilab or ICMIZER'],
];

test('the removed claims stay removed', () => {
  const back = [];
  for (const file of SURFACES) {
    const text = read(file);
    for (const [pattern, why] of REMOVED) {
      const hit = text.match(pattern);
      if (hit) back.push(`${file}: "${hit[0]}" is ${why}`);
    }
  }
  assert.deepEqual(back, []);
});
