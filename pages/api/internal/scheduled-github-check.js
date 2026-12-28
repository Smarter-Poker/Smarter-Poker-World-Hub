/**
 * THE IMPORTANT GITHUB CHECKS START ON TIME (2026-12-28, owner-approved).
 *
 * GitHub drops most of the scheduled runs of the Club Arena repository: on December 27 its hourly
 * production audit ran 5 times and its hourly security audit 5 times. Open Claw keeps time, so it
 * calls this route, and this route sends the repository_dispatch each workflow already accepts.
 *
 * It only starts a check. It takes one name from the list below and nothing else, sends one request,
 * and never retries, repairs, merges, publishes or releases anything. A request GitHub refuses is a
 * 502 here, which the dispatcher pages on (CRITICAL_JOBS).
 *
 * The credential is the GH_PAT this deployment already holds (the provider account watch reads with
 * it). GitHub asks for write access to the repository to accept a repository_dispatch.
 */
import { validateCronAuth } from '../../../src/utils/cron-auth.js';

const CLUB_ARENA = 'Smarter-Software-PIQ/Smarter-Poker-Club-Arena';

export const CHECKS = Object.freeze({
  // production-integrity-audit.yml: what is live matches main, main is green, every installed
  // database change has a file, and every other audit that raises an issue.
  'production-integrity': { repo: CLUB_ARENA, event_type: 'audit-production-integrity' },
  // schema-manifest-refresh.yml: no money function answers a stranger, and the ledger still matches
  // its record. `hourly` leaves out the once-a-day comparison, as the workflow's own hourly run does.
  'schema-integrity': { repo: CLUB_ARENA, event_type: 'audit-schema-integrity', client_payload: { hourly: true } },
  // estate-integrity.yml: the rules that protect main are the same in every repository.
  'estate-integrity': { repo: CLUB_ARENA, event_type: 'run-estate-integrity' },
});

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let authorised = false;
  try {
    authorised = validateCronAuth(req);
  } catch {
    return res.status(503).json({ error: 'Cron authentication is not configured' });
  }
  if (!authorised) return res.status(401).json({ error: 'Unauthorized' });

  const name = req.query?.check;
  if (typeof name !== 'string' || !Object.hasOwn(CHECKS, name)) {
    return res.status(400).json({ error: 'Unknown check' });
  }
  const token = process.env.GH_PAT;
  if (!token) return res.status(503).json({ ok: false, check: name, error: 'GH_PAT is not configured' });

  const { repo, ...body } = CHECKS[name];
  let status;
  try {
    const answer = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    status = answer.status;
  } catch (err) {
    // Whether GitHub took it is unknown. The next scheduled call asks again; this one does not.
    return res.status(502).json({ ok: false, check: name, error: `GitHub did not answer: ${err?.name || 'error'}` });
  }
  if (status !== 204) {
    return res.status(502).json({ ok: false, check: name, error: `GitHub answered ${status}` });
  }
  return res.status(200).json({ ok: true, check: name });
}
