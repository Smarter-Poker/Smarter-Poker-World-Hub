// Keep the existing moderation URL local without intercepting canonical Commander APIs.
import upstreamHandler from '../../../commander/home-games/groups/[id]/posts';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return upstreamHandler(req, res);
}
