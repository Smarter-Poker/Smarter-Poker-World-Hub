// Next starts its file trace (which files each server function needs) in the main
// `next build` process before it generates static pages, and keeps the static
// workers alive until after. So the trace's memory and the workers' memory are
// held at the same moment, and that moment was the whole build's peak.
// This moves the start of the trace to just after those workers have exited. The
// trace itself, its inputs and the files it writes are Next's own.
// Measurements: docs/changelog/2027-01-01-the-file-trace-waits-for-the-static-workers.md
const REPLACEMENTS = [
  ['let buildTracesPromise = undefined;', 'let buildTracesPromise = undefined; let startBuildTraces;'],
  [
    '!buildTracesPromise) {\n                buildTracesPromise = nextBuildSpan',
    '!buildTracesPromise) {\n                startBuildTraces = ()=>nextBuildSpan',
  ],
  [
    '            const analysisEnd = process.hrtime(analysisBegin);',
    `            if (startBuildTraces) {
                buildTracesStart = process.hrtime();
                buildTracesSpinner = (0, _spinner.default)('Collecting build traces');
                buildTracesPromise = startBuildTraces();
            }
            const analysisEnd = process.hrtime(analysisBegin);`,
  ],
];

function patchNextBuildTracesOrderSource(source) {
  if (source.includes('buildTracesPromise = startBuildTraces();')) {
    return { source, changed: false, status: 'already-patched' };
  }
  let patched = source;
  for (const [from, to] of REPLACEMENTS) {
    const found = patched.split(from).length - 1;
    if (found !== 1) {
      throw new Error(`Expected one "${from.trim().slice(0, 60)}" in next/dist/build/index.js, found ${found}; re-derive patch 10.`);
    }
    patched = patched.replace(from, () => to);
  }
  return { source: patched, changed: true, status: 'patched' };
}

module.exports = { patchNextBuildTracesOrderSource };
