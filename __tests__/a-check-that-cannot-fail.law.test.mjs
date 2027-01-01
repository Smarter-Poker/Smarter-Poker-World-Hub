/**
 * A CHECK THAT CANNOT FAIL IS NOT A CHECK.
 *
 * CHECK 21 ran `if node check-public-budget.mjs | tee log; then`. GitHub's
 * default shell is `bash -e` with no pipefail, so the `if` read the exit status
 * of tee. The script printed "public/ IS OVER BUDGET" on every pull request, the
 * step was green, and public/ reached 674 MB against a budget of 280 behind it.
 *
 * This reads every step of every workflow and refuses the shapes that hide an
 * exit status. A step that is advice on purpose is listed in ADVISORY with its
 * reason, and an entry that no longer matches anything must be deleted.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import yaml from 'js-yaml';
import { unusedHooks } from '../scripts/ci/check-unused-hooks.mjs';

const DIR = new URL('../.github/workflows/', import.meta.url);

/** `file > step` (or `file > job` for a whole job): why its failure may pass. */
const ADVISORY = new Map([
  ['build-safety-gate.yml > CHECK 8: Auth-critical files exist',
    'only the install of sharp may fail; the avatar guard in the same step then fails by name'],
  ['daily-scraper.yml > Sync Verified URLs to Database',
    'the scrape can use the URLs saved before; the failure is a warning on the run'],
  ['daily-scraper.yml > Run Bravo + CardPlayer Tournament Scrapers (Scheduled)',
    'one third-party source must not stop the others; the step still shows red'],
  ['publish-watchdog.yml > Weekly pipeline latency report', 'a report of durations, not a check'],
  ['vercel-uniqueness-check.yml > Branch protection watchdog',
    'its result must not hide the Vercel uniqueness result, and a later job needs this one'],
  ['weekly-schedule-scraper.yml > Cadence guard (72h minimum between scheduled scrapes)',
    'decides whether to scrape, not whether something is right; unread history means scrape'],
  ['indexnow-submit.yml > submit', 'tells search engines about changed pages; nothing depends on it'],
]);

/** Programs whose exit status is a verdict. grep, sed and gh reads are not. */
const VERDICT = new RegExp(
  String.raw`(?:^|[\s;&(!"'])(?:node|npm|npx|python3?|pytest|bash|sh|yt-dlp|playwright|tsc)\s`
  // A script counts where a command goes, not as the argument of cp or test.
  + String.raw`|(?:^|[;&(!]|\b(?:if|then|do|else|sudo)\b)\s*(?:\./|scripts/|\.github/)\S+\.(?:sh|mjs|py)\s`);
// Followed by a command, so not the text of --print "%(title)s | %(uploader)s".
const PIPE = /(?<!\|)\s\|\s+(?=[\w./$])/;

/** The script's commands: comments dropped, continued lines joined. */
export function commands(script) {
  return script.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')
    .replace(/\\\n/g, ' ').replace(/\|\s*\n/g, '| ').replace(/\n\s*(\|\|?\s)/g, ' $1')
    .split('\n').map((line) => line.trim()).filter(Boolean);
}

/** The ways this step hides an exit status. `shell` is the one in force. */
export function hidden(script, shell = '') {
  const found = [];
  const lines = commands(script);
  const pipefail = shell === 'bash' || /pipefail/.test(shell);
  let set = pipefail;
  lines.forEach((line, index) => {
    if (/\bset\s+-[a-z]*o\s+pipefail/.test(line)) set = true;
    const pipe = line.match(PIPE);
    if (pipe) {
      const before = line.slice(0, pipe.index);
      // In `ssh host "check | tail"` the pipe is on the other machine, where
      // this step's pipefail means nothing.
      const remote = /\bssh\s/.test(before) && (before.match(/(?<!\\)"/g) ?? []).length % 2 === 1
        && !/pipefail/.test(before);
      const read = lines.slice(index + 1, index + 3).some((next) => next.includes('PIPESTATUS'));
      if (VERDICT.test(before) && (remote || (!set && !read))) found.push(`piped away: ${line}`);
    }
    const [checked, ...rest] = line.split(/\s\|\|\s/);
    if (VERDICT.test(` ${checked} `) && rest.some((after) => /^(?:true|:|echo|printf|exit 0)\b|^:/.test(after.trim()))
      && !/=\s*"?\$\(/.test(checked)) found.push(`failure ignored: ${line}`);
    if (/;\s*(?:true|exit 0)$/.test(line) && VERDICT.test(line)) found.push(`failure ignored: ${line}`);
    // grep -c prints 0 and exits 1, so this is "0<newline>0", which no numeric
    // test accepts: `[ "$N" -eq 0 ]` is an error, and an error is not true.
    if (/grep\s+-[a-zA-Z]*c[a-zA-Z]*\s.*\|\|\s*echo/.test(line)) found.push(`count is two lines: ${line}`);
  });
  if (/^\s*set \+e/m.test(script) && !/\$\?|PIPESTATUS/.test(script)) found.push('set +e, and no status is read');
  return found;
}

const files = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name)).sort();

function audit() {
  const findings = [];
  for (const file of files) {
    const text = readFileSync(new URL(file, DIR), 'utf8');
    const flow = yaml.load(text);
    for (const [jobId, job] of Object.entries(flow.jobs ?? {})) {
      if (job['continue-on-error']) findings.push([`${file} > ${jobId}`, 'the whole job may fail']);
      for (const step of job.steps ?? []) {
        if (!step.run) continue;
        const at = `${file} > ${step.name ?? step.id ?? step.run.split('\n')[0]}`;
        const shell = step.shell ?? job.defaults?.run?.shell ?? flow.defaults?.run?.shell ?? '';
        for (const what of hidden(step.run, shell)) findings.push([at, what]);
        const read = step.id && new RegExp(`steps\\.${step.id}\\.(?:outcome|outputs)`).test(text);
        if (step['continue-on-error'] && !read) findings.push([at, 'continue-on-error, and nothing reads the outcome']);
      }
    }
  }
  return findings;
}

test('no workflow step hides the exit status of a check', () => {
  assert.ok(files.length > 50, 'the workflows were read');
  const findings = audit();
  assert.deepEqual(findings.filter(([at]) => !ADVISORY.has(at)).map((f) => f.join('\n    ')), [],
    'Add `shell: bash` to the step (it turns pipefail on), or let the command fail. '
    + 'Only a step that is advice on purpose goes in ADVISORY, with its reason.');
  const seen = new Set(findings.map(([at]) => at));
  assert.deepEqual([...ADVISORY.keys()].filter((at) => !seen.has(at)), [], 'delete ADVISORY entries that match nothing');
});

test('the shapes that hid a failure are refused, and the repaired ones are not', () => {
  const budget = 'if node scripts/ci/check-public-budget.mjs 2>&1 | tee /tmp/pubbudget.log; then\n  true\nelse\n  exit 1\nfi';
  assert.equal(hidden(budget).length, 1, 'CHECK 21 as it was');
  assert.equal(hidden(budget, 'bash').length, 0);
  assert.equal(hidden(`set -euo pipefail\n${budget}`).length, 0);
  assert.equal(hidden('node a.mjs \\\n  --all 2>&1 |\n  tee log').length, 1, 'a continued line');
  assert.equal(hidden('set +e\nnode a.mjs | tee log\ncode=${PIPESTATUS[0]}').length, 0);
  assert.equal(hidden('ssh "$H" "python3 check.py --test 2>&1 | tail -50"', 'bash').length, 1);
  assert.equal(hidden('ssh "$H" "python3 check.py --test 2>&1" | tail -50', 'bash').length, 0);
  assert.equal(hidden('node a.mjs || true').length, 1);
  assert.equal(hidden('node a.mjs || echo "non-fatal"').length, 1);
  assert.equal(hidden('N=$(grep -cE "x" f 2>/dev/null || echo 0)').length, 1, 'CHECK 2 as it was');
  assert.equal(hidden('N=$(grep -cE "x" f || true)').length, 0);
  assert.equal(hidden('set +e\nnode a.mjs').length, 1);
});

test('GitHub\'s two shells answer differently, which is the whole fault', () => {
  const script = 'if false | tee /dev/null; then echo passed; else exit 1; fi';
  assert.equal(spawnSync('bash', ['-e', '-c', script]).status, 0, 'no shell key: the failure is lost');
  assert.equal(spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script]).status, 1, 'shell: bash');
});

test('CHECK 2 sees a hook that is imported and never used', () => {
  assert.deepEqual(unusedHooks("import { useState, useMemo } from 'react';\nconst [a] = useState(0);"), ['useMemo']);
  assert.deepEqual(unusedHooks("import React, {\n  useRef,\n  useMemo as useM,\n} from 'react';\n// useRef(1)\nuseM(f);"), ['useRef']);
  assert.deepEqual(unusedHooks("import { useEffect, useLayoutEffect } from 'react';\nconst useIso = x ? useLayoutEffect : useEffect;"), []);
  assert.deepEqual(unusedHooks("import { useRef } from 'react';\nconst a = <input accept=\"image/*,video/*\" />;\nuseRef();\nconst b = 'x/*/y';"), []);
  assert.deepEqual(unusedHooks("// import { useMemo } from 'react';\nimport { MousePointer2 } from 'x';"), []);
});
