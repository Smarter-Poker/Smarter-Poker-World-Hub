// LAW (2026-12-21, RAJDHANI-FALLBACK-METRICS-1): a heading set in Rajdhani
// takes the same lines before the web font arrives as after it.
//
// What happened: /hub/trivia/study moved 29px while loading at phone width
// (layout shift 0.0245 against a 0.02 line; /hub/trivia/mixed 0.0146). The
// heading "Study Your Misses" is bold, sits in a 198px column, and Rajdhani
// is not preloaded. Until it arrived the heading was drawn in the stand-in
// font: where Arial exists, Arial scaled to 91.07%, a figure that matches the
// REGULAR weight only (bold Arial is about 18% wider than bold Rajdhani);
// where Arial does not exist (Android, Linux), plain sans-serif with no
// scaling at all. Either way the heading took two lines, then one.
//
// The rule now: the stand-in faces are declared by hand, per weight and per
// installed font, in the one global stylesheet that defines the heading type
// (styles/smarterdesign.css), and pages/_app.js names them after Rajdhani.
// Measured in a browser at 393px, three loads each, before -> after:
//   /hub/trivia/study 0.0245 -> 0.0003, /hub/trivia/mixed 0.0146 -> 0.0006.
//
// This is a source law: Node cannot lay text out. The figures it holds are the
// ones measured over the 107 Trivia console titles (Rajdhani width / local
// font width): bold Arial 0.840 to 0.847, bold Roboto 0.893 to 0.900.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// Rajdhani's own vertical metrics, as a share of the em (hhea 930 / -346 of 1000).
const RAJDHANI_ASCENT = 93;
const RAJDHANI_DESCENT = 34.6;

function fallbackFaces() {
    const css = read('styles/smarterdesign.css');
    return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
        .map(([, body]) => Object.fromEntries(body.split(';').map(line => line.trim()).filter(Boolean).map((line) => {
            const at = line.indexOf(':');
            return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        })))
        .filter(face => /Rajdhani Fallback/.test(face['font-family'] || ''));
}
const family = face => face['font-family'].replace(/['"]/g, '');
const percent = value => Number(String(value).replace('%', ''));
const facesOf = name => fallbackFaces().filter(face => family(face) === name);

function rajdhaniConfig() {
    const app = read('pages/_app.js');
    const block = app.match(/const rajdhani = Rajdhani\(\{([\s\S]*?)\}\);/);
    assert.ok(block, 'pages/_app.js configures Rajdhani');
    return block[1];
}

test('Rajdhani is not preloaded site-wide and swaps in, so the stand-in faces are what a first visit sees', () => {
    const config = rajdhaniConfig();
    assert.match(config, /preload:\s*false/, 'the fix is a matching stand-in, not a site-wide preload');
    assert.match(config, /display:\s*'swap'/);
    assert.match(config, /variable:\s*'--font-rajdhani'/);
});

test('the automatic stand-in is off and the hand-declared families follow Rajdhani in --font-rajdhani', () => {
    const config = rajdhaniConfig();
    assert.match(config, /adjustFontFallback:\s*false/,
        'the automatic stand-in is one face measured for the regular weight and only where Arial exists; it would be used before ours');
    const list = config.match(/fallback:\s*\[([^\]]*)\]/);
    assert.ok(list, 'Rajdhani names its stand-in families');
    const names = [...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.deepEqual(names, ['Rajdhani Fallback Arial', 'Rajdhani Fallback Roboto']);
    for (const name of names) assert.ok(facesOf(name).length > 0, `${name} is declared in styles/smarterdesign.css`);
});

test('the stand-in faces load with every page: they live in a stylesheet pages/_app.js imports', () => {
    assert.match(read('pages/_app.js'), /import '\.\.\/styles\/smarterdesign\.css';/);
    const css = read('styles/smarterdesign.css');
    assert.match(css, /--sd-type:\s*var\(--font-rajdhani/, 'the heading type starts with the Rajdhani variable');
    assert.match(read('src/components/trivia/console/TriviaConsole.module.css'), /\.title\s*\{[^}]*font-family:\s*var\(--sd-type/,
        'the Trivia console heading uses the heading type');
});

test('each family has a regular face and a bold face, so a bold heading is never a stretched regular', () => {
    for (const name of ['Rajdhani Fallback Arial', 'Rajdhani Fallback Roboto']) {
        const faces = facesOf(name);
        assert.deepEqual(faces.map(face => face['font-weight']).sort(), ['100 599', '600 900'], `${name}: one face up to 599, one from 600`);
        for (const face of faces) {
            assert.match(face.src, /^local\(/, `${name}: a stand-in is a font already on the device, never a download`);
            assert.doesNotMatch(face.src, /url\(/);
        }
    }
    const arialBold = facesOf('Rajdhani Fallback Arial').find(face => face['font-weight'] === '600 900');
    assert.match(arialBold.src, /local\('Arial Bold'\)/);
    assert.match(arialBold.src, /local\('Liberation Sans Bold'\)/, 'Linux (and the CI browser) has Liberation Sans, which has Arial\'s widths');
    assert.doesNotMatch(arialBold.src, /local\('Arial'\)/, 'regular Arial thickened by the browser is not bold Arial\'s width');
});

test('each face is scaled to Rajdhani\'s measured width, and bold is scaled further than regular', () => {
    const scale = (name, weight) => percent(facesOf(name).find(face => face['font-weight'] === weight)['size-adjust']);
    // measured ranges, with a little room either side
    const expected = [
        ['Rajdhani Fallback Arial', '100 599', 88, 92],
        ['Rajdhani Fallback Arial', '600 900', 83, 86],
        ['Rajdhani Fallback Roboto', '100 599', 88.5, 92],
        ['Rajdhani Fallback Roboto', '600 900', 88, 91],
    ];
    for (const [name, weight, low, high] of expected) {
        const value = scale(name, weight);
        assert.ok(value >= low && value <= high, `${name} ${weight}: size-adjust ${value}% is outside the measured ${low} to ${high}%`);
    }
    assert.ok(scale('Rajdhani Fallback Arial', '600 900') < scale('Rajdhani Fallback Arial', '100 599') - 4,
        'bold Arial is much wider than bold Rajdhani: one figure for both weights is the defect this law records');
});

test('each face keeps Rajdhani\'s own line metrics at its scale', () => {
    assert.equal(fallbackFaces().length, 4, 'two families, a regular and a bold face each');
    for (const face of fallbackFaces()) {
        const scale = percent(face['size-adjust']) / 100;
        const label = `${family(face)} ${face['font-weight']}`;
        assert.ok(Math.abs(percent(face['ascent-override']) - RAJDHANI_ASCENT / scale) < 0.15, `${label}: ascent-override should be ${(RAJDHANI_ASCENT / scale).toFixed(2)}%`);
        assert.ok(Math.abs(percent(face['descent-override']) - RAJDHANI_DESCENT / scale) < 0.15, `${label}: descent-override should be ${(RAJDHANI_DESCENT / scale).toFixed(2)}%`);
        assert.equal(face['line-gap-override'], '0%', label);
    }
});
