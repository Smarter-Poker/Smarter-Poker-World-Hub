// LAW (Dan, 2026-12-31): "we don't use green anywhere either!" Green was written
// about 7,700 times in 1,138 files, because every colour check banned yellow and
// purple and none banned green. This reads every colour the site writes: pages,
// components, styles, emails, share pictures, drawn canvases and templates.
// Success is chrome white, or cobalt and ice blue. See docs/SMARTERDESIGN.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const PLACES = ['pages', 'src', 'styles', 'app', 'lib', 'services', 'templates', 'vendor/commander-shared', 'public', 'tailwind.config.js'];
const READ = /\.(m?[jt]sx?|cjs|css|html|svg|json)$/;
const NOT_OURS_TO_PAINT = [
  [/(^|\/)(node_modules|__tests__|tests|fixtures)\/|\.test\./, 'tests and their fixtures'],
  [/^public\/vendor\//, 'third-party library files, kept byte for byte; our map draws its own cluster icons'],
  [/^public\/images\//, 'pictures, and other companies\' logos in their own colours'],
  [/^public\/assets\/club-stats-panel\.svg$/, 'a traced picture that no page shows'],
];

// THE ONLY GREEN LEFT. `lines` are exact pieces of a file; `before` is what stands
// before the colour on its line. An entry that no longer excuses anything fails.
const ALLOWED = [
  { why: 'The club suit of a four-colour deck. Green clubs beside blue diamonds are how those cards are read.',
    before: /(?:(?<![\w$'-])(?:c|clubs|suitC)['"]?\s*:\s*(?:Object\.freeze\()?(?:['"]|\{(?![^\n]*type:)[^{}\n]{0,70})|\{ (?:code|key): '(?:c|clubs)', [^{}\n]{0,70}|suit === '(?:c|clubs|♣)'\)? ?(?:\?|return)[^:\n]{0,24}|Suit === 'clubs' \? ?'|data-suit=['"]?c['"]?\](?: \.face)? \{ ?color: |\.suitC \{ color: )$/,
    lines: {
      'src/lib/academy/academyPrefs.js': ["fg: onLightCard ? '#0F766E' : '#99F6E4',\n        bg: onLightCard ? '#CCFBF1' : 'rgba(13,148,136,0.22)',\n        border: 'rgba(13,148,136,0.52)'", "fg: onLightCard ? '#15803D' : '#4ADE80',\n        bg: onLightCard ? 'rgba(21,128,61,0.12)' : 'rgba(74,222,128,0.18)',\n        border: 'rgba(74,222,128,0.48)'"],
      'src/components/training/academy/labs/FeltLabThemePicker.jsx': ["swatches: Object.freeze(['#111827', '#C81E2B', '#0F52BA', '#16794B'])", "swatches: Object.freeze(['#0F172A', '#DC2626', '#1D4ED8', '#0D9488'])"],
      'src/styles/worlds/trivia-console.css': ['.trivia-card-pill--clubs {\n    color: #4ade80;\n    border-color: #4ade80;'],
    } },
  { why: 'The $25 casino chip, which is green in real card rooms.',
    lines: {
      'pages/poker-rooms/first-time-guide.js': ["hex: '#10b981'"],
      'src/components/training/Chip.tsx': ["25: { main: '#28a745', edge: '#1e7b35', stripe: '#32d35a' }"],
      'src/components/training/academy/AcademyPhaseFinalWidgets.jsx': ["colorName: 'Emerald',\n    accent: '#4ADE80',\n    border: 'rgba(74, 222, 128, 0.45)',\n    bg: 'rgba(74, 222, 128, 0.12)'"],
      'src/components/training/academy/labs/ChipStackSpeedLab.jsx': ["color: '#86EFAC' }}>20 X 25 Green"],
      'src/components/training/games/UniversalDynamicTable.jsx': ["'--chip-face': 'radial-gradient(circle at 34% 27%, #f0fdf4 0 18%, #22c55e 21% 45%, #dcfce7 48% 58%, #15803d 61% 76%, #bbf7d0 79%)'", "'--chip-rim': '#dcfce7'", "'--chip-edge-1': '#14532d'"],
      'src/components/poker/PremiumPokerTable.jsx': ["25: '#2ecc71'"],
      'src/components/poker/LivePokerTable.jsx': ["{ color: '#22c55e', edge: '#15803d', stripe: '#86efac', min: 25 }", "const chipColors = ['#e53935', '#43a047',", "const chipColors = ['#e53935', '#1e88e5', '#43a047',", "['#FFD700', '#e53935', '#43a047',", "['#FFA000', '#c62828', '#2e7d32',", "['#43a047', '#66bb6a', '#81c784']"],
    } },
  { why: 'A table felt, room, card back or dealer button in a picker the player chooses from, and the same felt colour under its picture while that loads.',
    lines: {
      'src/lib/clubArenaTheme.js': ["'sports-themed': { bg: 'linear-gradient(135deg, #2ea043, #4dc660)'", "bg: 'radial-gradient(circle at 34% 28%, #d6f7df 0%, #4dc660 35%, #145039 74%, #09271d 100%)',\n    color: '#f4fff8'", "color: '#65ead8'", "border: '2px solid rgba(236, 255, 224, 0.3)'", "border: '1px solid rgba(77, 198, 96, 0.42)',\n    overlay: 'radial-gradient(circle at 26% 12%, rgba(231, 255, 239, 0.3), transparent 34%)',\n    inset: 'inset 0 0 0 2px rgba(8, 60, 38, 0.18)'", "border: '1px solid rgba(101, 234, 216, 0.34)'", "inset: 'inset 0 0 0 2px rgba(4, 18, 20, 0.32)'", "classic_green: 'linear-gradient(135deg, #0f9d63, #0a3d24)'", "carbon_ion: 'linear-gradient(135deg, #232326 55%, #1fb392)'", "jade_city: 'linear-gradient(135deg, #14261c 40%, #2fae6f 75%, #9fe8c0)'", "id: 'classic_green', label: 'Classic Green', swatch: '#0f9d63'", "id: 'carbon_ion', label: 'Carbon Ion', swatch: '#1fb392'", "id: 'jade_city', label: 'Jade City', swatch: '#2fae6f'", "id: 'emerald_room', label: 'Emerald Room', swatch: '#0e3b2c'", "id: 'jade_neon', label: 'Jade Neon', swatch: '#0f4c43'", "id: 'club-branded', label: 'Club Branded', swatch: '#0f766e'"],
      'src/components/poker/TableThemes.js': ["preview: '#0f2912'", "feltDark: '#0c1a0e',\n    feltGrad1: '#0a1f0d',\n    feltGrad2: '#0f2912'", "preview: '#052e16'", "feltDark: '#022010',\n    feltGrad1: '#052e16',\n    feltGrad2: '#0a4020'", "path: '/images/card-backs/green.jpg', color: '#1e5f2e'"],
      'src/components/poker/LivePokerTable.jsx': ["id: 'classic-green', label: 'Classic Green', color: '#12603c', gradient: 'radial-gradient(ellipse, #1d7a4f 0%, #12603c 38%, #0d4a2e 68%, #08301e 100%)'", "id: 'emerald', label: 'Emerald', color: '#064e3b', gradient: 'radial-gradient(ellipse, #10b981 0%, #064e3b 60%, #023020 100%)'"],
      'src/components/club-arena/TableMiniView.jsx': ["name: 'Classic Green', bg: 'radial-gradient(ellipse, #1a3a1a 30%, #0d1f0d 100%)'"],
      'src/components/shop/CosmeticShop.tsx': ["previewColor: '#166534'"],
      'src/components/training/games/UniversalDynamicTable.jsx': ["background: 'radial-gradient(ellipse at 50% 42%, rgba(16, 185, 129, 0.16) 0%, rgba(5, 80, 58, 0.1) 55%, transparent 80%)'"],
      'src/styles/club-arena-table.css': ['--ca-felt: #0f5132', '#1d7a4f 0%,\n    #12603c 38%,\n    #0d4a2e 68%,\n    #08301e 100%'],
      'src/components/poker/GoldenTemplateTable.jsx': ['#1d7a4f 0%,', '#176a45 25%,', '#12603c 50%,', '#0d4a2e 75%,', '#08301e 100%'],
      'src/components/game/PokerGame.tsx': ['0x08301e', '0x0d4a2e', '0x12603c'],
    } },
  { why: 'Values stored with a player note or a saved play. They are compared and sent, never painted.',
    lines: {
      'pages/api/poker/player-notes.js': ["'#2ECC71': 'green'"],
      'src/lib/poker/noteColors.mjs': ["stored: '#2ECC71'"],
      'pages/hub/training/my-playbook.js': ["RETIRED_TAG = '#5ee08a'"],
      'src/components/poker/PlayerNoteModal.jsx': ["id: '#22c55e'", "id: '#14b8a6'"],
    } },
  { why: 'The name of a state that code sends or looks up by. What is drawn for it is blue.',
    lines: {
      'src/components/trivia/StrategyTrivia.jsx': ["borderTone: 'green'"],
      'src/components/trivia/TriviaGame.jsx': ["borderTone: 'green'"],
      'pages/api/club-arena/agent-analytics.js': ["let status = 'active', color = 'green'"],
      'pages/api/club-arena/club-health.js': ["let color = 'green'"],
      'src/engine/HapticsFeedback.js': ["flash: (element, color = 'green')"],
    } },
  { why: 'The WhatsApp logo, in that company\'s own colour.',
    lines: { 'pages/hub/social-pages/[pageId].js': ['fill="#25D366"><path d="M17.472'], 'src/components/ui/InviteFriendsModal.jsx': ["name: 'WhatsApp',\n            color: '#25D366'"] } },
  { why: 'The check-mark people send each other as a message reaction. They choose it; the phone draws it.',
    lines: { 'src/lib/messengerReactions.mjs': ["'\u2705'"], 'src/lib/clubNoticeBoard.mjs': ["key: 'ack', emoji: '\u2705'"] } },
];
function allowedAt(path, source) {
  const spans = [];
  for (const { lines } of ALLOWED) for (const text of lines?.[path] || [])
    for (let i = source.indexOf(text); i >= 0; i = source.indexOf(text, i + 1)) spans.push([i, i + text.length]);
  return (at) => spans.some(([a, b]) => at >= a && at < b)
    || ALLOWED.some(({ before }) => before?.test(source.slice(Math.max(0, source.lastIndexOf('\n', at - 1) + 1, at - 160), at)));
}

const sixDigits = (hex) => (hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex);
const fromHex = (hex) => [0, 2, 4].map((i) => parseInt(sixDigits(hex).slice(i, i + 2), 16));
const fromHsl = (h, s, l) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  return [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor((((h % 360) + 360) % 360) / 60)].map((v) => (v + m) * 255);
};
// By hue, not from a list: 78 to 177 degrees is lime to teal. A near-grey passes.
function isGreen([r, g, b]) {
  const top = Math.max(r, g, b), low = Math.min(r, g, b), spread = top - low;
  if (top !== g || spread < 10) return false;
  const hue = 60 * ((b - r) / spread + 2);
  if (hue < 78 || hue > 177) return false;
  return spread >= 26 || spread / 255 / (1 - Math.abs((top + low) / 255 - 1)) >= 0.2;
}
const NAMES = 'green|lime|limegreen|lightgreen|palegreen|darkgreen|forestgreen|seagreen|mediumseagreen|lightseagreen|darkseagreen|springgreen|mediumspringgreen|lawngreen|chartreuse|greenyellow|yellowgreen|olivedrab|darkolivegreen|aquamarine|mediumaquamarine|honeydew|mintcream';
const numbers = (m) => [m[1], m[2], m[3]].map(Number);
const FORMS = [
  [/(?<!&)(?:#|%23)([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-z_-])/gi, (m, text) => {
    // "#153" in words is a ticket or a suite number; a colour follows a quote, a colon or "solid".
    if (m[1].length < 5 && /^\d+$/.test(m[1]) && !/(['"`]|:\s*|solid\s|,\s*|\(\s*)$/.test(text.slice(Math.max(0, m.index - 8), m.index))) return false;
    return isGreen(fromHex(m[1]));
  }],
  [/\b0x([0-9a-f]{6})\b/gi, (m) => isGreen(fromHex(m[1]))],
  [/(?<![a-z\d])rgba?\(\s*(\d+(?:\.\d+)?)[\s,_]+(\d+(?:\.\d+)?)[\s,_]+(\d+(?:\.\d+)?)/gi, (m) => isGreen(numbers(m))],
  [/(?<![a-z\d])hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?[\s,_]+(\d+(?:\.\d+)?)%[\s,_]+(\d+(?:\.\d+)?)%/gi, (m) => isGreen(fromHsl(+m[1], m[2] / 100, m[3] / 100))],
  // A bare "34, 197, 94" that feeds rgba(var(--x), .2), and [34, 197, 94] under a colour key.
  [/['"`:]\s{0,3}(0|[1-9]\d{0,2}),\s{0,3}(0|[1-9]\d{0,2}),\s{0,3}(0|[1-9]\d{0,2})\s{0,3}['"`;}]/g, (m) => numbers(m).every((v) => v < 256) && isGreen(numbers(m))],
  [/(?:colou?r|ink|teal|green|fill)\w{0,16}['"]?\s*:\s*\[\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\]/gi, (m) => isGreen(numbers(m))],
  [/(?<!\w)(?:text|bg|border(?:-[trblxyse])?|from|to|via|ring(?:-offset)?|fill|stroke|shadow|divide|outline|accent|decoration|placeholder|caret)-(?:green|emerald|lime|teal)-\d{2,3}\b/g, () => true],
  [/(?<![\w-])(?:text|bg|border|badge|btn|alert|toggle|checkbox|radio|progress|range|link|input|select|textarea|from|to|via|ring|fill|stroke)-success(?![\w-])/g, () => true],
  // A named colour, only where a style value stands: `color: lime;` or `color: 'lime'`.
  [new RegExp(`(?<![\\w-])(?:color|background(?:-color|Color)?|fill|stroke|border[\\w-]*|fillStyle|strokeStyle|stop-?[cC]olor)\\s*[:=]\\s*\\{?\\s*(?:['"\`](?:[^'"\`\\n]*[\\s,(])?(?:${NAMES})(?=[\\s,)'"\`])|(?:[^'"\`;{}\\n]*[\\s,(])?(?:${NAMES})(?=\\s*(?:!important\\s*)?[;}]))`, 'g'), () => true],
  // Glyphs that paint themselves green on a phone.
  [/[\u2705\u{1F7E2}\u{1F7E9}\u{1F49A}]/gu, (m, text) => !/console\.\w+\([^\n]*$/.test(text.slice(Math.max(0, m.index - 160), m.index))],
];
const blank = (text) => text.replace(/[^\n]/g, ' ');
function withoutComments(source, path) {
  if (path.endsWith('.json')) return source;
  const text = /\.(html|svg)$/.test(path) ? source.replace(/<!--[\s\S]*?-->/g, blank) : source;
  if (path.endsWith('.css')) return text.replace(/\/\*[\s\S]*?\*\//g, blank);
  return text.replace(/(^|[\s{}(;,)>])(\/\*[\s\S]*?\*\/|\/\/[^\n]*)/g, (_, lead, comment) => lead + blank(comment));
}
function greens(source, path = 'x.jsx') {
  const text = withoutComments(source, path), allowed = allowedAt(path, source), found = [], excused = [];
  for (const [form, test_] of FORMS) for (const m of text.matchAll(form)) {
    if (test_(m, text)) (allowed(m.index) ? excused : found).push([m.index, `${path}:${source.slice(0, m.index).split('\n').length} ${m[0].slice(-60)}`]);
  }
  return { found: found.map((f) => f[1]), excused };
}
const skipped = (path) => NOT_OURS_TO_PAINT.some(([pattern]) => pattern.test(path));
const walk = (path) => (skipped(path) || !existsSync(join(root, path)) ? [] : statSync(join(root, path)).isDirectory()
  ? readdirSync(join(root, path)).flatMap((name) => walk(`${path}/${name}`)) : READ.test(path) ? [path] : []);

const scanned = PLACES.flatMap(walk).map((path) => ({ path, source: readFileSync(join(root, path), 'utf8') }));

test('no green is painted anywhere on the site', () => {
  assert.ok(scanned.length > 5000, `the scan read the whole site, not ${scanned.length} files`);
  for (const kind of ['.css', '.jsx', '.js', '.tsx', '.mjs', '.html']) assert.ok(scanned.some(({ path }) => path.endsWith(kind)), `${kind} files are read`);
  for (const place of PLACES) assert.ok(scanned.some(({ path }) => path.startsWith(place)), `${place} is read`);
  assert.deepEqual(scanned.flatMap(({ path, source }) => greens(source, path).found), []);
});

test('every exception is still needed, and says why', () => {
  const sources = new Map(scanned.map(({ path, source }) => [path, source]));
  for (const { why, lines, before } of ALLOWED) {
    assert.ok(why.length > 20);
    for (const [path, pieces] of Object.entries(lines || {})) for (const piece of pieces) assert.ok(sources.get(path)?.includes(piece), `${path} no longer holds: ${piece}`);
    if (before) assert.ok(scanned.some(({ path, source }) => greens(source, path).excused.length && /c: '#|clubs/.test(source)), why);
  }
});

test('the scan sees green in every form it is written in', () => {
  for (const text of ["color: '#22c55e'", 'color: #0f0;', "fill='%2310b981'", 'box-shadow: 0 0 4px #4ade8080;', 'rgba(34, 197, 94, 0.2)', 'rgb(53 217 90 / 80%)', 'shadow-[0_0_9px_rgba(16,185,129,0.3)]',
    'hsl(142, 70%, 45%)', '--ok-rgb: 34, 197, 94;', 'fillColor: [50, 150, 50]', 'g.fillStyle(0x35654d)', 'text-emerald-400', 'border-l-green-500', 'bg-teal-500', 'btn btn-success', 'color: limegreen;', "color: 'green'",
    'background: #052e16;', 'background: #f0fdf4;', 'color: #a3e635;', 'color: #14b8a6;', 'color: #4fc1b3;', "'\u2705 Saved'"]) assert.equal(greens(text).found.length, 1, text);
});

test('the scan leaves blue, cyan, red, white, grey, words and ticket numbers alone', () => {
  for (const text of ['#38bdf8 #0369a1 #5b9dff #06b6d4 #00d4ff #ef4444 #f4f8ff #64748b #040d18', 'rgba(56, 189, 248, 0.2)', "tone: 'green'", '.tc-ink--green { color: var(--tc-ink-green); }', 'Green Valley Ranch', 'PR #470 and Suite #153',
    '// was #22c55e before', '/* #22c55e */', 'bg-sky-500', "total: '6,180,020'"]) assert.deepEqual(greens(text).found, [], text);
});
