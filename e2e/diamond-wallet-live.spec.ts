import { expect, test, type Page } from '@playwright/test';
import { pastTheTerms, readsTheTerms } from '../scripts/qualification/promotionsLiveExpectations.mjs';

/**
 * Both Send Diamonds forms on the published site, signed in as the isolated player.
 *
 * Nothing can be sent: every transfer request is stopped in the browser and counted, and
 * the friend chosen here does not exist. The friend list is read for real first, so a
 * missing function or a refused read fails the check; the invented friend is then put in
 * the answer, because the test player has no friends of its own.
 */
const NOBODY = '00000000-0000-4000-8000-0000000000aa';
const SENDS = /\/api\/store\/diamond-transfer|\/rpc\/[a-z_]*(?:send|gift|transfer)[a-z_]*diamond|\/rpc\/[a-z_]*diamond[a-z_]*(?:send|gift|transfer)/;

async function stopEverySend(page: Page) {
  const sends: string[] = [];
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.method() === 'GET' || !SENDS.test(request.url())) return route.fallback();
    sends.push(request.url());
    return route.abort();
  });
  return sends;
}

test('the wallet popup reads friends only when typed and refuses a part Diamond', async ({ page }, info) => {
  const sends = await stopEverySend(page);
  let reads = 0;
  let real = 0;
  await page.route('**/api/friends?action=list**', async (route) => {
    reads += 1;
    const answer = await route.fetch();
    real = answer.status();
    expect(Array.isArray((await answer.json()).data?.friends), 'the real friend list is a list').toBe(true);
    return route.fulfill({ json: { success: true, data: { friends: [{ id: NOBODY, username: 'livecheckfriend', display_name: 'Live Check Friend', player_number: 999999 }] } } });
  });
  await page.goto('/hub');
  await page.getByRole('button', { name: 'Diamond Wallet' }).first().click();
  const wallet = page.getByRole('dialog').filter({ hasText: 'Diamond' }).first();
  await wallet.getByRole('button', { name: /^Send/ }).first().click();
  const search = page.getByRole('textbox', { name: 'Search Your Friends' });
  await expect(search).toBeVisible();
  expect(reads, 'opening the form reads no friends').toBe(0);
  await search.fill('live');
  await page.getByText('Live Check Friend').click();
  expect(real, 'production answered the friend read').toBe(200);
  expect(reads).toBe(1);
  const amount = page.getByRole('spinbutton', { name: 'Diamonds To Send' });
  for (const typed of ['1.5', '1e3', '-2']) {
    await amount.fill(typed);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Enter A Whole Number Of Diamonds').first()).toBeVisible();
    await expect(page.getByRole('group', { name: 'Confirm Transfer' })).toHaveCount(0);
  }
  await page.screenshot({ path: info.outputPath('popup.png') });
  expect(sends, 'nothing was sent').toEqual([]);
});

test('the Poker Arena wallet reads friends in one request, only when typed, and refuses a part Diamond', async ({ page }, info) => {
  const sends = await stopEverySend(page);
  const reads: unknown[] = [];
  let real = 0;
  await page.route('**/rest/v1/rpc/fn_my_gift_friends', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const asked = route.request().postDataJSON();
    if (asked.p_only !== null) return route.fallback();
    reads.push(asked);
    const answer = await route.fetch();
    real = answer.status();
    expect(Array.isArray(await answer.json()), 'the real friend list is a list').toBe(true);
    return route.fulfill({ json: [{ id: NOBODY, alias: 'Live Check Friend', username: 'livecheckfriend', display_name: null, player_number: 999999 }] });
  });
  await page.route((url) => readsTheTerms(url.href), async (route) => {
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: pastTheTerms(await answer.json()) });
  });
  await page.addLocatorHandler(page.getByRole('button', { name: 'Enter Poker Arena' }), async (enter) => {
    await page.getByRole('checkbox', { name: 'I Understand And Agree To These Terms' }).click();
    await enter.click();
  });
  await page.goto('/hub/club-arena/wallet');
  await page.getByRole('tab', { name: 'Send', exact: true }).click({ timeout: 45_000 });
  const recipient = page.getByRole('combobox', { name: 'Recipient' });
  await expect(recipient).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(reads, 'opening the page reads no friends').toEqual([]);
  await recipient.fill('live');
  await page.getByRole('option', { name: /Live Check Friend/ }).click();
  expect(real, 'production answered the friend read').toBe(200);
  expect(reads, 'the whole list is one request').toHaveLength(1);
  const amount = page.getByRole('spinbutton', { name: 'Amount (Diamonds)' });
  for (const typed of ['1.5', '1e3']) {
    await amount.fill(typed);
    await page.getByRole('button', { name: 'Send Diamonds', exact: true }).click();
    await expect(page.getByText('Enter A Whole Number Of Diamonds').first()).toBeVisible();
  }
  await page.screenshot({ path: info.outputPath('arena-wallet.png') });
  expect(sends, 'nothing was sent').toEqual([]);
});
