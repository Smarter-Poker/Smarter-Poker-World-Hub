// A CHANGE MERGES THE MOMENT ITS REQUIRED CHECKS PASS (2026-12-26).
//
// Pull requests sat ready for 3 to 5 minutes. GitHub can merge one by itself
// when its required checks pass, and this repository allows it, but PUBLISHING.md
// told agents to read the checks and then merge by hand: 9 of the last 10 merges
// were. scripts/agent-push.sh looked for 90 seconds and then tried to merge a
// pull request whose checks take ten minutes, so it always failed.
//
// The agent that owns the pull request turns it on. No workflow may
// (tests/unfinished-work-is-never-auto-merged.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the procedure arms the merge as soon as the finished work is pushed', () => {
    const steps = read('PUBLISHING.md').split('## Push and protected merge')[1].split('\n## ')[0].split('\n').filter((line) => /^\d+\. /.test(line));
    const arm = steps.findIndex((line) => line.includes('gh pr merge <number> --squash --auto'));
    assert.ok(arm > 0, 'PUBLISHING.md no longer arms the merge');
    assert.match(steps[arm], /only when nothing more will be pushed/);
    assert.ok(steps.findIndex((line) => /required check fails/.test(line)) > arm, 'arm first, then deal with a failure');
    assert.ok(steps.some((line) => /An armed merge is not a merge/.test(line)), 'reading back the merge is part of the procedure');
});

test('no helper waits for the checks or merges around them', () => {
    for (const file of ['scripts/agent-push.sh', 'scripts/utils/git-helper.sh']) {
        const merges = read(file).split('\n').filter((line) => /gh pr merge/.test(line) && !/^\s*(#|echo)/.test(line));
        assert.ok(merges.length, `${file} no longer merges: remove it here`);
        for (const line of merges) {
            assert.match(line, /--squash --auto/, file);
            assert.doesNotMatch(line, /--admin/, file);
        }
        assert.doesNotMatch(read(file), /pulls\/[^\s"]+\/merge\b/, file);
    }
    assert.doesNotMatch(read('scripts/ci/pr-status.mjs'), /[Aa]utopilot/, 'nothing merges for an agent that did not ask');
});
