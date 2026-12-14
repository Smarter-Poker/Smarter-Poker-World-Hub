/**
 * Vercel routes only the player's my-checkin URL here before its broad
 * /api/commander rewrite. Keep this entry point outside that prefix so the
 * existing proxy's bearer-only forwarding and rate limits actually run.
 * All staff and unrelated Commander routes retain their canonical owner.
 */
import playerTournamentProxy from '../commander/tournaments/[[...path]]';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: 'Player Check-In Supports GET And PUT Only' },
    });
  }

  // The dynamic route owns the tournament; query-string `path` cannot select
  // another endpoint. The shared proxy validates this ID before forwarding.
  req.query = { ...req.query, path: [req.query?.id, 'my-checkin'] };
  return playerTournamentProxy(req, res);
}
