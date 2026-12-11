import { setTimeout as wait } from 'node:timers/promises';
import { expect, test, type Locator, type Request } from '@playwright/test';

// Local browser workers share an IP and the real guest write quota. Retry only a
// rejected checkpoint through the same reader control so the server still signs every receipt.
export async function advanceGuestCheckpoint(control: Locator, gesture: 'click' | 'tap' = 'click') {
  const page = control.page();
  const start = new URL(page.url());
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(start.hostname)) {
    await control[gesture]();
    return;
  }

  for (let attempt = 0; ; attempt++) {
    const sent: Request[] = [];
    const watch = (request: Request) => {
      const url = new URL(request.url());
      if (url.origin !== start.origin || url.pathname !== '/api/training/academy/lesson-complete' || request.method() !== 'POST') return;
      if (['guest-advance', 'guest-complete'].includes(request.postDataJSON()?.action)) sent.push(request);
    };
    page.on('request', watch);
    try {
      await control[gesture]();
      // Revisiting an earned topic updates the URL without sending a checkpoint.
      await expect.poll(() => sent.length > 0 || page.url() !== start.href).toBe(true);
    } finally {
      page.off('request', watch);
    }

    const response = await sent[0]?.response();
    if (response?.status() !== 429) return;
    const retryAfter = await response.headerValue('retry-after');
    const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : NaN;
    if (attempt >= 2 || !Number.isFinite(seconds) || seconds > 60) {
      throw new Error('Guest checkpoint rate limit persisted or supplied an unexpected Retry-After: ' + retryAfter);
    }
    const delay = seconds * 1000;
    const info = test.info();
    info.setTimeout(info.timeout + delay);
    await wait(delay);
  }
}
