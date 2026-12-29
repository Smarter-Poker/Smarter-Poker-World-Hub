// Keep the hardened player tournament proxy (cookie-stripping & method-guarded) unshadowed ahead of Vercel's /api/commander/:path* rewrite.
import upstreamHandler from '../commander/tournaments/[[...path]]';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return upstreamHandler(req, res);
}
