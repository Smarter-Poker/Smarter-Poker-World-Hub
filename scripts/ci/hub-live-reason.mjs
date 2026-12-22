// The failing checks from a Playwright JSON report, in plain words.
import { readFileSync } from 'node:fs';

export function reasons(report) {
  const failed = [];
  const visit = suite => {
    for (const spec of suite.specs || []) {
      for (const run of spec.tests || []) {
        const bad = (run.results || []).find(result => !['passed', 'skipped'].includes(result.status));
        if (!bad) continue;
        const message = String(bad.error?.message || 'No Error Recorded').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0].slice(0, 200);
        failed.push(`- ${spec.title} (${run.projectName}): ${message}`);
      }
    }
    (suite.suites || []).forEach(visit);
  };
  (report.suites || []).forEach(visit);
  return failed.length ? failed.join('\n') : 'The check stopped before it finished (sign-in or setup failed). This is not a pass.';
}

if (process.argv[1]?.endsWith('hub-live-reason.mjs')) {
  let report = {};
  try { report = JSON.parse(readFileSync(process.argv[2], 'utf8')); } catch { /* No report is a reason of its own. */ }
  console.log(reasons(report));
}
