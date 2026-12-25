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
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import { isDecemberSignup } from '../src/lib/decemberSignupChips.mjs';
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
            if (name.endsWith('decemberSignupChips.mjs')) return { isDecemberSignup };
            if (name === 'next/link') return { __esModule: true, default: (p) => React.createElement('a', p) };
            return require(name);
        },
    });
    return module.exports;
}
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const NEW_PLAYER = '2026-12-24T20:11:59.898769Z';
const OLDER = '2026-12-20T12:00:00Z';

test('the welcome pick offers a December signup 25 free chips for the phone alone', () => {
    const { default: Choice } = load('src/components/gates/VerifyWelcomeChoice.jsx');
    const now = html(Choice, { introState: 'intro', signedUpAt: NEW_PLAYER });
    assert.match(now, /25 Free Chips And 500 Diamonds/);
    assert.match(now, /500 Diamonds And Another 25 Chips/);
    assert.doesNotMatch(now, /No VIP Or Chips/);
});

test('an account made before Dec 23 is never promised the chips', () => {
    const { default: Choice } = load('src/components/gates/VerifyWelcomeChoice.jsx');
    for (const signedUpAt of [OLDER, null, undefined]) {
        const then = html(Choice, { introState: 'intro', signedUpAt });
        assert.match(then, /No VIP Or Chips/);
        assert.doesNotMatch(then, /25 Free Chips/);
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
