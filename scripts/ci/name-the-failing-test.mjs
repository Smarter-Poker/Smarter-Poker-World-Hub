/**
 * A node test reporter that writes each failed test on the pull request itself.
 *
 * CHECK 8 and "Every Test No Workflow Lists" run thousands of tests and failed 83
 * jobs on December 26 and 27. All a pull request showed was "Process completed
 * with exit code 1", under a step named after sign-in files, so every author read
 * a 16,000 line log, and two branches met one shared cause (the route budget)
 * without anybody seeing that it was shared.
 *
 * Used beside the ordinary reporter:
 *   --test-reporter=spec --test-reporter-destination=stdout
 *   --test-reporter=./scripts/ci/name-the-failing-test.mjs --test-reporter-destination=stdout
 */
import { relative } from 'node:path';

/** GitHub shows ten annotations of one step; the last says how many there were. */
const SHOWN = 9;
// GitHub reads one line per command, so its own characters are written as codes.
const text = (value) => String(value).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const property = (value) => text(value).replace(/:/g, '%3A').replace(/,/g, '%2C');

export default async function* nameTheFailingTest(source) {
    let failed = 0;
    const seen = new Set();
    for await (const { type, data } of source) {
        if (type !== 'test:fail' || data.todo !== undefined || data.skip !== undefined) continue;
        const error = data.details?.error;
        // A suite or a file that failed only because a test inside it did.
        if (error?.failureType === 'subtestsFailed') continue;
        const file = data.file ? relative(process.cwd(), data.file) : '';
        const key = `${file} ${data.name}`;
        // The shared run imports files, so one test can be reported by two of its parts.
        if (seen.has(key)) continue;
        seen.add(key);
        failed += 1;
        if (failed > SHOWN) continue;
        const reason = String(error?.cause?.message ?? error?.message ?? 'failed').slice(0, 600);
        const where = file ? `file=${property(file)},line=${data.line ?? 1},` : '';
        yield `\n::error ${where}title=${property(String(data.name).slice(0, 200))}::${text(reason)}\n`;
    }
    if (failed > SHOWN) yield `\n::error title=${failed - SHOWN} more tests failed::The log of this step names every one.\n`;
}
