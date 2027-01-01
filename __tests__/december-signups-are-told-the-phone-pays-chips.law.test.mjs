/**
 * LAW: A DECEMBER SIGNUP IS TOLD THE PHONE PAYS 25 CHIPS (Dan, 2026-12-23 and 12-24).
 *
 * "give all players who sign up in december free 25 chips when they join. and
 * another 25 chips if they do the 1 USD vip." The database paid it from Dec 23,
 * but the first screen every new player sees still said verifying a phone pays
 * "No VIP Or Chips". One player signed up on Dec 24, was sent to that screen, never
 * asked for a code, and the owner had to send his chips by hand.
 */
import assert from 'node:assert/strict';
import * as phoneVerification from '../src/lib/phoneVerification.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as decemberChips from '../src/lib/decemberSignupChips.mjs';
import { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = new Proxy({}, { get: (_t, name) => String(name) });

function load(path) {
    const code = ts.transpileModule(read(path), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module,
        exports: module.exports,
        require: (name) => {
            if (name.endsWith('.css')) return { __esModule: true, default: css };
            if (name.endsWith('VipKit')) return { VipMasthead: (p) => React.createElement('h1', { id: p.titleId }, p.title) };
            if (name.endsWith('vipSignupPromo.mjs')) return { VIP_SIGNUP_PROMO, VIP_SIGNUP_PROMO_COPY };
            if (name.endsWith('decemberSignupChips.mjs')) return decemberChips;
            if (name.endsWith('phoneVerification.mjs')) return phoneVerification;
            if (name.endsWith('VerifyRewardScene')) return load('src/components/gates/VerifyRewardScene.jsx');
            if (name === 'next/link') return { __esModule: true, default: (p) => React.createElement('a', p) };
            return require(name);
        },
    });
    return module.exports;
}
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const NEW_PLAYER = '2026-12-24T20:11:59.898769Z';
const OLDER = '2026-12-20T12:00:00Z';

test('the welcome pick keeps the paid and phone awards separate', () => {
    const { default: Choice } = load('src/components/gates/VerifyWelcomeChoice.jsx');
    const now = html(Choice, { introState: 'intro', signedUpAt: NEW_PLAYER, destinationLabel: 'Your Club Arena Table' });
    assert.match(now, /Waiting Next:/);
    assert.match(now, /Your Club Arena Table/);
    assert.match(now, /1 Month Of VIP, .*25 Chips &amp; 500 Diamonds/);
    assert.match(now, /Card Needed\. Then \$20\/Mo, Cancel Anytime After The First 10 Days Of Activation\. Once Per Account\./);
    // What the player is paid. 10 is the inviter's reward and was printed here until 2026-12-25.
    assert.match(now, /data-phone-reward="">25 Free Chips &amp; 500 Diamonds</);
    assert.doesNotMatch(now, /10 Free Chips/);
    assert.match(now, /No Card Needed\. Once Per Account\. Chips Go To KINGS CLUB Wallet\./);
    assert.doesNotMatch(now, /No VIP Or Chips/);
});

test('the welcome pick preserves all three interactive choice buttons across accounts', () => {
    const { default: Choice } = load('src/components/gates/VerifyWelcomeChoice.jsx');
    for (const signedUpAt of [OLDER, null, undefined]) {
        const rendered = html(Choice, { introState: 'intro', signedUpAt });
        assert.match(rendered, /data-welcome-choice="vip"/);
        assert.match(rendered, /data-welcome-choice="phone"/);
        assert.match(rendered, /data-welcome-choice="skip"/);
        // Nobody outside December 23 to February 28 is promised chips the phone does not pay.
        assert.match(rendered, /data-phone-reward="">500 Free Diamonds</);
        assert.doesNotMatch(rendered, /10 Free Chips|25 Free Chips|Chips Go To KINGS CLUB/);
    }
});

test('the phone and code screens name the same reward', () => {
    const { default: Console } = load('src/components/gates/VerificationConsole.jsx');
    const props = { stage: 'phone', phone: '', digits: '', code: '', cooldown: 0, formatPhone: (v) => v, choice: 'phone', onChangeChoice() {} };
    assert.match(html(Console, { ...props, signedUpAt: NEW_PLAYER }), /Verify Your Phone Number To Get 25 Free Chips And 500 Diamonds/);
    assert.match(html(Console, { ...props, stage: 'code', signedUpAt: NEW_PLAYER }), /Enter The Code To Claim 25 Free Chips And 500 Diamonds/);
    assert.doesNotMatch(html(Console, { ...props, signedUpAt: OLDER }), /25 Free Chips/);
});

test('the page hands both screens the date the account was made', () => {
    const page = read('pages/hub/verify-phone.js');
    assert.equal(page.match(/signedUpAt=\{user\?\.created_at\}/g)?.length, 2);
});

// 2026-12-25: the zero-flash hold moved from this page's own effect to the one
// gate every first screen shares (CLAUDE.md 10.73). The gate is part of
// `checking`, decided before paint, so Pick Your Welcome cannot draw ahead of it.
// Its behaviour is proven in the-spade-boom-is-first-on-first-sign-in.law.test.mjs.
test('referral welcome plays the Spade Boom before revealing Pick Your Welcome with zero flash', () => {
    const page = readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url), 'utf8');
    assert.match(page, /const checking = authChecking \|\| !user\?\.id \|\| !profileChecked \|\| !openingSettled;/);
    assert.match(page, /stage === 'choose' && !checking && !alreadyVerified \? \(\s*<VerifyWelcomeChoice/);
    assert.match(page, /<>\s*\{OpeningComponent\}/);
});

test('Both needs the paid intro offer and the additional phone chips', () => {
    const { default: Choice } = load('src/components/gates/VerifyWelcomeChoice.jsx');
    const props = { introState: 'intro', signedUpAt: '2027-03-01T05:59:59Z', onChooseBoth() {} };
    const both = html(Choice, props);
    assert.match(both, /data-welcome-choice="both"/);
    assert.match(both, /50 Promo Chips &amp; 1,000 Diamonds/);
    assert.doesNotMatch(html(Choice, { ...props, signedUpAt: '2027-03-01T06:00:00Z' }), /data-welcome-choice="both"/);
    assert.doesNotMatch(html(Choice, { ...props, introState: 'regular' }), /data-welcome-choice="both"/);
});

test('Both leads to checkout after the verified phone step, without rearming the opening', () => {
    const { default: Console } = load('src/components/gates/VerificationConsole.jsx');
    const props = { choice: 'both', signedUpAt: NEW_PLAYER, stage: 'phone', phone: '', digits: '', code: '', cooldown: 0, formatPhone: (v) => v, onChangeChoice() {} };
    assert.match(html(Console, props), /Your Pick: Both/);
    const confirmed = html(Console, { ...props, stage: 'done', promoChips: 25, checkoutHref: '/hub/vip-membership/monthly', continueLabel: 'Continue To VIP Checkout' });
    assert.match(confirmed, /Continue To VIP Checkout/);
    assert.doesNotMatch(confirmed, /Play Your First Hand Now/);
    assert.doesNotMatch(read('pages/hub/verify-phone.js'), /setItem\('just_authenticated'/);
});
