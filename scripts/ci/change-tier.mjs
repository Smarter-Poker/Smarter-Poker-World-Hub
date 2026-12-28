#!/usr/bin/env node
/**
 * NOT EVERY CHANGE IS THE SAME (2026-12-27, owner order).
 *
 * Dan: "YOU CAN NOT TREAT EVERY SINGLE MERGE THE SAME! SIMPLE MERGES LIKE [an] AVATAR SWAP DOESN'T
 * NEED 30 CHECKS! IF ITS NOT PART OF A MONEY SYSTEM IT DOESN'T NEED 30 CHECKS!" That day a change of
 * three files that let a picture frame grow ran 34 checks and 131 machine minutes: a database
 * server, the scrapers, the Trivia budgets and fourteen groups of browser tests.
 *
 *   full    money, sign-in, the database, the frame of every page, and the way the site is built and
 *           checked. A mistake there costs a player something or reaches every page. Everything runs.
 *   simple  all the rest. The site is built, the live database is asked whether it has what the code
 *           names, and the tests that read what changed run (first-try-checks.mjs), on one machine.
 *
 * A full change still runs only the parts it can break: the scrapers are not run for a store page,
 * nor fourteen groups of browser tests for a server route. A change that cannot be read runs
 * everything. Prints tier and parts for $GITHUB_OUTPUT.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CODE = /\.(?:[cm]?[jt]sx?|py|sh)$/;
/** Read by people: a name in their path decides nothing. */
const TALK = /^(?:docs|\.agent|__tests__|tests)\/|^[^/]+\.md$/;

const SCRAPERS = /(?:scrap|pokeratlas|bravo|ingest)[^/]*\.(?:py|[mc]?js|sql|yml)$|^scripts\/requirements.*\.txt$/i;

/** Full, whatever kind of file it is. */
const ALWAYS_FULL = [
    [/^supabase\//, 'the database'],
    [/^\.github\/workflows\/(?:build-safety-gate|global-footer-e2e|supabase-invariants|no-conflict-markers|undefined-identifier-guard|audit-marker-guard|safe-area-top-guard)\.yml$/, 'one of the checks'],
    [SCRAPERS, 'the venue and tournament scrapers'],
    [/^(?:\.github(?!\/workflows)|\.husky|config|patches|vendor|e2e(?!\/(?:hub-live|first-sign-in-live))|scripts\/(?:ci|hooks|qualification|security))\/|^scripts\/(?:vercel|patch|copy|run|build|prebuild|postbuild|deploy|install|push|git|agent|guard|openclaw|yt-transcode-worker)/, 'how the site is built and checked'],
    [/^[^/]+\.(?:[cm]?[jt]s|json)$|^\.(?:vercelignore|npmrc|nvmrc|gitattributes)$/, 'how the site is built'],
    [/^public\/(?:.+\/)?(?:sw|service-worker|OneSignal|workbox)[^/]*$/, 'a service worker, which stays on the device'],
    [/^pages\/_/, 'part of every page'],
    [/^src\/components\/ui\/(?:UniversalHeader|ApprovedHeader|BottomNavBar|HamburgerMenu|WorldCommandDock|GlobalPageOverlay|PageErrorBoundary)/, 'part of every page'],
    [/^(?:pages\/api|src\/lib)\/(?:gates|admin|security|internal|emergency|session|webhooks|club-arena|poker-engine|horses)\/|^pages\/admin\/|^src\/lib\/(?:server|probe|relay|admin|claim|mfa)[A-Z]|^pages\/api\/cron\/signup|geo-block|^migrations\//, 'who may do what'],
    [/^(?:src\/)?lib\/(?:supabase|api)[^/]*\.[jt]sx?|^src\/(?:contexts\/|stores\/)|(?:Provider|Context)\.[jt]sx?$/, 'shared by many pages'],
];
const word = (words) => new RegExp(`(?:^|[/._-]|[a-z](?=[A-Z]))(?:${words})(?:s|ed|ing)?(?:[/._-]|[A-Z]|$)`, 'i');
/** Full when code is named after it. A picture called "vip-crown.webp" is a picture. */
const MONEY = word('checkout|purchase|pay|payment|payout|wallet|cashier|cashout|billing|refund|stripe|revenuecat|invoice|store|shop|diamond|vip|promo|promotion|reward|referral|staking|marketplace|offerwall|mint|escrow|settlement|settle|entitlement|chip|merch|gift|economy|bonus|ledger');
const SIGN_IN = word('auth|login|signin|signup|password|mfa|permission|roles?|csrf|phone|verify|account|privacy|private|access|visibility|moderation|block|admin|staff|claim');
/** What a stranger, a robot or a map is handed: an address here is a player's home (#5002, 2026-12-27). */
const HANDED_TO_ANYONE = /^pages\/api\/(?:public|social|ai)\/|^pages\/api\/poker\/venues/;
/** On the server, code that moves money without saying so in its name. */
const MOVES_MONEY = /^[+-](?!\s*(?:\/\/|\*)).*(?:add_diamonds|diamond_balance|chip_balance|debit|credit_|wallet|\bstripe\b|refund|payout|is_vip|vip_expires|premium_feature_access|getUser\(|service_role)/im;
/** The same, anywhere in the file: a fault two hundred lines from the debit still decides who is charged. */
const HOLDS_MONEY = /add_diamonds|deduct_diamonds|(?:diamond|chip|promo)_balance|fn_promo_disburse|\bstripe\b|payment_intent|premium_feature_access|vip_expires/i;
/** On a screen, the call that spends, buys or grants. A change near it changes what it sends. */
const SPENDS = /['"`]\/api\/(?:store|diamonds|offerwall|rewards|gates|promo|club-arena|live\/gift)\/|\.rpc\(/;
const NEAR = 8;
const SERVER = /^(?:pages\/api|src\/lib|lib|server|app\/api)\//;
/** A workflow edit that only lists a test by name changes nothing about how the site is checked. */
const LISTS_A_TEST = /^[+-]\s*(?:#.*|(?:node --test )?[\w./ -]*\.(?:test|law\.test)\.m?js(?: [\w./-]+\.test\.m?js)*\s*\\?)?$/;

const changedLines = (diff) => (diff ?? '').split('\n').filter((line) => /^[+-](?![+-]{2} )/.test(line));

const code = (text) => (text ?? '').split('\n').filter((line) => !/^[ +-]?\s*(?:\/\/|\*|\/\*)/.test(line)).join('\n');

/**
 * `diffOf(path)` gives one file's diff with the lines around each change, `bodyOf(path)` the whole
 * file. Without the diff, nothing is excused.
 */
export function tierOf(files, diffOf = () => null, bodyOf = () => '') {
    const full = (why) => ({ tier: 'full', why });
    if (!Array.isArray(files) || files.length === 0) return full('the change could not be read');
    for (const file of files) {
        if (TALK.test(file)) continue;
        if (/^\.github\/workflows\//.test(file)) {
            const lines = changedLines(diffOf(file));
            if (lines.length && lines.every((line) => LISTS_A_TEST.test(line))) continue;
        }
        const always = ALWAYS_FULL.find(([rule]) => rule.test(file));
        if (always) return full(`${file} is ${always[1]}`);
        if (!CODE.test(file)) continue;
        if (MONEY.test(file)) return full(`${file} is about money`);
        if (SIGN_IN.test(file)) return full(`${file} is about sign-in or who may do what`);
        if (HANDED_TO_ANYONE.test(file)) return full(`${file} decides what anyone may read`);
        if (SERVER.test(file) && MOVES_MONEY.test(changedLines(diffOf(file) ?? '+wallet').join('\n'))) return full(`${file} changes a line about money or sign-in`);
        if (SERVER.test(file) && HOLDS_MONEY.test(code(bodyOf(file)))) return full(`${file} moves money`);
        if (!SERVER.test(file) && SPENDS.test(code(diffOf(file)))) return full(`${file} changes what is around a call that spends or grants`);
    }
    return { tier: 'simple', why: `${files.length} file(s), none about money, sign-in, the database or every page` };
}

const BUILD = /^(?:package(?:-lock)?\.json|next\.config\.\w+|vercel\.json|\.vercelignore)$|^\.github\/workflows\/build-safety-gate\.yml$|^scripts\/ci\/change-tier\.mjs$/;

/** The parts of "Pre-Deploy Safety Checks" that a change can break. */
export function partsFor(tier, files) {
    if (tier === 'simple') return ['safety-simple'];
    const any = (rule) => !files.length || files.some((file) => BUILD.test(file) || rule.test(file));
    return [
        'safety-source',
        'safety-tests',
        'safety-training',
        ...(any(/^supabase\/|\.sql$|pg17|postgres|^scripts\/ci\/|^pages\/api\/|^src\/lib\//i) ? ['safety-postgres'] : []),
        ...(any(SCRAPERS) ? ['safety-scrapers'] : []),
    ];
}

/** Does it change what a browser draws, or how the browser tests run? */
const DRAWN = /^(?:pages\/(?!api\/)|src\/(?!lib\/(?:offerwall|cron|admin|server)\/)|public\/|styles\/|data\/|content\/|vendor\/|patches\/|e2e\/|middleware\.|playwright\.config|scripts\/qualification\/|\.github\/workflows\/global-footer-e2e\.yml$)/;
export const reachesABrowser = (files) => !files.length || files.some((file) => BUILD.test(file) || DRAWN.test(file));

/** Pictures and documents alone cannot break a build. */
export const needsABuild = (files) => !files.length || files.some((file) => /\.(?:[cm]?[jt]sx?|s?css|json)$/.test(file) && !TALK.test(file));

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
/** On GitHub the checkout is the pull request merged into main, whose first parent is main. */
export const changedFiles = () => git('diff', '--no-renames', '--name-only', '-z', 'HEAD^1', 'HEAD').split('\0').filter(Boolean);
export const diffOfChange = (file) => git('diff', '--no-renames', `--unified=${NEAR}`, 'HEAD^1', 'HEAD', '--', file);
/** Both sides: taking the debit out of a file is a change to the money too. */
export const bodyOfChange = (file) => ['HEAD^1', 'HEAD'].map((side) => {
    try { return execFileSync('git', ['show', `${side}:${file}`], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; }
}).join('\n');

/** The answer for the pull request this job is running for. */
export function thisChange() {
    if (process.env.GITHUB_EVENT_NAME !== 'pull_request') return { tier: 'full', why: 'not a pull request', files: [] };
    try {
        const files = changedFiles();
        return { ...tierOf(files, diffOfChange, bodyOfChange), files };
    } catch (error) {
        return { tier: 'full', why: `could not read the change: ${error.message.split('\n')[0]}`, files: [] };
    }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const { tier, why, files } = thisChange();
    const parts = partsFor(tier, files);
    console.log(`${tier}: ${why}\nruns: ${parts.join(', ')}`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tier=${tier}\nparts=${JSON.stringify(parts)}\n`);
}
