// THE PHONE COUNTRY MENU IS EXACTLY WHAT THE SERVER WILL TEXT (2026-12-25).
// The menu and the send guard were two hand-written lists. The guard was widened
// on 2026-12-24 and the menu was not: it offered countries the server refuses and
// hid sixteen it accepts, so a Hungarian player had no row to pick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCountryCallingCode } from 'libphonenumber-js/max';
import { COUNTRY_CODES, dialCodeForCountryName, normalizePhone, splitStoredPhone } from '../src/lib/phoneVerification.mjs';
import { SMS_ALLOWED_COUNTRIES, checkSmsDestination } from '../src/lib/smsSendGuard.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const rows = COUNTRY_CODES.filter((entry) => entry.code !== 'other');

test('every country offered is one we text, and every country we text is offered once', () => {
    assert.deepEqual(rows.flatMap((entry) => [...entry.regions]).sort(), [...SMS_ALLOWED_COUNTRIES].sort());
    assert.equal(new Set(rows.map((entry) => entry.code)).size, rows.length, 'one row per dial code');
    for (const entry of rows) {
        for (const region of entry.regions) assert.equal(entry.code, `+${getCountryCallingCode(region)}`, region);
    }
});

test('a number typed the way locals write it passes the guard, and survives a reload', () => {
    for (const [code, local, e164] of [
        ['+36', '20 123 4567', '+36201234567'], ['+385', '091 234 5678', '+385912345678'],
        ['+420', '601 123 456', '+420601123456'], ['+44', '07400 123456', '+447400123456'],
        ['+39', '312 345 6789', '+393123456789'], ['+1', '(312) 555-1234', '+13125551234'],
    ]) {
        assert.equal(normalizePhone(local, code), e164);
        assert.equal(checkSmsDestination(e164).ok, true, e164);
        assert.equal(splitStoredPhone(e164).countryCode, code);
    }
});

test('a player starts on their own country: every name on a row is one signup stores', () => {
    const stored = read('../src/lib/countries.js');
    for (const entry of rows) for (const name of entry.names) {
        assert.ok(stored.includes(`'${name}'`), `${name} is not a signup country name`);
        assert.equal(dialCodeForCountryName(name), entry.code);
    }
    for (const name of ['India', 'Brazil', '', null, 'Nowhere']) assert.equal(dialCodeForCountryName(name), null);
    const page = read('../pages/hub/verify-phone.js');
    assert.match(page, /&& countryCodeRef\.current === '\+1' && !phoneRef\.current\) \{\s*setCountryCode\(info\.homeDialCode\)/, 'never over a number already there');
    // The browser holds no grant on profiles.country: asking for it fails the whole read.
    assert.doesNotMatch(page, /\.select\('[^']*\bcountry\b/);
    assert.match(read('../pages/api/sms/send-otp.js'), /homeDialCode = dialCodeForCountryName\(home\?\.country\);/);
});

test('there is one menu list, and the console uses it', () => {
    const consoleSrc = read('../src/components/gates/VerificationConsole.jsx');
    assert.match(consoleSrc, /countryCodes = COUNTRY_CODES/);
    assert.doesNotMatch(consoleSrc, /code: '\+\d/, 'no second hand-written list');
    // The artwork prints "US Mobile Number"; the live label always covers it.
    assert.match(consoleSrc, /<label className=\{styles\.liveLabel\} htmlFor/);
    assert.doesNotMatch(consoleSrc, /Worldwide/, 'we do not call every country');
});
