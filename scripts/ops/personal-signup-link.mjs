#!/usr/bin/env node
/**
 * Print a personal prefilled signup link for one lead (Route A, 2026-12-19).
 *
 *   node scripts/ops/personal-signup-link.mjs --invite ZG9YGMZ \
 *     --first Jane --last Doe --email jane@example.com --phone 5125550100
 *
 * The link opens the branded Kings Club invite signup with First Name, Last
 * Name and Email filled in, and the phone filled in on the verify step. The
 * lead still chooses their own password, alias and every submit. Text the
 * link to that lead only: it carries their own details.
 */
import { buildPersonalSignupLink, parseSignupPrefill } from '../../src/lib/signupPrefill.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
};

if (args.includes('--help') || args.length === 0) {
    console.log('Usage: personal-signup-link.mjs --invite CODE [--first F] [--last L] [--name "Full Name"] [--email E] [--phone P]');
    process.exit(args.length === 0 ? 1 : 0);
}

const input = { inviteCode: opt('invite'), firstName: opt('first'), lastName: opt('last'), fullName: opt('name'), email: opt('email'), phone: opt('phone') };
const link = buildPersonalSignupLink(input);
const kept = parseSignupPrefill(Object.fromEntries(new URL(link).searchParams));
const dropped = [['first', 'firstName'], ['last', 'lastName'], ['email', 'email'], ['phone', 'phone']]
    .filter(([flag, key]) => opt(flag) && !kept[key]).map(([flag]) => flag);

console.log(link);
if (!/\/i\/[A-HJ-NP-Z2-9]{7}/.test(link)) console.error('warning: no valid --invite code; link opens plain signup without the club invite');
if (dropped.length) console.error(`warning: dropped invalid value(s): ${dropped.join(', ')}`);
