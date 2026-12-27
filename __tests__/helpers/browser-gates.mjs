// "Required browser gates" adds up the parts named in its `needs` (2026-12-24).
// A test that asks what the required browser check runs reads every part here.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('js-yaml');

export const browserGates = () => {
    const workflow = load(readFileSync(new URL('../../.github/workflows/global-footer-e2e.yml', import.meta.url), 'utf8'));
    const required = workflow.jobs['required-browser-gates'];
    const parts = Object.fromEntries((required?.needs ?? []).map((key) => [key, workflow.jobs[key]]));
    const steps = Object.entries(parts).flatMap(([part, job]) => (job?.steps ?? []).map((step) => ({ ...step, part })));
    return { workflow, required, parts, steps };
};
