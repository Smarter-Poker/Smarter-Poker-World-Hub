// ONE PHONE HAS ONE SPELLING (CLAUDE.md 10.73). 500 Diamonds are paid once per
// phone, and "once" is decided by comparing numbers. Until 2026-12-25 rules of
// thumb wrote the number: one UK handset could be +447911123456 and
// +4407911123456, two accounts and two rewards, while every Italian mobile in
// 391 to 393 was refused. libphonenumber writes it now, on both SMS routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { resolvePhone, checkSmsDestination } from '../src/lib/smsSendGuard.mjs';
import { COUNTRY_CODES, formatPhoneDisplay } from '../src/lib/phoneVerification.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every way a person writes one phone is one number', () => {
    const phones = {
        '+447911123456': [['07911 123456', '+44'], ['+44 (0)7911 123456', '+44'], ['+4407911123456', '+1'], ['447911123456', '+44'], ['0044 7911 123456', '+1']],
        '+37061234567': [['8 612 34567', '+370'], ['+370 8 612 34567', '+370'], ['612 34567', '+370']],
        '+393921234567': [['392 123 4567', '+39'], ['+39 392 123 4567', '+1'], ['39 392 123 4567', '+39']],
        '+36201234567': [['06 20 123 4567', '+36'], ['20 123 4567', '+36']],
        '+4915123456789': [['49 1512 3456789', '+49'], ['0151 23456789', '+49']],
        '+17088863172': [['1 708 886 3172', '+1'], ['(708) 886-3172', '+1'], ['7088863172', '+1'], ['+1 708 886 3172', '+44']],
        '+376312345': [['312345', '+376'], ['+376 312345', 'other']],
    };
    for (const [number, written] of Object.entries(phones)) {
        for (const [text, dial] of written) assert.equal(resolvePhone(text, dial), number, `${text} under ${dial}`);
    }
});

test('a number the guard accepts is already the spelling that is stored', () => {
    const junk = ['0', '00', '8', '(0)', '1', '06', ''];
    for (const { code } of COUNTRY_CODES) {
        for (const prefix of junk) {
            for (const local of ['7911123456', '61234567', '612345678', '3921234567', '15123456789', '7088863172']) {
                for (const text of [`${prefix}${local}`, `${code === 'other' ? '+44' : code}${prefix}${local}`]) {
                    const number = resolvePhone(text, code);
                    if (!checkSmsDestination(number).ok) continue;
                    assert.equal(parsePhoneNumberFromString(number).number, number, `${text} under ${code}`);
                }
            }
        }
    }
});

test('what is not a number is still refused', () => {
    for (const text of ['', 'hello', null, undefined, '123', '+999 1234567']) assert.equal(checkSmsDestination(resolvePhone(text, '+1')).ok, false);
});

test('both SMS routes ask the one function, and the page checks the number that was texted', () => {
    for (const route of ['send-otp', 'verify-otp']) {
        const source = read(`pages/api/sms/${route}.js`);
        assert.match(source, /const cleanPhone = resolvePhone\(phone, countryCode \|\| '\+1'\);/);
        assert.doesNotMatch(source, /normalizePhone\(/);
    }
    const page = read('pages/hub/verify-phone.js');
    assert.match(page, /const storedDest = data\.phone \|\| normalizedPhone;/);
    assert.match(page, /const verifyPhone = sentPhone \|\| normalizedPhone;/);
});

test('a pasted US number with its 1 keeps its last digit', () => {
    assert.equal(formatPhoneDisplay('1 708 886 3172', '+1'), formatPhoneDisplay('7088863172', '+1'));
});
