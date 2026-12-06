// The Trivia live player proof plays Nightly and 1v1 on production as the
// existing CI test identity, at phone width, by tapping the real buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const workflow = read('.github/workflows/global-footer-e2e.yml');
const proof = read('scripts/qualification/triviaLive.mjs');

test('the proof is manual-only and never also runs the footer contract', () => {
    assert.match(workflow, /trivia_live:\n\s+description:[^\n]+\n\s+type: choice\n\s+default: none\n\s+options: \[none, pvp, nightly\]/);
    assert.match(workflow, /if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.trivia_live == 'pvp' \|\| inputs\.trivia_live == 'nightly'\) \}\}/);
    assert.equal((workflow.match(/\(inputs\.trivia_live == '' \|\| inputs\.trivia_live == 'none'\)/g) || []).length, 2);
});

test('the proof uses only the dedicated CI identity and the publishable key', () => {
    const job = workflow.slice(workflow.indexOf('  trivia-live:'));
    assert.match(job, /TEST_USER_EMAIL: \$\{\{ vars\.TEST_USER_EMAIL \|\| secrets\.TEST_USER_EMAIL \}\}/);
    assert.doesNotMatch(job, /SUPABASE_SERVICE_ROLE_KEY/);
    assert(proof.indexOf('isDedicatedProbeAccount(email)') < proof.indexOf('signInWithPassword'));
});

test('the proof plays through real controls at phone width', () => {
    assert.match(proof, /viewport: \{ width: 390, height: 844 \}/);
    assert.match(proof, /getByRole\('button', \{ name: \/\^Enter \(For\|Free\)\/ \}\)/);
    assert.match(proof, /\.tt-options button:not\(\[disabled\]\)/);
    assert.match(proof, /getByRole\('button', \{ name: \/\^Join For \/ \}\)/);
    assert.match(proof, /button\.trivia-pvp-answer:not\(\[disabled\]\)/);
    assert.match(proof, /assert\(answered >= 10/);
    assert.match(proof, /assert\.equal\(state, 'result'/);
});
