// THE CHECKS MAIN REQUIRES ARE LISTED ONCE (2026-12-27).
//
// Six files each kept their own list. scripts/check-branch-protection.mjs named
// three of the ten, and its --fix writes that list to GitHub; it had also exited
// "could not tell" every day since main moved to a ruleset, in a step whose
// failure is ignored. scripts/ci/required-checks.json is the list now, and the
// daily run compares it with the live ruleset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NAMES = JSON.parse(readFileSync(new URL('../scripts/ci/required-checks.json', import.meta.url), 'utf8'));

test('it is the only list', () => {
    assert.ok(NAMES.length >= 10 && new Set(NAMES).size === NAMES.length);
    const copies = ['__tests__', 'tests', 'scripts', 'scripts/ci'].flatMap((dir) => readdirSync(ROOT + dir).filter((name) => /\.m?js$/.test(name)).map((name) => `${dir}/${name}`))
        .filter((path) => NAMES.filter((name) => readFileSync(ROOT + path, 'utf8').includes(`'${name}'`)).length >= 4);
    assert.deepEqual(copies, [], 'read scripts/ci/required-checks.json instead');
});

/** The real script against a GitHub that answers with this ruleset and no classic protection. */
function compare(live) {
    const stub = `globalThis.fetch = async (url, init = {}) => {
        if (init.method && init.method !== 'GET') { console.log('WROTE'); }
        if (url.endsWith('/protection')) return { ok: false, status: 404, text: async () => 'Branch not protected' };
        return ${live ? `{ ok: true, json: async () => ${JSON.stringify([{ type: 'deletion' }, { type: 'required_status_checks', parameters: { required_status_checks: live.map((context) => ({ context })) } }])} }` : '{ ok: false, status: 500 }'};
    };`;
    const run = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, 'scripts/check-branch-protection.mjs', '--fix'], { cwd: ROOT, encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_TOKEN: 'none' } });
    return { status: run.status, said: run.stdout + run.stderr };
}

test('a check on one side alone is said by name, and nothing is written', () => {
    assert.equal(compare(NAMES).status, 0, compare(NAMES).said);
    const dropped = compare(NAMES.slice(1));
    assert.equal(dropped.status, 1);
    assert.ok(dropped.said.includes(`no longer requires "${NAMES[0]}"`));
    const added = compare([...NAMES, 'A new one']);
    assert.equal(added.status, 1);
    assert.match(added.said, /requires "A new one", which scripts\/ci\/required-checks\.json does not name/);
    assert.equal(compare(null).status, 2, 'a ruleset nobody could read is could not tell');
    for (const { said } of [dropped, added]) assert.doesNotMatch(said, /WROTE/);
});

// Issue 1603: six workflows carried `paths-ignore:` with nothing under it, one careless
// line away from a required check that never reports.
test('every required check reports on every pull request', () => {
    const reports = new Map(NAMES.map((name) => [name, 0]));
    for (const file of readdirSync(`${ROOT}.github/workflows`).filter((name) => /\.ya?ml$/.test(name))) {
        const { on, jobs } = yaml.load(readFileSync(`${ROOT}.github/workflows/${file}`, 'utf8'));
        for (const [event, options] of Object.entries(typeof on === 'object' && !Array.isArray(on) ? on ?? {} : {})) {
            for (const [option, value] of Object.entries(options ?? {})) {
                if (/^(?:paths|branches|tags)/.test(option)) assert.ok(value?.length, `${file}: ${event}.${option} is empty`);
            }
        }
        const required = Object.values(jobs).filter(({ name }) => reports.has(name));
        if (!required.length || !Object.hasOwn(on, 'pull_request')) continue;
        assert.equal(on.pull_request?.paths ?? on.pull_request?.['paths-ignore'], undefined, `${file} skips some pull requests`);
        for (const { name } of required) reports.set(name, reports.get(name) + 1);
    }
    assert.deepEqual([...reports].filter(([, times]) => times !== 1), [], 'each is reported by exactly one workflow');
});
