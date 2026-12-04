import assert from 'node:assert/strict';

const button = (page, name) => page.getByRole('button', { name });
const options = (page, name) => page.getByRole('group', { name }).getByRole('button');
const tab = (page, name, index) => page.getByRole('tablist', { name }).getByRole('tab').nth(index).tap();

async function choose(controls, index) {
  await controls.first().waitFor();
  const count = await controls.count();
  assert.ok(count > 0);
  await controls.nth(index % count).tap();
}

async function rounds(page, count, select, next) {
  for (let i = 0; i < count; i++) {
    await select(i);
    await button(page, next).tap();
  }
  return count;
}

async function chipStack(page, course) {
  // The BB converter and pot math are also individually assigned courses.
  if (course.number === '1.1') await button(page, /All Drills \(18\)/i).tap();
  const choices = page.getByRole('region', { name: /Chip-Stack And Pot Counting/i }).getByRole('button', { name: /^[1-4]\./ });
  const count = await rounds(page, course.number === '1.1' ? 18 : 6, i => choose(choices, i), /Next Drill/i);
  if (course.number !== '1.1') return count;
  await button(page, /Endless Casino Chip Rush/i).tap();
  return count + await rounds(page, 1, i => choose(choices, i), /Next Drill/i);
}

async function showdown(page) {
  const choices = options(page, /Choose showdown winner/i);
  const count = await rounds(page, 25, async i => {
    await choose(choices, i);
    const odd = page.locator('.sj-oddchip-btns button');
    if (await odd.count()) await choose(odd, i);
  }, /Next Showdown/i);
  await button(page, /Endless Live Deck/i).tap();
  return count + await rounds(page, 1, i => choose(choices, i), /Deal Next Live Hand/i);
}

async function tableFlow(page) {
  for (const action of [/^Deal Hole Cards$/i, /^Check \(Facing 6 Chips\)$/i, /^Call 6 Chips$/i, /^Check \(Free!\)$/i, /^Call 20 Chips$/i, /^Check Behind$/i]) {
    await button(page, action).tap();
  }
  await page.getByRole('group', { name: /Walkthrough section/i }).getByRole('button').nth(1).tap();
  for (let i = 0; i < 3; i++) {
    await options(page, /Side pot scenario/i).nth(i).tap();
    for (const step of [1, 2, 3]) await page.locator('.tf-act-btn').filter({ hasText: new RegExp('^' + step + '\\.') }).tap();
  }
  await tab(page, /Lab modes/i, 1);
  await rounds(page, 8, i => choose(options(page, /Chip count answers/i), i), /Next Chip Drill/i);
  await tab(page, /Lab modes/i, 2);
  await rounds(page, 1, i => choose(options(page, /Action order blitz choices/i), i), /Next Blitz Spot/i);
  return 13;
}

async function positionRadar(page) {
  for (const size of [6, 9]) {
    await button(page, new RegExp('^' + size + '-Max', 'i')).tap();
    await rounds(page, 10, i => choose(page.locator('.pr-seat-btn'), i), /Rotate Button & Next/i);
  }
  await tab(page, /Position radar modes/i, 1);
  await rounds(page, 1, i => choose(options(page, /Endless seat blitz choices/i), i), /Next Blitz Hand/i);
  return 21;
}

async function lingo(page) {
  await rounds(page, 8, i => choose(options(page, /Meaning options/i), i), /Next Term/i);
  await tab(page, /Lingo lab modes/i, 1);
  await rounds(page, 12, async () => {
    const cards = await page.locator('.ld-lab img[alt]').evaluateAll(images => images.map(img => img.alt.toUpperCase().split(' OF ')));
    assert.equal(cards.length, 2);
    const rankOrder = 'AKQJT98765432';
    cards.sort((a, b) => rankOrder.indexOf(a[0]) - rankOrder.indexOf(b[0]));
    const ranks = page.locator('.ld-rank-grid');
    for (const [rank] of cards) await ranks.getByRole('button', { name: rank, exact: true }).tap();
    const suffix = cards[0][0] === cards[1][0] ? /None/i : cards[0][1] === cards[1][1] ? /^s \(Suited\)/i : /^o \(Offsuit\)/i;
    await button(page, suffix).tap();
    await button(page, /Check Notation/i).tap();
  }, /^Next Hand$/i);
  await tab(page, /Lingo lab modes/i, 2);
  await rounds(page, 1, i => choose(options(page, /120-term blitz definitions/i), i), /Next .*Term|Next Blitz/i);
  return 21;
}

async function floor(page, course) {
  const etiquette = course.labMode === 'etiquette';
  const count = await rounds(page, etiquette ? 6 : 12, i => choose(options(page, /Floor ruling options/i), i), /Next (Etiquette Case|Floor Call)/i);
  if (etiquette) return count;
  await options(page, /Floor ruling lab mode/i).nth(2).tap();
  return count + await rounds(page, 8, i => choose(options(page, /Verbal phrase options/i), i), /Next Verbal Spot/i);
}

async function matrix(page, course) {
  if (course.labMode === 'facing') {
    return rounds(page, 10, i => choose(options(page, /Facing raise actions/i), i), /Next Facing-Raise Spot|View Final Score/i);
  }
  const grid = page.getByRole('grid', { name: /13 by 13 starting hand matrix/i });
  await grid.getByRole('button').first().tap();
  await tab(page, /Matrix lab modes/i, 1);
  const count = await rounds(page, 10, i => choose(page.locator('.sp-hm-quiz-options button'), i), /^Next Hand$|View Final Score/i);
  await tab(page, /Matrix lab modes/i, 3);
  return count + await rounds(page, 1, i => choose(options(page, /169-hand snap drill decisions/i), i), /Deal Next Random Hand/i);
}

async function potOdds(page, course) {
  const choices = page.locator('.sp-po-choice-btn:visible');
  if (course.labMode === 'icm') {
    return rounds(page, 8, i => choose(choices, i), /Next ICM Spot|View ICM Summary/i);
  }
  await rounds(page, 10, async i => {
    await choose(choices, i);
    await button(page, /Compare Rule-Of-4-And-2/i).tap();
    await button(page, /Step 3: Face Villain/i).tap();
    await choose(choices, i);
  }, /Next Scenario|View Session Summary/i);
  await tab(page, /Pot odds lab views/i, 1);
  await choose(choices, 0);
  await page.locator('button.sp-po-primary-btn').tap();
  await tab(page, /Pot odds lab views/i, 2);
  for (const slider of await page.getByRole('slider').all()) await slider.tap();
  return 12;
}

async function board(page, course) {
  const mode = course.labMode || 'texture';
  if (mode === 'texture') {
    return rounds(page, 8, async i => {
      await choose(page.locator('.sp-bt-grid-4 button'), i);
      await choose(page.locator('.sp-bt-grid-2 button'), i);
      await button(page, /Lock In Texture/i).tap();
    }, /Next Flop/i);
  }
  const count = await rounds(page, 8, i => choose(page.locator('.sp-bt-btn'), i), /Next (Profile|Postflop Spot)/i);
  if (course.number !== '4.4') return count;
  await tab(page, /Postflop lab tabs/i, 3);
  return count + await rounds(page, 8, i => choose(page.locator('.sp-bt-btn'), i), /Next Multi-Way Spot/i);
}

async function extraLab(page, id) {
  if (id === 'villain-story') {
    return rounds(page, 8, async i => {
      await button(page, /^Previous Street$/i).tap();
      await button(page, /^Next Street$/i).tap();
      await choose(options(page, /Villain Story Verdict Choices/i), i);
    }, /Next 3-Street Spot|Finish Hand-Reading Lab/i);
  }
  await rounds(page, 8, i => choose(options(page, /PLO hand choices/i), i), /Next PLO Hand|View PLO Summary/i);
  await tab(page, /Graduate variant lab modes/i, 1);
  await rounds(page, 6, i => choose(options(page, /Variant strategy options/i), i), /Next Variant Scenario|View Variant Summary/i);
  return 14;
}

const labs = {
  'chip-stack-speed': chipStack, 'showdown-judge': showdown, 'table-flow': tableFlow,
  'position-radar': positionRadar, 'lingo-decoder': lingo, 'floor-ruling': floor,
  'hand-matrix': matrix, 'pot-odds-outs': potOdds, 'board-texture': board,
};

async function labReceipt(request, course, id, auditUserId) {
  const body = request.postDataJSON();
  const response = await request.response();
  assert.equal(response?.status(), 200, id + ' save');
  const payload = await response.json();
  assert.ok(payload.success && payload.run?.id);
  assert.equal(payload.progress.userId, auditUserId);
  assert.equal(payload.run.lab_id, body.labId);
  assert.equal(payload.run.accuracy_pct, Math.round(100 * body.correctCount / body.totalCount));
  assert.equal(body.metadata.courseId, course.id);
  assert.equal(body.metadata.courseLabId, id);
  if (id === 'table-flow' && body.mode === 'walkthrough') {
    assert.deepEqual([body.correctCount, body.totalCount], [4, 5]);
  }
  return { id: payload.run.id, mode: body.mode, correct: body.correctCount, total: body.totalCount };
}

export async function auditAcademyCourseLabs({ page, baseURL, phase, report, saveEvidence, auditUserId }) {
  for (const course of phase.courses) {
    const address = baseURL + '/hub/training/academy/' + phase.id + '/' + course.id + '?tab=lab';
    for (const id of [course.labId, ...({'4.3': ['villain-story'], '5.4': ['plo-variant-trap']}[course.number] || [])]) {
      const pending = [];
      const observe = request => {
        if (new URL(request.url()).pathname !== '/api/training/academy/lab-run' || request.method() !== 'POST') return;
        pending.push(labReceipt(request, course, id, auditUserId).catch(error => ({ error: error.message })));
      };
      if (auditUserId) page.on('request', observe);
      try {
        await page.goto(address + (id === course.labId ? '' : '&lab=' + id), { waitUntil: 'domcontentloaded' });
        let spots;
        if (id === 'felt-lab') {
          await page.getByRole('heading', { name: /^Your Turn$/i }).waitFor();
          await button(page, /^Fold\b/i).tap();
          await page.getByRole('heading', { name: /^Hand Result$/i }).waitFor();
          spots = 1;
        } else {
          spots = labs[id] ? await labs[id](page, course) : await extraLab(page, id);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), id + ' mobile width');
        const receipts = await Promise.all(pending);
        for (const receipt of receipts) assert.ok(!receipt.error, receipt.error);
        if (auditUserId && id !== 'felt-lab') assert.ok(receipts.length, id + ' expected a saved score');
        const checkpoints = new Set(receipts.map(r => r.mode + '/' + r.total));
        assert.equal(checkpoints.size, receipts.length, id + ' duplicate score');
        report.courseLabs.push({ course: course.id, id, mode: course.labMode, spots, receipts, status: 'passed' });
      } catch (error) {
        const reason = error.message.split('\n').slice(0, 4).join(' ').slice(0, 420);
        report.courseLabs.push({ course: course.id, id, status: 'failed', reason });
      } finally {
        page.off('request', observe);
      }
      await saveEvidence();
    }
  }
}
