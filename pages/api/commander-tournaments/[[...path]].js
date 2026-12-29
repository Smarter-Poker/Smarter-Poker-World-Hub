// Keep the hardened player tournament proxy (cookie-stripping & method-guarded) unshadowed ahead of Vercel's /api/commander/:path* rewrite.
export { default } from '../commander/tournaments/[[...path]]';
