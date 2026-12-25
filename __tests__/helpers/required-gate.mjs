// The required check "Pre-Deploy Safety Checks" is one small job that adds up
// the parts named in its `needs` (2026-12-24). A test that asks "does the
// required gate run X" reads the steps of every part through this file, so it
// stays true whichever part a step lives in.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { load } = createRequire(import.meta.url)('js-yaml');
export const GATE_PATH = fileURLToPath(new URL('../../.github/workflows/build-safety-gate.yml', import.meta.url));

export const requiredGate = (text = readFileSync(GATE_PATH, 'utf8')) => {
    const workflow = load(text);
    const required = workflow.jobs['safety-checks'];
    const parts = Object.fromEntries((required?.needs ?? []).map((key) => [key, workflow.jobs[key]]));
    const steps = Object.entries(parts).flatMap(([part, job]) => (job?.steps ?? []).map((step) => ({ ...step, part })));
    return { workflow, required, parts, steps };
};
