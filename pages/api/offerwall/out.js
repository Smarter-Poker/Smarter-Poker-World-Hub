/**
 * GET /api/offerwall/out?u=
 *
 * The only same-origin exit an offerwall navigation may use. A URL on the
 * app-store allowlist is redirected. Every other URL gets a blocked page
 * that sends the player back to the wall.
 *
 * A cross-origin provider iframe cannot be rewritten by this page. The parent
 * cannot read that iframe's clicks or window.open targets, so the web iframe
 * does not grant allow-popups or allow-top-navigation. This handler is the
 * exit for navigations our own origin starts, and the native webview reuses
 * the same allowlist before it lets a URL leave.
 */
import { allowedOfferwallExternalUrl } from '../../../lib/offerwall/allowedExternal';

function blockedPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Offer Wall</title>
</head>
<body>
  <p>This offer stays inside Smarter.Poker. Only an app store install can leave the wall.</p>
  <p><a href="/hub/smarter-rewards">Back To The Offer Wall</a></p>
</body>
</html>`;
}

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).send('Method not allowed');
  }

  const raw = Array.isArray(req.query.u) ? req.query.u[0] : req.query.u;
  const allowed = allowedOfferwallExternalUrl(raw);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (!allowed) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(403).send(blockedPage());
  }

  res.writeHead(302, { Location: allowed });
  return res.end();
}
