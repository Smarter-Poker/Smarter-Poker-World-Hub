import assert from 'node:assert/strict';
import { CURATED_HANDS } from '../src/components/training/academy/labs/feltLabHands.js';

const codes = cards => cards.map(({ rank, suit }) => rank + suit);

async function checkCards(table, selector, expected, expectedCount) {
  const cards = table.locator(selector + ' [data-arena-card]');
  if (expectedCount) await cards.nth(expectedCount - 1).waitFor();
  assert.equal(await cards.count(), expectedCount);
  const result = await cards.evaluateAll(nodes => nodes.map(node => {
    const frame = node.closest('[data-arena-table]').getBoundingClientRect();
    const card = node.getBoundingClientRect();
    const visible = card.width > 0 && card.height > 0 && card.left >= frame.left - 1 && card.right <= frame.right + 1;
    return { value: node.dataset.arenaCard, visible };
  }));
  assert.ok(result.every(card => card.visible), 'A dealt card falls outside the table');
  if (expected) assert.deepEqual(result.map(card => card.value), codes(expected));
  return result.map(card => card.value);
}

export async function verifyAcademyFeltMobile({ page, baseURL, report, auditUserId, saveEvidence }) {
  assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0), 'Touch context required');
  const results = report.felt = { sessions: [], hands: 0, streets: 0, scorecards: 0 };
  await page.goto(baseURL + '/hub/training/academy/felt-lab', { waitUntil: 'domcontentloaded' });
  const settings = page.locator('details').filter({ has: page.getByRole('tablist', { name: /training wheels phase tier/i, includeHidden: true }) });
  const table = page.locator('[data-arena-table="true"]');
  for (const [level, count] of [[1,5], [2,5], [3,5], [4,5], [5,10], [6,1], ['orbit',6]]) {
    if (!await settings.evaluate(node => node.open)) await settings.locator('summary').first().tap();
    const tab = page.getByRole('tab', { name: level === 'orbit' ? /Orbit Mode/i :
      level === 6 ? /Endless Arena/i : new RegExp('Phase '+level, 'i') });
    await tab.tap();
    await settings.locator('summary').first().tap();
    const session = { level, hands: [], scorecard: false };
    let expectedCorrect = 0;
    results.sessions.push(session);
    for (let i = 0; i < count; i++) {
      await table.waitFor();
      const hand = typeof level === 'number' && level <= 5 ? CURATED_HANDS[i] : null;
      const hero = await checkCards(table, '[data-arena-hero-cards]', hand?.hero, 2);
      assert.equal(await table.locator('[data-arena-seat]').count(), 6);
      assert.equal(await table.locator('[data-arena-dealer-button]').count(), 1);
      const seen = [];
      for (const [street, boardSize] of [['preflop', 0], ['flop', 3], ['turn', 4], ['river', 5]]) {
        const board = await checkCards(table, '[data-arena-board]', hand?.board.slice(0, boardSize), boardSize);
        assert.equal(new Set([...hero,...board]).size, 2 + boardSize);
        const passive = page.locator('.sp-fl-actions-row').getByRole('button', { name: /^(Call|Check)\b/i });
        const box = await passive.boundingBox();
        assert.ok(box?.height >= 44 && box?.width >= 44, 'Practice action needs a 44px touch target');
        if (hand) {
          const expectedAction = hand.streets[street].facingBet > 0 ? 'call' : 'check';
          assert.match(await passive.innerText(), new RegExp('^' + expectedAction, 'i'));
          if (hand.streets[street].goodActions.includes(expectedAction)) expectedCorrect++;
        }
        await passive.tap();
        seen.push(boardSize);
        results.streets++;
      }
      await page.getByRole('heading', { name: 'Hand Result' }).waitFor();
      const opponent = await checkCards(table, '[data-arena-villain-cards]', hand?.villain, 2);
      const community = await checkCards(table, '[data-arena-board]', hand?.board, 5);
      assert.equal(new Set([...hero,...opponent,...community]).size, 9);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (i === 0) {
        await page.getByRole('button', { name: /Street-By-Street Hand Replay/i }).tap();
        await page.getByRole('button', { name: 'Prev Street' }).tap();
        await page.getByRole('button', { name: 'Next Street' }).tap();
        await page.getByRole('button', { name: /Street-By-Street Hand Replay/i }).tap();
      }
      session.hands.push({ id: hand?.id || i + 1, hero, streets: seen });
      results.hands++;
      if (i + 1 < count) {
        await page.getByRole('button', { name: /^Deal (Orbit )?Hand /i }).tap();
      }
    }
    // The open-ended session is exercised for one complete hand. Its optional
    // save and the five-hand automatic checkpoint belong to a separate run.
    if (level !== 6) {
      const [response] = await Promise.all([
        page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/lab-run' && res.request().method() === 'POST'),
        page.getByRole('button', { name: /^View .*Scorecard/i }).tap(),
      ]);
      assert.equal(response.status(), 200);
      const payload = response.request().postDataJSON();
      assert.equal(payload.totalCount, count * 4);
      assert.equal(payload.mode, level === 'orbit' ? 'full_orbit' : 'tier_' + level);
      const receipt = await response.json();
      assert.equal(receipt.success, true);
      assert.equal(payload.metadata.handsPlayed, count);
      assert.equal(payload.metadata.completed, true);
      if (typeof level === 'number') assert.equal(payload.correctCount, expectedCorrect);
      if (auditUserId) {
        assert.equal(receipt.progress.userId, auditUserId);
        assert.ok(receipt.run?.id, 'Missing persisted practice run');
        assert.equal(receipt.run.accuracy_pct, payload.accuracyPct);
        session.runId = receipt.run.id;
      }
      session.scorecard = true;
      results.scorecards++;
    }
    await saveEvidence?.();
  }
  assert.equal(results.hands, 37);
  assert.equal(results.streets, 148);
  assert.equal(results.scorecards, 6);
  await verifyFoundationHands({ page, baseURL, report });
  await saveEvidence?.();
}

export async function verifyFoundationHands({ page, baseURL, report }) {
  const link = (name) => page.getByRole('link', { name });
  const table = page.locator('[data-arena-table]');
  const pot = async amount => assert.match(await table.locator('[data-arena-pot]').innerText(), new RegExp('\\b' + amount + ' chips?\\b', 'i'));
  async function chooseHand(id, title) {
    await page.goto(baseURL + '/hub/training/academy/felt-lab?drill=' + id, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', {name: title, exact: true}).waitFor();
    await table.locator('[data-arena-hero-cards] img').first().waitFor();
    assert.equal(await table.locator('[data-arena-seat]').count(), 2);
    assert.equal(await table.locator('[data-arena-villain-cards]').count(), 0);
  }
  async function fiveCards() {
    const marked = table.locator('[data-winning-card=true]');
    await marked.nth(4).waitFor();
    assert.equal(await marked.count(), 5);
    return marked.evaluateAll(nodes => nodes.map(node => node.dataset.arenaCard));
  }

  await chooseHand('showdown', /Your First Showdown/i);
  assert.equal(await table.locator('[data-arena-card-backs] img').count(), 2);
  await link(/^Turn Over the Hands$/i).tap();
  await table.locator('[data-arena-villain-cards] [data-arena-card]').nth(1).waitFor();
  await link(/^You Win$/i).tap();
  const showdown = await fiveCards();
  assert.deepEqual(new Set(showdown), new Set(['As', 'Kd', 'Ac', 'Qd', '8h']));
  await link(/^Replay This Decision$/i).tap();
  await link(/^Turn Over the Hands$/i).waitFor();
  assert.equal(await table.locator('[data-arena-villain-cards]').count(), 0);

  await chooseHand('check', /Check Your Big Blind/i);
  await link(/^Check · Add 0$/i).tap();
  await table.locator('[data-arena-board] [data-arena-card]').nth(2).waitFor();
  await pot(4);
  await link(/^Replay This Decision$/i).tap();
  await link(/^Raise To 4 · Add 2$/i).tap();
  await page.getByRole('heading', {name: /Review Your Choice/i}).waitFor();
  await pot(8);

  await chooseHand('fold', /Make a Good Fold/i);
  await pot(80);
  await link(/^Fold · Add 0$/i).tap();
  await page.getByRole('heading', {name: /Good Fold/i}).waitFor();
  await pot(20);
  assert.equal(await table.locator('[data-arena-villain-cards]').count(), 0);
  await link(/^Explore a Possible River$/i).tap();
  const foldRiver = await fiveCards();
  assert.deepEqual(new Set(foldRiver), new Set(['Qh','Jh','7h','2h','9h']));
  await table.locator('[data-arena-villain-cards] [data-arena-card]').nth(1).waitFor();

  await chooseHand('split', /Share a Split Pot/i);
  await link(/^Turn Over the Hands$/i).tap();
  await link(/^Split the Pot$/i).tap();
  const split = await fiveCards();
  assert.deepEqual(new Set(split), new Set(['As','Ks','Qs','Js','Ts']));
  await pot(24);

  await chooseHand('uncalled', /Return an Uncalled Bet/i);
  await link(/^20 Chips$/i).tap();
  await page.getByRole('heading', {name: /That’s Right/i}).waitFor();
  await pot(12);
  assert.equal(await table.locator('[data-arena-villain-cards]').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  report.foundationPractice = { showdown, split, goodFold: true, possibleRiver: foldRiver, bigBlindPot: 4, raisedPot: 8, uncalledReturned: 20, uncalledPot: 12 };
}
