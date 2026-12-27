#!/usr/bin/env node
/**
 * Can this pull request change anything a browser would show? (2026-12-24)
 *
 * Prints app=true or app=false for $GITHUB_OUTPUT. Only a change made ENTIRELY
 * of files on the list below answers false. Anything else, an empty list, or a
 * diff that cannot be read answers true: "could not tell" runs every browser
 * gate. The list names what a page cannot read, never what it can.
 *
 * A SIMPLE CHANGE IS BUILT AND NOT BROWSED (2026-12-27, owner order; change-tier.mjs says which).
 * build=true builds the site, so a page that cannot be built never merges; app=true also opens it
 * in fourteen groups of browser tests.
 *
 * WHY IT DOES NOT CHOOSE BETWEEN THE PARTS (measured 2026-12-26). Following
 * every import from each part's pages, the API routes those pages can call
 * and _app, a choice would have skipped 34 of the 900 parts of the last 60
 * merges, 0.6 machines for each pull request: nearly every change touches
 * something _app loads, artwork, or an API more than one page calls. It could
 * not be proved safe either: Tailwind builds one stylesheet for every page from
 * every file under src and pages. Record: docs/ops/delivery-speed.md.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { needsABuild, tierOf } from './change-tier.mjs';

const CANNOT_REACH_A_PAGE = [
    /^docs\//,
    /^\.agent\//,
    /^[^/]+\.md$/,
    /^supabase\/migrations\//,
    /^supabase\/history\//,
    /^(?:__tests__|tests)\//,
    /^\.husky\//,
    /^\.github\/ISSUE_TEMPLATE\//,
    /^\.github\/scripts\//,
    // This workflow is excepted: a change to the browser gates runs them.
    /^\.github\/workflows\/(?!global-footer-e2e\.yml$)[^/]+$/,
];

export function changesTheApp(files) {
    if (!Array.isArray(files) || files.length === 0) return true;
    return files.some((file) => !CANNOT_REACH_A_PAGE.some((rule) => rule.test(file)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    let files = [];
    try {
        // The checkout is the pull request merged into main; its first parent is main.
        files = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', 'HEAD^1', 'HEAD'], { encoding: 'utf8' })
            .split('\0')
            .filter(Boolean);
    } catch (error) {
        console.log(`could not read the change (${error.message.split('\n')[0]}); running every browser gate`);
    }
    const reaches = process.env.GITHUB_EVENT_NAME !== 'pull_request' || changesTheApp(files);
    const simple = process.env.GITHUB_EVENT_NAME === 'pull_request' && tierOf(files).tier === 'simple';
    const app = reaches && !simple;
    const build = reaches && (!simple || needsABuild(files));
    console.log(`${files.length} changed file(s); browser gates ${app ? 'run' : simple ? 'are not needed: a simple change' : 'are not needed: nothing here reaches a page'}; the site is ${build ? '' : 'not '}built`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `app=${app}\nbuild=${build}\n`);
}
