// MAGAZINE ONE LOOK (Dan, 2026-12-23: "USE THE ACTUAL LOGO, NOT THE BRAIN";
// the sign-up and member boxes still had the older, flatter finish).
// Every magazine and news page that mounts the Weekly Wire bar or the member
// unlock box mounts it with the #SmarterDesign finish, the opt-in finish keeps
// the shared chrome rim and controls, and the magazine headers carry the real
// wordmark with a readable phone layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = process.env.REPO_ROOT || process.cwd();
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const BAR_PAGES = ['pages/hub/magazine/index.js', 'pages/hub/magazine/[issue].js', 'pages/hub/magazine/live.js', 'pages/hub/wire/index.js', 'pages/hub/article.js'];
const GATE_PAGES = ['pages/hub/magazine/index.js', 'pages/hub/magazine/[issue].js', 'pages/hub/wire/index.js', 'pages/hub/article.js'];

test('ONE LOOK 1: every magazine and news Weekly Wire bar uses the SmarterDesign finish', () => {
    for (const file of BAR_PAGES) {
        const src = read(file);
        const bars = src.match(/<NewsletterCaptureBar[\s\S]*?\/>/g) || [];
        assert.ok(bars.length >= 1, `${file} mounts the Weekly Wire bar`);
        for (const bar of bars) assert.match(bar, /finish="smarterdesign"/, `${file}: ${bar.slice(0, 80)}`);
    }
});

test('ONE LOOK 2: every magazine and news member box uses the SmarterDesign finish', () => {
    for (const file of GATE_PAGES) {
        const src = read(file);
        const gates = src.match(/<SmarterAccountUnlockGate[\s\S]*?\/>/g) || [];
        assert.ok(gates.length >= 1, `${file} mounts the member box`);
        for (const gate of gates) assert.match(gate, /finish="smarterdesign"/, `${file}: ${gate.slice(0, 80)}`);
    }
});

test('ONE LOOK 3: the opt-in finishes use the shared chrome rim and controls, sharp corners', () => {
    const bar = read('src/components/news/NewsletterCaptureBar.js');
    assert.match(bar, /sd \? `sd-panel \$\{styles\.sdCard\}`/);
    assert.match(bar, /sd \? `sd-button sd-primary \$\{styles\.sdSubmit\}`/);
    const gate = read('src/components/seo/SmarterAccountUnlockGate.jsx');
    assert.match(gate, /const sd = finish === 'smarterdesign'/);
    assert.equal((gate.match(/sd-panel \$\{styles\.sdFinish\}/g) || []).length, 2, 'both the guest and member states take the rim');
    assert.match(gate, /sd \? `sd-button sd-primary \$\{styles\.sdCta\}`/);
    for (const css of ['src/components/news/NewsletterCaptureBar.module.css', 'src/components/seo/SmarterSeoKit.module.css']) {
        const sheet = read(css);
        const sdBlocks = sheet.split(/\n(?=\.)/).filter((b) => /^\.sd[A-Z]/.test(b));
        for (const block of sdBlocks) {
            const radius = block.match(/border-radius:\s*(\d+)px/);
            assert.ok(!radius || Number(radius[1]) === 0, `${css}: ${block.split('{')[0].trim()} keeps sharp corners`);
        }
    }
});

test('ONE LOOK 4: magazine headers open with the wordmark, and phones dim the art behind the words', () => {
    for (const file of ['pages/hub/magazine/index.js', 'pages/hub/magazine/live.js']) {
        assert.match(read(file), /titleWordmark=\{\{ src: MAGAZINE_WORDMARK/, `${file} header carries the wordmark`);
    }
    const header = read('src/components/bankroll/BankrollImageHeader.jsx');
    assert.match(header, /const showSeal = seal && !titleWordmark/, 'the wordmark replaces the round seal');
    assert.match(header, /alt="Smarter\.Poker"/);
    const css = read('src/components/bankroll/BankrollImageHeader.module.css');
    const phone = css.slice(css.lastIndexOf('@media (max-width: 600px)'));
    assert.match(phone, /\.wordmarkTitle \.scene \{[^}]*opacity: 0\.3\d/, 'the art is dimmed on phones');
    assert.match(phone, /\.wordmarkTitle \.copy \{[^}]*text-shadow/, 'the copy carries a dark halo on phones');
});

// Dan, 2026-12-24 ("FIX AND FINISH EVERYTHING THAT IS STILL NEEDED WITH THE
// MAGAZINE"): the issue page's own toolbar still had flat, hand-painted teal
// buttons. Every control in the sticky reader header and the search row uses
// the shared chrome .sd-button, with .sd-primary for the active choice.
test('ONE LOOK 5: the issue toolbar uses the shared chrome controls, not flat painted buttons', () => {
    const src = read('pages/hub/magazine/[issue].js');
    const start = src.indexOf("position: 'sticky'");
    const end = src.indexOf('{speechSupported && audioBarOpen && activeAudioChapter && (');
    assert.ok(start > 0 && end > start, 'the reader header and search row are found');
    const toolbar = src.slice(start, end);
    assert.doesNotMatch(toolbar, /cursor: 'pointer'/, 'no hand-styled button is left in the toolbar');
    assert.doesNotMatch(toolbar, /#4fc1b3/i, 'the older flat teal is gone from the toolbar');
    assert.match(toolbar, /className=\{`sd-button\$\{viewMode === 'flipbook' \? ' sd-primary' : ''\}`\}/, 'the active view lights up');
    assert.ok((toolbar.match(/sd-button/g) || []).length >= 12, 'every toolbar control is a chrome button');
});
