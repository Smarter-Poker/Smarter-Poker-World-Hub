/**
 * Structured findings for live checks (2026-12-27).
 *
 * only-new-problems.mjs used to compare every stdout and stderr line. Node
 * prints MODULE_TYPELESS_PACKAGE_JSON on stderr with a process id and an
 * absolute path. The comparison copy of main lives in another directory, so
 * the same warning was never the same line, and an inherited catalog drift
 * was treated as a problem the pull request added.
 *
 * A wrapped check writes one stdout line:
 *   CHECK_FINDINGS_JSON:{"check":"...","findings":["..."]}
 * The wrapper compares those findings. stderr is never a finding.
 */
export const FINDINGS_PREFIX = 'CHECK_FINDINGS_JSON:';

export function emitCheckFindings(check, findings, { jsonMode = false } = {}) {
    // --json callers parse the whole of stdout. The wrapper never passes
    // --json, so the findings line is written only for the comparison path.
    if (jsonMode) return;
    const list = (findings ?? []).map((item) => String(item));
    process.stdout.write(`${FINDINGS_PREFIX}${JSON.stringify({ check, findings: list })}\n`);
}

export function readCheckFindings(stdout) {
    const lines = String(stdout ?? '').split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
        const line = lines[i].trim();
        if (!line.startsWith(FINDINGS_PREFIX)) continue;
        const parsed = JSON.parse(line.slice(FINDINGS_PREFIX.length));
        if (!parsed || !Array.isArray(parsed.findings)) {
            throw new Error('CHECK_FINDINGS_JSON findings must be an array');
        }
        return parsed.findings.map((item) => String(item));
    }
    return null;
}
