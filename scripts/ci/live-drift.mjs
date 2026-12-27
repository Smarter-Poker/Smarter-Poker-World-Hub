#!/usr/bin/env node
/**
 * Runs every code-against-production check in full and keeps one issue open
 * while any fails (.github/workflows/live-drift.yml, 2026-12-24).
 *
 *   run <file>      runs LIVE_CHECKS, writes the results, always exits 0
 *   report <file>   opens, updates or closes the `live-drift` issue
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readCheckFindings } from './lib/check-findings.mjs';

/** Each is wrapped by only-new-problems.mjs on pull requests, so each needs this reader. */
export const LIVE_CHECKS = [
    'scripts/check-reward-catalog-drift.mjs',
    'scripts/ci/check-phantom-tables.mjs',
    'scripts/ci/check-phantom-columns.mjs',
    'scripts/ci/check-phantom-rpcs.mjs',
    'scripts/ci/check-rpc-contract.mjs',
    'scripts/ci/check-policy-function-grants.mjs',
    'scripts/ci/check-cron-liveness.mjs',
];
const LABEL = 'live-drift';
const TITLE = 'Production and the code on main disagree';

/** failing: found problems. unknown: no key, a crash, or a timeout. Neither is a pass. */
export function verdict({ status, output, stdout }) {
    const text = output ?? stdout ?? '';
    if (/SKIP(PED|S)?\b/.test(text) && /not set|absent|missing/i.test(text)) return 'unknown';
    try {
        const findings = readCheckFindings(stdout ?? text);
        if (findings) {
            if (status === 0 && findings.length === 0) return 'ok';
            if (status === 1) return 'failing';
        }
    } catch {
        return 'unknown';
    }
    return status === 0 ? 'ok' : status === 1 ? 'failing' : 'unknown';
}

export function decide(results, open) {
    const bad = results.filter((r) => r.verdict !== 'ok');
    if (results.length !== LIVE_CHECKS.length) throw new Error('a live check did not run');
    if (!bad.length) return open ? { action: 'close', body: 'Every live check passes on main again.' } : { action: 'none' };
    const body = [
        'After the last merge, these checks do not pass against production. They no longer hold up other pull requests, so this issue is where they are seen.',
        ...bad.map((r) => `### ${r.verdict === 'failing' ? 'Mismatch' : 'Could not tell'}: \`${r.check}\`\n\n\`\`\`\n${r.output.trim().split('\n').slice(-40).join('\n').slice(-6000)}\n\`\`\``),
        'If you just installed a database change, merging its code closes this. Otherwise fix the side that is wrong. It closes itself when every check passes.',
    ].join('\n\n');
    return { action: open ? 'update' : 'open', body };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const [mode, file] = process.argv.slice(2);
    if (mode === 'run') {
        const results = LIVE_CHECKS.map((check) => {
            const { status, stdout, stderr } = spawnSync(process.execPath, [check], { encoding: 'utf8', timeout: 180_000, maxBuffer: 1 << 28 });
            const output = `${stdout ?? ''}\n${stderr ?? ''}`;
            const result = { check, status, output, stdout: stdout ?? '', verdict: verdict({ status, output, stdout }) };
            console.log(`${result.verdict}\t${check}`);
            return result;
        });
        writeFileSync(file, JSON.stringify(results));
    } else if (mode === 'report') {
        const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
        const repo = process.env.GITHUB_REPOSITORY;
        const results = JSON.parse(readFileSync(file, 'utf8'));
        const open = JSON.parse(gh('issue', 'list', '--repo', repo, '--label', LABEL, '--state', 'open', '--json', 'number'))[0]?.number;
        const { action, body } = decide(results, open);
        const foot = `\n\n_Raised by .github/workflows/live-drift.yml on ${process.env.GITHUB_SHA?.slice(0, 9)}._`;
        if (action === 'open') {
            gh('label', 'create', LABEL, '--repo', repo, '--color', 'B60205', '--force');
            gh('issue', 'create', '--repo', repo, '--label', LABEL, '--title', TITLE, '--body', body + foot);
        } else if (action === 'update') gh('issue', 'edit', String(open), '--repo', repo, '--body', body + foot);
        else if (action === 'close') gh('issue', 'close', String(open), '--repo', repo, '--comment', body);
        console.log(`live-drift: ${action}`);
    } else {
        console.error('usage: live-drift.mjs run|report <file>');
        process.exit(2);
    }
}
