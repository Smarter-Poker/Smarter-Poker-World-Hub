// A CHECK NEVER WAITS ON A SILENT DOWNLOAD (2026-12-26).
//
// "Policy functions are executable" waited 62 minutes for its code at 2:28 AM
// Chicago, and "Vercel Build Parity" 20 minutes the evening before. A normal
// checkout takes 14 seconds. git waits for ever on a connection that is open and
// silent, and actions/checkout retries only a fetch that ends.
//
// The floor is 1,024 bytes a second, not 1: a git server preparing its answer
// sends a 5-byte "still here" packet every five seconds, exactly 1 byte a second.
// Club Arena shipped the floor of 1 and four checks hung for ten minutes behind
// it. So real git is run here, not only the setting read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
