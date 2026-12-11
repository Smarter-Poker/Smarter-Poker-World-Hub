// Used by pages/api/video-rights/portal.js (2026-12-10, W3-C).
/** What a caller is told when the rights RPC refuses: a fixed sentence per
 * class of refusal, never the database's text. */
export function rpcRefusalMessage(error) {
  if (error?.code === '23505') return 'That request was already submitted';
  if (error?.code === '42501') return 'You are not allowed to do that';
  return 'The request could not be completed';
}
