// Presses Launch Task on the published Micro Tasks page, once for each way our
// server tells a page to open a task, and checks that the player gets something
// to open it with.
//
// Why: from 2026-12-26 to 12-31 Club Arena refused the "own tab" answer, so no
// Offerwall.GG task opened there. Both repositories' tests passed, because Club
// Arena's had been rewritten with the code. This asks the published page, with
// World Hub's own list of answers (__tests__/fixtures/micro-task-launch-answers.json).
//
// No partner is called and nothing is recorded: the launch, the start and the
// consent read are answered inside the browser (launchVerdict), and every other
// host is refused. The links are read, never followed.
import fs from 'node:fs';
import path from 'node:path';
import { launchProblem, launchVerdict } from './promotionsLiveExpectations.mjs';
import { answerFirstVisit, guardRequests, phoneContext, tap } from './promotionsLive.mjs';

const CONTRACT = new URL('../../__tests__/fixtures/micro-task-launch-answers.json', import.meta.url);
const WIDTH = 393;

/** One answer for each way a task can open. */
export function launchAnswers(contract = JSON.parse(fs.readFileSync(CONTRACT, 'utf8'))) {
  return { contract, answers: [...new Map(contract.answers.map((a) => [a.way, a])).values()] };
}

export async function checkLaunch(context, { url, contract, answer, evidence }) {
  const result = { surface: `launch-${answer.way}` };
  const heard = [];
  let step = 'the Promotions page';
  let page;
  try {
    await guardRequests(context, [], launchVerdict({ contract, answer, heard }));
    page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await answerFirstVisit(page);
    step = 'the Micro Tasks pill';
    await tap(page, page.getByRole('group', { name: 'Offer View' }).getByRole('button', { name: 'Micro Tasks' }), step, 'could-not-tell');
    step = 'a partner task';
    const task = page.getByRole('region', { name: 'Micro Tasks', exact: true })
      .locator('.micro-task-card[role="button"]:not([data-featured="true"]), .micro-task-compact-row[role="button"]:not([data-featured="true"])')
      .filter({ visible: true }).first();
    await task.waitFor({ state: 'visible', timeout: 30_000 });
    await tap(page, task, step, 'could-not-tell');
    step = 'the Launch Task button';
    const sheet = page.locator('.micro-task-modal').filter({ visible: true }).first();
    await tap(page, sheet.getByRole('button', { name: 'Launch Task' }), step, 'could-not-tell');
    const act = sheet.locator('.micro-task-modal__act');
    await act.locator('a[href], iframe[src], [role="alert"]').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const seen = await act.evaluate((el) => {
      const link = el.querySelector('a[href]');
      return {
        link: link?.getAttribute('href') || '',
        ownTab: link?.target === '_blank',
        frame: el.querySelector('iframe[src]')?.getAttribute('src') || '',
        refusal: (el.querySelector('[role="alert"]')?.textContent || '').trim(),
      };
    });
    if (evidence) await page.screenshot({ path: path.join(evidence, `launch-${answer.way}.png`) }).catch(() => {});
    const problem = launchProblem({ answer, heard, seen });
    result.outcome = problem ? 'launch-broken' : 'pass';
    if (problem) result.error = `${result.surface}: [launch-broken] ${problem}`;
  } catch (error) {
    if (evidence) await page?.screenshot({ path: path.join(evidence, `launch-${answer.way}.png`) }).catch(() => {});
    result.outcome = 'could-not-tell';
    result.error = `${result.surface}: [could-not-tell] it stopped at ${step}: ${error.message.split('\n')[0]}`;
  }
  return result;
}

export async function checkLaunches(browser, { url, session, evidence }) {
  const { contract, answers } = launchAnswers();
  const results = [];
  for (const answer of answers) {
    const context = await phoneContext(browser, { width: WIDTH, session });
    results.push(await checkLaunch(context, { url, contract, answer, evidence }));
    await context.close();
    console.log(`${results.at(-1).outcome === 'pass' ? 'PASS' : 'FAIL'} ${results.at(-1).surface}`);
  }
  return results;
}
