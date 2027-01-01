/**
 * TRIVIA CONSOLE CONTRACT (2026-09-20)
 *
 * The Trivia pages were rebuilt on the #ClubArenaConsole painted chassis. This
 * file pins the parts of that contract a source read can prove, so the next
 * edit cannot quietly undo them:
 *
 *   - every active Trivia route and component PARSES. On 2026-09-13 an
 *     unfinished edit cut pages/hub/trivia/pvp.js off after its last handler,
 *     with no render tree and no closing brace, and nothing noticed;
 *   - the footer law lives in the primitive: two painted plates only when a
 *     surface has two actions, a lit word on the glass for one, so no surface
 *     can print a lone plate beside an empty one;
 *   - colour is the master's inks and nothing else, on every Trivia surface;
 *   - no hover, no floating Lucide glyphs, no MetalFrame / HexButton chrome;
 *   - the chassis and frame art exist at their native sizes and are all used;
 *   - the thirteen middle cards carry thirteen distinct new artworks, none of
 *     them the retired modes-v2 set;
 *   - the display formatter never overstates and never shows a decimal below 1K;
 *   - no local visual harness is routable and no dev-server type drift ships.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { parse } from '@babel/parser';
import { TRIVIA_MIDDLE_MODES, TRIVIA_MODES } from '../src/config/triviaModeRegistry.mjs';

const ROOT = process.cwd();
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const exists = rel => existsSync(join(ROOT, rel));

const ROUTES = [
    'pages/hub/trivia/index.js',
    'pages/hub/trivia/[mode].js',
    'pages/hub/trivia/achievements.js',
    'pages/hub/trivia/leaderboard.js',
    'pages/hub/trivia/stats.js',
    'pages/hub/trivia/settings.js',
    'pages/hub/trivia/endless.js',
    'pages/hub/trivia/mixed.js',
    'pages/hub/trivia/survival-game.js',
    'pages/hub/trivia/survival.js',
    'pages/hub/trivia/time-attack.js',
    'pages/hub/trivia/cash.js',
    'pages/hub/trivia/gto.js',
    'pages/hub/trivia/icm.js',
    'pages/hub/trivia/mtt.js',
    'pages/hub/trivia/pvp.js',
    'pages/hub/trivia/tournaments.js',
];

// Every component a Trivia route renders. The console primitives are included.
const COMPONENTS = [
    'src/components/trivia/TriviaLobby.jsx',
    'src/components/trivia/TriviaGame.jsx',
    'src/components/trivia/TriviaAnswerOption.jsx',
    'src/components/trivia/HintButtons.jsx',
    'src/components/trivia/GhostOpponent.jsx',
    'src/components/trivia/TriviaResult.jsx',
    'src/components/trivia/LeaderboardDisplay.jsx',
    'src/components/trivia/PrizeWheel.jsx',
    'src/components/trivia/CelebrationEffects.jsx',
    'src/components/trivia/TriviaErrorBoundary.jsx',
    'src/components/trivia/ReportQuestionButton.jsx',
    'src/components/trivia/TriviaSkeleton.jsx',
    'src/components/trivia/StrategyTrivia.jsx',
    'src/components/trivia/GTOScenarioDisplay.jsx',
    'src/components/trivia/TimeAttackGame.jsx',
    'src/components/gates/GameCostPopup.jsx',
    'src/components/trivia/console/TriviaConsole.jsx',
    'src/components/trivia/console/TriviaConsoleDialog.jsx',
    'src/components/trivia/console/TriviaFrameCard.jsx',
    'src/components/trivia/console/ResponsiveModeArt.jsx',
];

// Presentational files a surface agent created for PvP and Tournaments.
const extraDirs = ['src/components/trivia/pvp', 'src/components/trivia/tournaments'];
const EXTRA = extraDirs.flatMap(dir => (exists(dir) ? readdirSync(join(ROOT, dir))
    .filter(name => /\.(jsx?|mjs)$/.test(name))
    .map(name => `${dir}/${name}`) : []));

const SOURCES = [...ROUTES, ...COMPONENTS, ...EXTRA];

function listFiles(dir, pattern) {
    if (!exists(dir)) return [];
    const out = [];
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) out.push(...listFiles(rel, pattern));
        else if (pattern.test(entry.name)) out.push(rel);
    }
    return out;
}

const TRIVIA_CSS = [
    ...listFiles('src/styles/worlds', /^trivia-console.*\.css$/),
    ...listFiles('src/components/trivia', /\.css$/).filter(rel => !/SurvivalModeGame\.css$/.test(rel)),
    'src/components/gates/GameCostPopup.jsx',
].filter(exists);

/** CSS text a surface ships: stylesheets plus any inline <style>{`...`}</style> block in its source. */
function cssOf(rel) {
    const source = read(rel);
    if (rel.endsWith('.css')) return source;
    const blocks = [
        ...source.matchAll(/<style[^>]*>\{`([\s\S]*?)`\}<\/style>/g),
        // The unescaped form main adopted in #1950: <style dangerouslySetInnerHTML={{ __html: `...` }} />
        ...source.matchAll(/<style[^>]*dangerouslySetInnerHTML=\{\{\s*__html:\s*`([\s\S]*?)`\s*\}\}\s*\/>/g),
    ].map(m => m[1]);
    return blocks.join('\n');
}

test('every active Trivia route and component parses as a complete module', () => {
    for (const rel of SOURCES) {
        assert.ok(exists(rel), `${rel} is an active Trivia source and must exist`);
        let ast;
        assert.doesNotThrow(() => {
            ast = parse(read(rel), { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
        }, `${rel} must parse`);
        const hasDefault = ast.program.body.some(node => node.type === 'ExportDefaultDeclaration');
        if (ROUTES.includes(rel)) assert.ok(hasDefault, `${rel} must export its page component`);
    }
});

test('no Trivia surface imports generic chrome or floating glyph icons', () => {
    const banned = [/from ['"]lucide-react['"]/, /\/MetalFrame['"]/, /\/HexButton['"]/, /\/VIPGateModal['"]/, /from ['"]react-icons/];
    for (const rel of SOURCES) {
        const source = read(rel);
        for (const pattern of banned) {
            assert.doesNotMatch(source, pattern, `${rel} must not import ${pattern}`);
        }
    }
});

test('every Trivia page renders on the console chassis', () => {
    const consoleUsers = SOURCES.filter(rel => /TriviaConsole(Dialog)?['"]/.test(read(rel)) || /<TriviaConsole\b/.test(read(rel)));
    for (const rel of ROUTES.filter(r => !/\/(cash|gto|icm|mtt|survival)\.js$/.test(r))) {
        const source = read(rel);
        const direct = /console\/TriviaConsole/.test(source);
        const viaComponent = /TriviaLobby|StrategyTrivia|TriviaGame|TimeAttackGame|PvpCompetitiveExperience/.test(source);
        assert.ok(direct || viaComponent, `${rel} must render on TriviaConsole (directly or through its surface component)`);
    }
    for (const rel of ['pages/hub/trivia/cash.js', 'pages/hub/trivia/gto.js', 'pages/hub/trivia/icm.js', 'pages/hub/trivia/mtt.js']) {
        assert.match(read(rel), /StrategyTrivia/, `${rel} delegates to StrategyTrivia`);
    }
    assert.ok(consoleUsers.length >= 10, 'the console primitives are actually used');
});

test('the retired Survival alias redirects on the server before any console, auth, question, or charge path can mount', () => {
    const source = read('pages/hub/trivia/survival.js');
    assert.match(source, /const LIVE_SURVIVAL_ROUTE = ['"]\/hub\/trivia\/survival-game['"];?/);
    assert.match(source, /export function getServerSideProps\(\)/, 'the compatibility route redirects before hydration');
    assert.match(source, /destination:\s*LIVE_SURVIVAL_ROUTE/);
    assert.match(source, /permanent:\s*false/, 'the compatibility redirect remains rollback-safe');
    assert.match(source, /export default function SurvivalCompatibilityRedirect\(\)\s*\{\s*return null;\s*\}/);
    const executable = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(
        executable,
        /TriviaConsole|useTriviaServerRun|useAuth|supabase|session-(?:start|answer|submit)|charge|diamond/i,
        'the alias must never initialize UI, identity, questions, or financial work before redirecting'
    );
});

test('the footer law lives in the primitive: two plates or a lit word, never one plate', () => {
    const source = read('src/components/trivia/console/TriviaConsole.jsx');
    assert.match(source, /const hasPlates = Boolean\(primaryAction && secondaryAction\);/);
    assert.match(source, /const soleAction = hasPlates \? null : \(primaryAction \|\| secondaryAction \|\| null\);/);
    assert.match(source, /hasPlates \? styles\.withPlates : ''/);
    assert.match(source, /data-foot=\{hasPlates \? 'plates' : 'foot'\}/);
    assert.match(source, /<TriviaGlassAction \{\.\.\.soleAction\} \/>/);
    assert.match(source, /smarterdesign sd-panel/);
    assert.doesNotMatch(source, /Boolean\(primaryAction \|\| secondaryAction\)/, 'one action must never select the painted plates');
    const css = read('src/components/trivia/console/TriviaConsole.module.css');
    assert.match(css, /--tc-max: 1000px;/);
    assert.match(css, /min-height: 44px;/);
});

test('dynamic copy is fitted on both axes and the fit is verified, not guessed', () => {
    const fit = read('src/components/trivia/console/useFitText.js');
    assert.match(fit, /availableWidth/);
    assert.match(fit, /availableHeight/);
    assert.match(fit, /for \(let pass = 0; pass < 6; pass \+= 1\)/, 'the hook re-measures after applying a ratio');
    assert.match(fit, /document\.fonts\?\.ready/, 'labels re-fit once the real fonts load');
    assert.match(fit, /element\.style\.setProperty\('transition', 'none', 'important'\);/, 'a fitted label never animates its size: under reduced motion a 0.01ms transition made the fit measure a stale font-size');
    assert.match(fit, /addEventListener\?\.\('loadingdone', fit\)/, 'a face that loads after ready still re-fits the label');
});

const APPROVED = new Set([
    '#e4e7ec', '#f4f7fb', '#45adff', '#dbe8ff', '#5b9dff', '#ff5b6e', '#f02849', '#ffd700', '#9aa5b3',
    '#000', '#000000', '#050607', '#6d747c', '#1877f2',
    // #SMARTERDESIGN canonical tokens (styles/smarterdesign.css)
    '#040d18', '#0a1829', '#f2f7ff', '#bdd0e2', '#86daff', '#445e77', '#9ee3ff', '#9ab0c7',
    '#3b82f6', '#ef4444', '#1981ec', '#243951', '#020914', '#0e2236', '#0c4ea9',
    '#fff', '#ffffff', '#f1f7ff',
    '#4ade80', // the club suit of the four-colour deck, and nothing else
]);
const APPROVED_RGB = new Set([
    '228 231 236', '244 247 251', '69 173 255', '219 232 255', '91 157 255', '255 91 110', '240 40 73', '255 215 0', '154 165 179', '0 0 0', '5 6 7', '109 116 124', '24 119 242', '255 255 255',
    // #SMARTERDESIGN canonical RGB triples
    '4 13 24', '10 24 41', '242 247 255', '189 208 226', '134 218 255', '68 94 119', '158 227 255', '59 130 246', '239 68 68', '25 129 236',
]);

// The November 27 approved gallery has its own chrome and cobalt palette.
// Keep this allowance scoped to its CSS module; other Trivia surfaces retain
// the existing master palette and the global forbidden-hue law still applies.
const APPROVED_LOBBY = new Set([
    '#000', '#000a', '#0026b9', '#0067ff4d', '#007bff', '#010305', '#01030508', '#010305b8',
    '#010508', '#01060a', '#020506', '#02070deb', '#03080c', '#0445ec', '#05070a', '#050b10',
    '#060c12', '#07141e', '#0867ff', '#10161b', '#101920', '#103148', '#111d23', '#121a20',
    '#142431', '#151c21', '#172329', '#18baff', '#19242b', '#1bbcff10', '#283038', '#2b3740',
    '#2cbbff', '#2e414d', '#2eabff', '#40cdffb3', '#4b6574', '#697780', '#727d84', '#77848d',
    '#78848c', '#789eb0', '#8bb8ca', '#8be6ff', '#91cde8', '#a3dfff26', '#a5b9c4', '#a5efff',
    '#a6daef', '#bbeaff', '#c9edfc', '#d4e6ee', '#d5e6ee38', '#d7f1ff', '#d8e5ed', '#d9e3eb',
    '#d9eaf1', '#dce9ee', '#dce9f1', '#e0e8ed', '#e2e9ee', '#e2f6ff61', '#e5f5ff30', '#e6f6ff',
    '#e8f0f4', '#ebf4fa78', '#f3f8fa', '#f3f8fb', '#f5f8fb', '#f6fcff', '#fff',
]);

function colourViolations(text, approvedHex = APPROVED) {
    const bad = [];
    for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        const hex = m[0].toLowerCase();
        if (!approvedHex.has(hex)) bad.push(hex);
    }
    for (const m of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) {
        const triple = `${m[1]} ${m[2]} ${m[3]}`;
        if (!APPROVED_RGB.has(triple)) bad.push(`rgb(${triple})`);
    }
    return bad;
}

const stripCssComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('every Trivia stylesheet uses its approved palette and never hover', () => {
    for (const rel of [...TRIVIA_CSS, ...SOURCES.filter(r => r.endsWith('.js') || r.endsWith('.jsx'))]) {
        const css = cssOf(rel);
        if (!css) continue;
        // A comment that says "no :hover" is documentation, not a rule.
        assert.doesNotMatch(stripCssComments(css), /:hover/, `${rel} must not style :hover`);
        const approvedHex = rel === 'src/components/trivia/TriviaLobby.module.css' ? APPROVED_LOBBY : APPROVED;
        assert.deepEqual(colourViolations(stripCssComments(css), approvedHex), [], `${rel} must use its approved colours only`);
    }
    // The legacy world sheet keeps tokens the site chrome reads, but it may
    // not bring hover back to a Trivia surface either.
    assert.doesNotMatch(stripCssComments(read('src/styles/worlds/trivia.css')), /:hover/, 'trivia.css must not style :hover');
});

test('the Trivia canvas is ink-navy and keyboard focus is the #SMARTERDESIGN ice-blue ring', () => {
    const base = stripCssComments(read('src/styles/worlds/trivia-console.css'));
    assert.match(base, /html:has\(> body\.world-trivia\),\s*html:has\(\[data-surface="smarterdesign"\]\)\s*\{\s*background: var\(--tc-black\);/);
    assert.match(base, /body\.world-trivia :focus-visible:not\(:is\(header, nav, footer\) \*\) \{\s*outline: 2px solid #9ee3ff !important;\s*outline-offset: 2px;\s*box-shadow: none;/);
    const world = stripCssComments(read('src/styles/worlds/trivia.css'));
    assert.match(world, /:where\(body\.world-trivia, \.trivia-page\) :focus-visible,/, 'the world default ring carries no specificity');
    assert.doesNotMatch(world, /#00D4FF\);\s*outline-offset/i, 'the world ring is not the retired cyan');
});

test('inline styles in Trivia sources use schema colours only', () => {
    for (const rel of SOURCES) {
        const source = read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        const inline = [...source.matchAll(/style=\{\{([\s\S]*?)\}\}/g)].map(m => m[1]).join('\n');
        assert.deepEqual(colourViolations(inline), [], `${rel} inline styles must use schema colours only`);
        assert.doesNotMatch(source, /onMouseEnter|onMouseOver|whileHover/, `${rel} must not add hover-only behaviour`);
    }
});

function pngSize(rel) {
    const buf = readFileSync(join(ROOT, rel));
    assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${rel} is a PNG`);
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colourType: buf[25] };
}

function webpSize(rel) {
    const buf = readFileSync(join(ROOT, rel));
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${rel} is RIFF`);
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP', `${rel} is WebP`);
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
        return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), alpha: Boolean(buf[20] & 0x10) };
    }
    if (chunk === 'VP8L') {
        const bits = buf.readUInt32LE(21);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff), alpha: Boolean((bits >> 28) & 1) };
    }
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, alpha: false };
}

function imageSize(rel) {
    return rel.endsWith('.png') ? pngSize(rel) : webpSize(rel);
}

test('the #SMARTERDESIGN chrome nine-slice assets exist in public/', () => {
    for (const rel of [
        'public/images/smarterdesign/chrome-readout.webp',
        'public/images/smarterdesign/chrome-row.webp',
        'public/images/smarterdesign/chrome-active-v2.webp',
        'public/images/smarterdesign/chrome-stat.webp',
    ]) {
        assert.ok(exists(rel), `${rel} exists`);
    }
});

test('five genuinely different frame families are mapped and every one exists', () => {
    const source = read('src/components/trivia/console/TriviaFrameCard.jsx');
    const assets = [...source.matchAll(/(knowledge|strategy|challenge|competitive|progress): '(\/images\/trivia\/console\/card-frames\/[a-z0-9-]+\.(?:png|webp))'/g)];
    assert.equal(assets.length, 5, 'five families');
    const hashes = new Set();
    for (const [, , url] of assets) {
        const rel = `public${url}`;
        assert.ok(exists(rel), `${rel} exists`);
        const size = imageSize(rel);
        assert.equal(size.width, size.height, `${rel} is square`);
        assert.ok(size.width >= 1024, `${rel} keeps its native resolution`);
        hashes.add(createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex'));
    }
    assert.equal(hashes.size, 5, 'no family is a copy of another');
});

test('the thirteen middle cards carry thirteen distinct new artworks', () => {
    assert.equal(TRIVIA_MIDDLE_MODES.length, 13);
    // sha256 of the thirteen retired modes-v2 pictures (removed from public/ with
    // this redesign), so none of them can come back under a new name.
    const retired = new Set([
        'abe7a2aa902bb648a882630d3169673ece82e4fe385abedbd969919acbdd7227',
        'ce27e2ddd23e3efc9af1da4a038bec1b7becc38f70a6a87a313172dff4676d30',
        '13d40a5517cf7edad14a352f9bbbcfdeb5e2877d39c79032e27e6cf55f487f12',
        '2ede9da2a9db0c4a0689ed94a92fb04bb6b64383b3849fe7dcb0f1734b70c05f',
        'b18c238c05b9543d510a471d453b3e92b86fa6527a5223e007182a46ed551254',
        'd89851eb9ce58e64bc4ceab8eea024cd49b8f8de9eb538812bdc1eb39326fcc6',
        'ccb147bf6c1c16d42d93323b6e3a705dd8b058b346f7d3b60afd45b1bda2b020',
        '43fa4489dc30a4221ab9922ef4cefb853aaf4c97b2fd97d563c62c0569bd792e',
        'b3e5d9b69bfeed1d95ed7cf03b6abb782a94249d0192c7a86a49c4ab41b9d896',
        'cf263cde839779d3a80c0e1eb81fd8539f5a3a0e626ec94c1a3146bbb688cab5',
        'a2e52408a5d4d2a22f6ee182890c6ed464f9d9a574730cd098d100f8a8bd3475',
        '571995b8c80bc08329bf92efd63b8260e1397b9487a737a63f03a6a01c07f71b',
        '25965322a18fd597e3d0fc4e64f4206d0ef7a34cccc52f65f647efba30ee90ba',
    ]);
    assert.ok(!existsSync(join(ROOT, 'public/images/trivia/modes-v2')), 'the retired modes-v2 family is gone from public/');
    const seen = new Set();
    for (const mode of TRIVIA_MIDDLE_MODES) {
        assert.match(mode.image, /^\/images\/trivia\/modes-console-v1\/[a-z-]+\.webp$/, `${mode.id} uses the console artwork family`);
        const rel = `public${mode.image}`;
        assert.ok(exists(rel), `${rel} exists`);
        const digest = createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
        assert.ok(!seen.has(digest), `${mode.id} artwork is not a copy of another card`);
        assert.ok(!retired.has(digest), `${mode.id} artwork is not a retired modes-v2 image`);
        seen.add(digest);
        const size = webpSize(rel);
        assert.ok(size.width >= 960 && size.width <= 1280, `${rel} is sized for the card window`);
    }
});

// The approved Daily and Quick Stakes artwork is pinned by hash in
// trivia-ui-foundation.test.mjs; it is not repeated here.

test('every console artwork file referenced by registry or card frames exists', () => {
    const art = [
        ...listFiles('public/images/trivia/console/card-frames', /\.(png|webp)$/),
        ...listFiles('public/images/trivia/modes-console-v1', /\.(png|webp)$/),
    ];
    const corpus = [...SOURCES, ...TRIVIA_CSS, 'src/config/triviaModeRegistry.mjs',
        'src/components/trivia/console/TriviaConsole.module.css',
        'src/components/trivia/console/TriviaFrameCard.module.css',
        ...listFiles('src/components/trivia', /\.module\.css$/)]
        .filter(exists).map(read).join('\n');
    for (const rel of art) {
        const url = `/${relative('public', rel)}`;
        assert.ok(corpus.includes(url), `${url} is referenced by a Trivia surface (no orphaned art ships)`);
    }
});

test('the display formatter floors, strips .0 and never shows a decimal below 1K', async () => {
    const source = read('src/lib/trivia/formatTriviaDisplayNumber.js');
    const mod = await import(`data:text/javascript,${encodeURIComponent(source)}`);
    const f = mod.formatTriviaDisplayNumber;
    assert.equal(f(0), '0');
    assert.equal(f(999), '999');
    assert.equal(f(999.9), '999');
    assert.equal(f(1000), '1K');
    assert.equal(f(1099), '1K');
    assert.equal(f(1200), '1.2K');
    assert.equal(f(1299), '1.2K');
    assert.equal(f(9999), '9.9K');
    assert.equal(f(10000), '10K');
    assert.equal(f(1234567), '1.2M');
    assert.equal(f(-1500), '-1.5K');
    assert.equal(f('not a number'), '0');
});

test('no local visual harness is routable and no dev-server type drift ships', () => {
    const pages = listFiles('pages', /\.(js|jsx|ts|tsx)$/);
    assert.deepEqual(pages.filter(rel => /harness/i.test(rel)), [], 'no harness page under pages/');
    const env = read('next-env.d.ts');
    assert.doesNotMatch(env, /\.next\/dev\/types/, 'next-env.d.ts is the production form');
});

test('retired Trivia components stay retired', () => {
    for (const name of ['DoubleOrNothing', 'FriendChallengeModal', 'PvPLobby', 'PvPBattle', 'TournamentLobby', 'StreakBadge', 'SurvivalGame', 'SurvivalModeGame']) {
        assert.ok(!exists(`src/components/trivia/${name}.jsx`), `${name} was unreachable and is removed; do not revive it`);
    }
});

test('PvP and Tournaments stay default-off behind exact server flags', async () => {
    const pvp = await import('../src/lib/trivia/pvpReleaseControl.mjs');
    const tournaments = await import('../src/lib/trivia/tournamentReleaseControl.mjs');
    assert.equal(pvp.isTriviaPvpReleased({}), false);
    assert.equal(pvp.isTriviaPvpReleased({ TRIVIA_PVP_ENABLED: 'TRUE' }), false);
    assert.equal(pvp.isTriviaPvpReleased({ TRIVIA_PVP_ENABLED: 'true' }), true);
    assert.deepEqual(pvp.triviaPvpPageReleaseResult({}).redirect, { destination: '/hub/trivia', permanent: false });
    const tournamentExports = Object.keys(tournaments);
    assert.ok(tournamentExports.length > 0);
    const released = tournaments.areTriviaTournamentsReleased || tournaments.isTriviaTournamentsReleased;
    assert.equal(typeof released, 'function');
    assert.equal(released({}), false);
    assert.equal(released({ TRIVIA_TOURNAMENTS_ENABLED: '1' }), false);
});
