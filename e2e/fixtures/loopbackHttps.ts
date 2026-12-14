import { test as base } from '@playwright/test';
import { createLoopbackHttpsOrigin } from '../../scripts/ci/loopback-https.mjs';

const generatedOrigins = new Set<string>();

// Club Arena's external rewrite retains its origin's enforced CSP, including
// upgrade-insecure-requests. WebKit therefore needs an actual TLS listener even
// when the surrounding Next.js test application runs on loopback HTTP.
export const localHttpsTest = base.extend({
  baseURL: async ({ baseURL }, use) => {
    if (!baseURL) throw new Error('The footer test requires a baseURL.');
    if (new URL(baseURL).protocol === 'https:') {
      await use(baseURL);
      return;
    }
    const bridge = await createLoopbackHttpsOrigin(baseURL);
    generatedOrigins.add(bridge.origin);
    try {
      await use(bridge.origin);
    } finally {
      generatedOrigins.delete(bridge.origin);
      await bridge.close();
    }
  },
  // This exception belongs only to the short-lived certificate generated above.
  // Public HTTPS targets retain the caller's normal certificate verification.
  ignoreHTTPSErrors: async ({ baseURL, ignoreHTTPSErrors }, use) => {
    await use(generatedOrigins.has(baseURL ?? '') ? true : ignoreHTTPSErrors);
  },
});
