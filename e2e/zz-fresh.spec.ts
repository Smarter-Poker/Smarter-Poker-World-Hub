import { test, expect, type Locator } from '@playwright/test';
import { installPersonalAssistantFixtures } from './fixtures/personalAssistantBrowser';
async function activate(c: Locator) { await c.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'auto' })); await c.click(); }
test('fresh', async ({ page, context, baseURL }) => {
  await installPersonalAssistantFixtures(page, context, baseURL);
  const css: Record<string, string> = {
    blur: '*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}',
    hints: '*,*::before,*::after{will-change:auto!important}',
    css: '*,*::before,*::after{animation:none!important;transition:none!important}',
    motion: '*,*::before,*::after{animation:none!important;transition:none!important}',
  };
  await page.addInitScript(({ v, text }) => {
    if (v === 'motion' || v === 'waapi') delete (Element.prototype as { animate?: unknown }).animate;
    if (!text) return;
    const add = () => { const s = document.createElement('style'); s.textContent = text; document.head.append(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  }, { v: process.env.VARIANT || '', text: css[process.env.VARIANT || ''] || '' });
  await page.goto('/hub/personal-assistant/sandbox', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'VIP Membership Active', exact: true })).toBeVisible({ timeout: 45000 });
  const load = async (name: string) => {
    await activate(page.getByRole('button', { name: 'Templates', exact: true }));
    const sheet = page.getByRole('dialog', { name: 'Scenario Templates', exact: true });
    await activate(sheet.getByText(name, { exact: true }).locator('..').locator('..').getByRole('button', { name: 'Load', exact: true }));
    await expect(sheet).toHaveCount(0);
  };
  const hero = page.getByRole('region', { name: 'Live Scenario Telemetry' }).locator('.metric-tile').filter({ hasText: 'Hero Hand' });
  const open = () => activate(page.getByRole('button', { name: /^Hand Replay \(/ }));
  const r = page.getByRole('dialog', { name: 'Hand Replay', exact: true });
  await load('Replay River'); await expect(hero).toContainText('As Ad'); await open(); await expect(r).toBeVisible();
  await activate(r.getByRole('button', { name: 'Close', exact: true }));
  await load('Different Spot'); await expect(hero).toContainText('Js Ts'); await open();
  await activate(r.getByRole('button', { name: 'Hand 1, Not Coached', exact: true }));
  await activate(r.getByRole('button', { name: 'Load This Hand Into The Sandbox', exact: true }));
  await expect(hero).toContainText('As Ad');
});
