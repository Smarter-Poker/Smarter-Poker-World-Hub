// A-FIX-CANNOT-LAND-IN-ONE-COPY-ONLY-1
//
// No source file under src/ or pages/ is a copy of another, unless the pair is
// listed below with the reason it has to be a copy, and a listed copy cannot
// drift from its twin.
//
// Why: the messenger "y" bug (docs/messenger/ROOT-CAUSE-AND-HARDENING-LEDGER.md)
// lived in two byte-identical files, src/lib/messengerContinuity.mjs and
// src/components/messenger/dock/messengerContinuity.mjs. A fix in one leaves
// the bug alive in the other, and nothing says there is another. The same
// sweep (2026-12-21) found the hub page summaries kept twice, in the page
// component (what a visitor's page shows) and in src/lib/seo/hubPageSummariesData.js
// (what the .md routes, the MCP server and the crawler corpus read): they had
// already drifted. Crawlers were told Diamonds are "A Promotional Rewards
// Currency" while every other page says "Play-Money Virtual Currency With No
// Cash Value", crawlers missed eight Training links, and the page still showed
// the Home Game Director payouts as "Automatic Top-3 Or Top-4 Splits" after the
// calculator audit (src/content/corrections/F2.mjs) corrected them.
//
// How copies are found: each file's text with comments and whitespace removed
// is compared; files whose code is the same are a copy even when their
// comments differ. Files with almost no code (an empty `export default {}`)
// are ignored.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = /\.(js|jsx|mjs|cjs|ts|tsx|css)$/;
const MIN_CODE_CHARS = 40;

// Groups of files that may be copies of each other. `byteIdentical: true`
// also requires the files to stay byte-for-byte the same, so a fix cannot
// land in one copy only.
const ALLOWED_COPIES = [
    {
        files: ['src/components/messenger/dock/messengerContinuity.mjs', 'src/lib/messengerContinuity.mjs'],
        byteIdentical: true,
        why: 'The floating dock keeps its own copy of the continuity controller (src/components/messenger/dock/** is owned by the dock lane and is mirrored into Club Arena). Until the dock imports src/lib, the two files must stay byte-identical: the "y" draft bug lived in both.',
    },
    {
        files: ['src/components/messenger/dock/messengerSendOperation.mjs', 'src/lib/messengerSendOperation.mjs'],
        byteIdentical: true,
        why: 'Same as the continuity controller: the dock keeps its own copy of the send operation, which must stay byte-identical to the full page copy.',
    },
    {
        files: [
            'pages/api/poker/create-tables.js', 'pages/api/poker/finalize-series.js', 'pages/api/poker/full-import.js',
            'pages/api/poker/import-fresh-data.js', 'pages/api/poker/nuclear-import.js', 'pages/api/poker/seed-database.js',
            'pages/api/poker/seed.js', 'pages/api/poker/setup-venue-scraping.js',
        ],
        byteIdentical: false,
        why: 'Retired one-time setup routes. Each is its own URL kept answering 410 so an old caller is told plainly; the body is four lines with no logic, so there is nothing a fix could miss.',
    },
    {
        files: [
            'pages/api/emergency/create-sports-table.js', 'pages/api/system/init.js',
            'pages/api/system/publish-content.js', 'pages/api/system/setup-account.js',
        ],
        byteIdentical: false,
        why: 'Retired one-time scripts, each its own URL answering 410 with no logic; same reason as the retired setup routes.',
    },
];

// Two files that carry the same block of data. The block between `from` and
// `to` must be identical in both.
const TWIN_BLOCKS = [
    {
        files: ['src/components/seo/HubPageSummary.js', 'src/lib/seo/hubPageSummariesData.js'],
        from: 'export const HUB_PAGE_SUMMARIES = {',
        to: 'const PATH_ALIAS_MAP = new Map(PATH_ALIAS_ENTRIES);',
        why: 'The page component renders the summaries a visitor sees; the data module feeds the .md routes, the MCP server and the crawler corpus. About thirty laws read the component text, so it keeps its own block until those laws read the data module; until then the two blocks must not differ by a character.',
    },
];

export function codeOf(text) {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
        .replace(/\s+/g, '');
}

function listSources(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) listSources(rel, out);
        else if (SOURCE.test(entry.name)) out.push(rel);
    }
    return out;
}

export function copyGroups(files, read) {
    const byCode = new Map();
    for (const file of files) {
        const code = codeOf(read(file));
        if (code.length < MIN_CODE_CHARS) continue;
        const key = crypto.createHash('sha256').update(code).digest('hex');
        if (!byCode.has(key)) byCode.set(key, []);
        byCode.get(key).push(file);
    }
    return [...byCode.values()].filter((g) => g.length > 1).map((g) => g.sort());
}

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the reader finds a copy whose comments differ, and ignores files with no code', () => {
    const fake = {
        'a.mjs': '// copy one\nexport function f(x) {\n  return x + 1; // add\n}\nexport const URL = "https://x.test/y";\n',
        'b.mjs': '/* copy two */\nexport function f(x) { return x + 1; }\nexport const URL = "https://x.test/y";\n',
        'c.mjs': 'export function f(x) { return x + 2; }\nexport const URL = "https://x.test/y";\n',
        'd.mjs': '/** batch R3 */\nexport default {};\n',
        'e.mjs': '/** batch R4 */\nexport default {};\n',
    };
    assert.deepEqual(copyGroups(Object.keys(fake), (f) => fake[f]), [['a.mjs', 'b.mjs']]);
});

test('no source file is a copy of another unless the pair is listed with its reason', () => {
    const groups = copyGroups([...listSources('src'), ...listSources('pages')], read);
    const allowedOf = (file) => ALLOWED_COPIES.find((a) => a.files.includes(file));
    const unlisted = groups.filter((g) => {
        const entry = allowedOf(g[0]);
        return !entry || g.some((f) => !entry.files.includes(f));
    });
    assert.deepEqual(unlisted, [],
        'These files are copies of each other. Make one import the other (or both import one shared module). If a copy truly has to exist, list the group in ALLOWED_COPIES with the reason, and set byteIdentical when the copies carry logic.');
    const found = new Set(groups.flat());
    const stale = ALLOWED_COPIES.flatMap((a) => a.files).filter((f) => !found.has(f));
    assert.deepEqual(stale, [], 'These listed files are no longer copies (or no longer exist): take them out of ALLOWED_COPIES.');
    for (const a of ALLOWED_COPIES) assert.ok(a.why.length > 40, `a listed copy says why it has to be a copy: ${a.files[0]}`);
});

test('a listed copy that carries logic stays byte-identical to its twin', () => {
    for (const a of ALLOWED_COPIES.filter((x) => x.byteIdentical)) {
        const [first, ...rest] = a.files;
        for (const other of rest) {
            assert.equal(read(other), read(first), `${other} differs from ${first}. A fix made to one copy must be made to both in the same change. ${a.why}`);
        }
    }
});

test('the hub page summaries say the same thing to a visitor and to a crawler', () => {
    for (const t of TWIN_BLOCKS) {
        const blocks = t.files.map((file) => {
            const text = read(file);
            const start = text.indexOf(t.from);
            const end = text.indexOf(t.to, start);
            assert.ok(start >= 0 && end > start, `${file} still holds the block from "${t.from}" to "${t.to}"`);
            return text.slice(start, end);
        });
        assert.equal(blocks[0], blocks[1], `The block in ${t.files[0]} differs from ${t.files[1]}. ${t.why}`);
    }
});
