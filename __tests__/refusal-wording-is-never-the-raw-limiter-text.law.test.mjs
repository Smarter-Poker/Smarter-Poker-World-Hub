// REFUSAL-RAW-TEXT-1 (2026-12-22)
//
// The Merch Store and the Diamond Store cart showed a player the limiter's raw
// "Too many requests": both read the body's `error` text before they reached
// their own 429 wording, which therefore never ran. Three other screens said
// "try again later" without the wait the server had named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describeRefusal, isGenericRefusalBody } from '../src/lib/refusedRequest.mjs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** Runs the page's own message function, cut out of its source. */
function messageOf(path, start, name) {
    const source = read(path);
    const from = source.indexOf(start);
    assert.ok(from >= 0, `${path} has ${name}`);
    const end = Math.min(...['\n}\n', '\n};\n'].map(mark => source.indexOf(mark, from)).filter(at => at > 0)) + 2;
    return new Function('describeRefusal', 'isGenericRefusalBody', `${source.slice(from, end)};\nreturn ${name};`)(describeRefusal, isGenericRefusalBody);
}
const LIMITER = { error: 'Too many requests', retryAfter: 42 };

for (const [path, start, name] of [
    ['src/components/store/MerchStore.jsx', 'function errorMessageOf(', 'errorMessageOf'],
    ['pages/hub/diamond-store/cart.js', 'const checkoutErrorMessage = ', 'checkoutErrorMessage'],
]) {
    test(`${path}: a refusal says the real wait, never the limiter's raw text`, () => {
        const say = messageOf(path, start, name);
        const text = say(LIMITER, 429);
        assert.notEqual(text, 'Too many requests');
        assert.match(text, /42 Seconds/);
        assert.equal(say({ error: 'Daily Diamond Limit Reached' }, 429), 'Daily Diamond Limit Reached', "a route's own reason is kept");
        assert.match(say({}, 401), /Sign In Again/);
    });
}

test('screens that handle a 429 themselves word it with the wait the server named', () => {
    for (const path of ['src/components/poker-near-me/VenueReportProblem.jsx', 'src/components/settings/SignInDevicesCard.js', 'src/components/personal-assistant/LiveSpotQuickEntry.jsx']) {
        const source = read(path);
        assert.match(source, /429[\s\S]{0,120}describeRefusal\(/, path);
    }
    assert.match(describeRefusal({ status: 429 }, { retryAfter: 900 }, { lead: 'Too Many Reports.' }).message, /Too Many Reports\. .*15 Minutes/);
});

test('no page has a fixed sentence for a refusal while the server names the wait', () => {
    const fixed = /429[^\n]*\n?[^\n]*'(?:Too Many (?:Requests|Attempts|Reports|Checkout Attempts))[^']*(?:Moment|Later|Few Minutes)[^']*'/;
    for (const path of ['src/components/store/MerchStore.jsx', 'pages/hub/diamond-store/cart.js', 'src/components/poker-near-me/VenueReportProblem.jsx',
        'src/components/settings/SignInDevicesCard.js', 'src/components/personal-assistant/LiveSpotQuickEntry.jsx']) assert.doesNotMatch(read(path), fixed, path);
});
