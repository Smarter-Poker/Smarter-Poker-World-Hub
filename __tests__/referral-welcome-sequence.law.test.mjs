/**
 * LAW: NEW REFERRAL SIGNUP SEQUENCE - SPADE BOOM -> 1:1 PICK YOUR WELCOME -> GEEVES TUTORIAL.
 *
 * Permanently hardens the invariants fixed on 2026-12-25/26:
 *   1. Cold hydration on /hub/verify-phone?welcome=1 reads welcome/next/redirect from
 *      window.location.search before router.isReady so selfPath, pendingDestinationLabel,
 *      and useFirstSignInOpening never lose ?welcome=1 or ?next= on render #1.
 *   2. VerifyWelcomeChoice renders the live 1:1 WebP backdrop (pick-your-welcome-v2.webp)
 *      with perspective-clipped trapezoidal shimmer, live shimmerSweep + auraPulse, z-index
 *      above UniversalHeader and below CinematicIntro, full-bleed mobile layout, and all 3
 *      clickable choices (vip, phone, skip).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import { isDecemberSignup } from '../src/lib/decemberSignupChips.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const cssProxy = new Proxy({}, { get: (_t, name) => String(name) });

function loadComponent(path) {
    const code = ts.transpileModule(read(path), {
        compilerOptions: {
            jsx: ts.JsxEmit.ReactJSX,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
        },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module,
        exports: module.exports,
        require: (name) => {
            if (name.endsWith('.css')) return { __esModule: true, default: cssProxy };
            if (name.endsWith('vipSignupPromo.mjs')) return { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY };
            if (name.endsWith('decemberSignupChips.mjs')) return { isDecemberSignup };
            return require(name);
        },
    });
    return module.exports;
}

test('verify-phone hydrates welcome, next, and redirect before router.isReady and gates Pick Your Welcome behind useFirstSignInOpening', () => {
    const src = read('pages/hub/verify-phone.js');
    const openingSrc = read('src/world/components/FirstSignInOpening.tsx');
    const initialQueryIdx = src.indexOf('const initialQuery = router.isReady === false');
    const isWelcomeIdx = src.indexOf("const isWelcome = (router.query.welcome ?? initialQuery?.get('welcome')) === '1'");
    assert.ok(initialQueryIdx > 0, 'initialQuery must exist for cold hydration');
    assert.ok(isWelcomeIdx > initialQueryIdx, 'isWelcome must fall back to initialQuery?.get("welcome")');
    assert.match(src, /initialQuery\?\.get\('next'\)/);
    assert.match(src, /initialQuery\?\.get\('redirect'\)/);
    assert.match(src, /useFirstSignInOpening\(\{/);
    assert.match(src, /!openingSettled/);
    assert.match(openingSrc, /data-testid="first-sign-in-cover"/);
    assert.match(openingSrc, /<CinematicIntro onComplete=\{finish\} \/>/);
});

test('VerifyWelcomeChoice enforces the 1:1 WebP clone, perspective shimmer, stacking order, and all 3 interactive buttons', () => {
    const css = read('src/components/gates/VerifyWelcomeChoice.module.css');
    const bgMatch = css.match(/background-image:\s*url\('(\/images\/pick-your-welcome[^']+\.webp)'\)/);
    assert.ok(bgMatch, 'VerifyWelcomeChoice.module.css must reference a pick-your-welcome WebP backdrop');
    assert.ok(
        existsSync(new URL(`../public${bgMatch[1]}`, import.meta.url)),
        `public${bgMatch[1]} must exist on disk`
    );
    assert.match(css, /z-index:\s*9500/);
    assert.match(css, /clip-path:\s*polygon\(/);
    assert.match(css, /@keyframes shimmerSweep/);
    assert.match(css, /@keyframes auraPulse/);
    assert.match(css, /@media \(max-width:\s*520px\)/);

    const { default: VerifyWelcomeChoice } = loadComponent('src/components/gates/VerifyWelcomeChoice.jsx');
    const defaultHtml = renderToStaticMarkup(
        React.createElement(VerifyWelcomeChoice, {
            introState: 'intro',
            signedUpAt: '2026-12-25T12:00:00Z',
            destinationLabel: 'Your Club Arena Table',
        })
    );
    assert.match(defaultHtml, /data-welcome-choice="vip"/);
    assert.match(defaultHtml, /data-welcome-choice="phone"/);
    assert.match(defaultHtml, /data-welcome-choice="skip"/);
    assert.doesNotMatch(defaultHtml, /statusPillOverride/, 'default destination leaves 1:1 artwork pill untouched');

    const customHtml = renderToStaticMarkup(
        React.createElement(VerifyWelcomeChoice, {
            introState: 'intro',
            signedUpAt: '2026-12-25T12:00:00Z',
            destinationLabel: 'Your Full GTO Leak Report',
        })
    );
    assert.match(customHtml, /statusPillOverride/, 'custom destination renders dynamic status pill override');
    assert.match(customHtml, /Your Full GTO Leak Report/);
});
