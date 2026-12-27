/**
 * LAW: EVERY SCRIPT IN A WORKFLOW PARSES (2026-12-26).
 *
 * The step that raises the Trivia PvP alert held an apostrophe inside a
 * single-quoted printf ("last night's"). Bash refuses such a script before its
 * first line, and an alert step runs only when its check has failed, so nobody
 * saw it: the check failed six nights in a row and no issue was ever opened.
 * `bash -n` reads a script without running it.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import yaml from 'js-yaml';

const DIR = new URL('../.github/workflows/', import.meta.url);
const parse = (script) => spawnSync('bash', ['-n'], { input: script.replace(/\$\{\{[\s\S]*?\}\}/g, 'X'), encoding: 'utf8' });

test('every bash step of every workflow is a script bash can read', () => {
  const broken = [];
  let read = 0;
  for (const file of readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name))) {
    const workflow = yaml.load(readFileSync(new URL(file, DIR), 'utf8'));
    for (const [id, job] of Object.entries(workflow.jobs || {})) {
      for (const step of job.steps || []) {
        const shell = step.shell || job.defaults?.run?.shell || workflow.defaults?.run?.shell || 'bash';
        if (!step.run || !/^(?:bash|sh)\b/.test(shell)) continue;
        read += 1;
        const { status, stderr } = parse(step.run);
        if (status !== 0) broken.push(`${file} > ${id} > ${step.name || step.run.slice(0, 40)}: ${stderr.trim().split('\n')[0]}`);
      }
    }
  }
  assert.deepEqual(broken, []);
  assert.ok(read > 300, `only ${read} scripts were read`);
});

test('the script that hid the Trivia alert is refused', () => {
  assert.notEqual(parse("printf 'last night's match (settled)\\n' > body.md").status, 0);
  assert.equal(parse("printf 'the match (settled) %s\\n' ${{ github.run_id }} > body.md").status, 0);
});
