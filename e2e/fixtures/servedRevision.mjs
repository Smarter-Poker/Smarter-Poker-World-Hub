// Does production serve the change a live check was asked to prove?
//
// The live suites pinned one commit and required /api/health to report exactly
// it, before and after the run. Several agents merge an hour, so a newer
// deployment often went live while the browser was still installing, and a
// healthy release failed its check twice in a row (2026-12-22). What has to be
// true is that the served commit CONTAINS the pinned one.
//
// GitHub answers that. "Could not tell" is never a yes.
const REPO = 'Smarter-Poker/Smarter-Poker-World-Hub';
const SHA = /^[0-9a-f]{40}$/;

/** @returns {Promise<{ ok: boolean, exact: boolean, detail: string }>} */
export async function servesRevision(expected, observed, {
  fetchImpl = fetch, token = process.env.SERVED_REVISION_TOKEN || '',
} = {}) {
  const no = (detail) => ({ ok: false, exact: false, detail });
  if (!SHA.test(String(expected || ''))) return no('the pinned revision is not a full commit SHA');
  if (!SHA.test(String(observed || ''))) return no('production did not name the revision it serves');
  if (expected === observed) return { ok: true, exact: true, detail: 'production serves the pinned revision' };
  try {
    const response = await fetchImpl(`https://api.github.com/repos/${REPO}/compare/${expected}...${observed}?per_page=1`, {
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return no(`could not tell whether ${observed} contains ${expected} (GitHub answered ${response.status})`);
    const { status } = await response.json();
    // "ahead": every commit of the pinned revision is in the served one.
    if (status === 'ahead') return { ok: true, exact: false, detail: `production serves ${observed}, which contains ${expected}` };
    return no(`production serves ${observed}, which does not contain ${expected} (${status || 'no answer'})`);
  } catch (error) {
    return no(`could not tell whether ${observed} contains ${expected} (${error?.name || 'error'})`);
  }
}
