# 2026-11-28 .vercelignore Re-Includes Marketplace Build-Gate Dependencies

Fixes the Vercel production build failure introduced when `#3360` and `#3374` added new runtime dependencies to `npm run test:marketplace` (executed during `npm run build:vercel`):

- Re-included `!/__tests__/helpers/postgres-scratch.mjs` under `/__tests__/*` so `marketplace-launch-migrations-postgres.test.mjs` and `vip-complimentary-term-does-not-block-card.test.mjs` resolve their shared scratch helper on Vercel.
- Re-included `!/.agent/art/store-headers/*.jpg` under `/.agent/*` so `store-header-art-manifest.test.mjs` can verify the 16 store-header masters on Vercel.
- Added `__tests__/vercel-build-test-deps-survive-vercelignore.law.test.mjs` (registered in `__tests__/_test-guards-exist.test.mjs`) to enforce that every `test:marketplace` helper and `store-header-art-manifest` input survives `.vercelignore`.
