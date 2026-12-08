import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTrainingFinderTab, TRAINING_FINDER_TABS } from '../src/lib/training/trainingFinderTabs.mjs';

test('the finder defaults to Home and each tab can be linked directly', () => {
  assert.equal(resolveTrainingFinderTab(), 'home');
  assert.equal(resolveTrainingFinderTab({ tab: 'missing' }), 'home');
  for (const tab of TRAINING_FINDER_TABS) assert.equal(resolveTrainingFinderTab({ tab }), tab);
});

test('catalog returns and historical recommendation links still reach their controls', () => {
  for (const query of [{ resumeCatalog: '1' }, { category: 'CASH' }, { focus: 'cash-001' },
    { game: 'mtt-003' }, { autoLaunch: 'cash-001' }]) {
    assert.equal(resolveTrainingFinderTab(query), 'games');
  }
  assert.equal(resolveTrainingFinderTab({ resumeCatalog: '1', tab: 'tools' }), 'tools');
  assert.equal(resolveTrainingFinderTab({}, '#training-results'), 'games');
  assert.equal(resolveTrainingFinderTab({}, '#autopilot-curriculum-h'), 'plan');
  assert.equal(resolveTrainingFinderTab({}, '#pro-labs-h'), 'tools');
  assert.equal(resolveTrainingFinderTab({}, '#stats-h'), 'progress');
});
