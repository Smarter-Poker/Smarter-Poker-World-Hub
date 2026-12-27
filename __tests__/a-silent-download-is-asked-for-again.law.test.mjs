// A CHECK NEVER WAITS ON A SILENT DOWNLOAD (2026-12-26).
//
// "Policy functions are executable" waited 62 minutes for its code at 2:28 AM
// Chicago, and "Vercel Build Parity" 20 minutes the evening before. A normal
// checkout takes 14 seconds. git waits for ever on a connection that is open and
// silent, and actions/checkout retries only a fetch that ends.
//
// Two guards, because one is not enough. git drops a transfer under 1,024 bytes a
// second (not 1: a server preparing its answer sends a 5-byte "still here" packet
// every five seconds, exactly 1 byte a second). But git has no limit while it is
// still CONNECTING: this change's own first run hung for five minutes with that
// setting on. So in every workflow that decides a merge the checkout step has a
// limit of its own, and a second step asks again. Real git is run here for both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { isSecondTryOf } from './checkout-twice.mjs';

const DIR = new URL('../.github/workflows/', import.meta.url);
const workflows = readdirSync(DIR)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => ({ name, text: readFileSync(new URL(name, DIR), 'utf8') }))
    .filter(({ text }) => /^\s*(?:- )?uses: actions\/checkout@/m.test(text));
/** The workflow-level env block, or an empty string. */
const topEnv = (text) => /^env:\n((?:[ #].*\n|\n)*)/m.exec(text)?.[1] ?? '';
const limitOf = (text) => /^ {2}GIT_HTTP_LOW_SPEED_LIMIT: '(\d+)'$/m.exec(topEnv(text))?.[1];

test('every workflow that downloads the code gives up on a silent download', () => {
    assert.ok(workflows.length > 40, `only ${workflows.length} workflows were read`);
    const without = workflows.filter(
        ({ text }) =>
            limitOf(text) !== '1024' || !/^ {2}GIT_HTTP_LOW_SPEED_TIME: '120'$/m.test(topEnv(text))
    );
    assert.deepEqual(without.map((w) => w.name), [], 'copy the env block from no-conflict-markers.yml');
});

/** Fetch from a server that answers, then only says "still here". Seconds until git gives up. */
async function secondsUntilGitGivesUp(limit, capSeconds) {
    const pkt = (text) => (text.length + 4).toString(16).padStart(4, '0') + text;
    const sha = '1'.repeat(40);
    const server = createServer((request, response) => {
        if (request.url.includes('info/refs')) {
            response.setHeader('content-type', 'application/x-git-upload-pack-advertisement');
            response.end(
                `${pkt('# service=git-upload-pack\n')}0000` +
                    `${pkt(`${sha} HEAD\0side-band-64k ofs-delta\n`)}${pkt(`${sha} refs/heads/main\n`)}0000`
            );
            return;
        }
        request.resume();
        request.on('end', () => {
            response.setHeader('content-type', 'application/x-git-upload-pack-result');
            response.write(pkt('NAK\n'));
            const alive = setInterval(() => response.write('0005\x01'), 200);
            response.on('close', () => clearInterval(alive));
        });
    });
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    const folder = mkdtempSync(join(tmpdir(), 'silent-'));
    try {
        spawnSync('git', ['init', '-q', folder]);
        const started = Date.now();
        const git = spawn(
            'git',
            ['-C', folder, 'fetch', `http://127.0.0.1:${server.address().port}/x.git`, 'main'],
            {
                stdio: 'ignore',
                env: {
                    PATH: process.env.PATH,
                    HOME: folder,
                    NO_PROXY: '*',
                    GIT_CONFIG_NOSYSTEM: '1',
                    GIT_TERMINAL_PROMPT: '0',
                    GIT_HTTP_LOW_SPEED_LIMIT: limit,
                    GIT_HTTP_LOW_SPEED_TIME: '3',
                },
            }
        );
        const cap = setTimeout(() => git.kill('SIGKILL'), capSeconds * 1000);
        const signal = await new Promise((done) => git.on('close', (_code, how) => done(how)));
        clearTimeout(cap);
        return signal ? Infinity : (Date.now() - started) / 1000;
    } finally {
        server.closeAllConnections();
        server.close();
        rmSync(folder, { recursive: true, force: true });
    }
}

test('real git gives up on a server that only says "still here", and never did with a floor of 1', async () => {
    const [now, before] = await Promise.all([
        secondsUntilGitGivesUp(limitOf(workflows[0].text), 40),
        secondsUntilGitGivesUp('1', 12),
    ]);
    assert.ok(now < 40, `git still waited after ${now} seconds`);
    assert.equal(before, Infinity);
});

const DECIDES = [
    'audit-marker-guard.yml',
    'build-safety-gate.yml',
    'global-footer-e2e.yml',
    'no-conflict-markers.yml',
    'safe-area-top-guard.yml',
    'supabase-invariants.yml',
    'undefined-identifier-guard.yml',
];
const REQUIRED = ['No Conflict Markers', 'No New Undefined Identifiers', 'Audit-marker registry vs. tree', 'U4.2: No phantom tables', 'U4.3: Scheduled jobs actually succeed', 'U4.4: Policy functions are executable',
    'TypeScript Check', 'Pre-Deploy Safety Checks', 'Top bars own their safe-area inset', 'Required browser gates'];

test('every job behind a required check asks again for a download that did not finish', () => {
    const named = [];
    let checkouts = 0;
    for (const { name, text } of workflows) {
        const { jobs = {} } = load(text);
        if (Object.values(jobs).some((job) => REQUIRED.includes(job.name))) named.push(name);
        if (!DECIDES.includes(name)) continue;
        for (const [key, job] of Object.entries(jobs)) {
            const steps = job.steps ?? [];
            steps.forEach((step, i) => {
                if (!step.uses?.startsWith('actions/checkout@') || isSecondTryOf(steps[i - 1], step)) return;
                checkouts += 1;
                assert.ok(isSecondTryOf(step, steps[i + 1]), `${name} ${key}: no second try`);
                const [first, second] = [step['timeout-minutes'], steps[i + 1]['timeout-minutes']];
                assert.ok(first <= 3, `${name} ${key}: the first try has no limit of its own`);
                assert.ok(second <= 5, `${name} ${key}: the second try has no limit`);
                assert.ok(!job['timeout-minutes'] || job['timeout-minutes'] > first + second + 2, `${name} ${key}: no time left for a second try`);
            });
        }
    }
    assert.deepEqual(named.sort(), DECIDES, 'a workflow that decides a merge is missing from this list');
    assert.ok(checkouts > 20, `only ${checkouts} checkouts were read`);
});

test('git alone has no limit while it is still connecting, which is why the step has one', async () => {
    const open = new Set();
    const silent = createTcpServer((socket) => open.add(socket.on('error', () => {})));
    await new Promise((ready) => silent.listen(0, '127.0.0.1', ready));
    const folder = mkdtempSync(join(tmpdir(), 'silent-'));
    try {
        spawnSync('git', ['init', '-q', folder]);
        const git = spawn('git', ['-C', folder, 'fetch', `https://127.0.0.1:${silent.address().port}/x.git`, 'main'], {
            stdio: 'ignore',
            env: {
                PATH: process.env.PATH,
                HOME: folder,
                NO_PROXY: '*',
                GIT_CONFIG_NOSYSTEM: '1',
                GIT_TERMINAL_PROMPT: '0',
                GIT_HTTP_LOW_SPEED_LIMIT: '1024',
                GIT_HTTP_LOW_SPEED_TIME: '3',
            },
        });
        const cap = setTimeout(() => git.kill('SIGKILL'), 12_000);
        const signal = await new Promise((done) => git.on('close', (_code, how) => done(how)));
        clearTimeout(cap);
        assert.equal(signal, 'SIGKILL', 'git now ends this by itself; the second try may be simplified');
    } finally {
        // git's own helper outlives it until the connection ends.
        for (const socket of open) socket.destroy();
        silent.close();
        rmSync(folder, { recursive: true, force: true });
    }
});
