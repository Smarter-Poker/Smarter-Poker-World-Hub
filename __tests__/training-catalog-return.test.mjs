import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeTrainingCatalog, rememberTrainingCatalog } from '../src/lib/training/trainingCatalogReturn.mjs';

test('Training return restores the prior search, variant and layout once in the same tab and account', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const category = '/hub/training/category/cash';
  const snapshot = { query: 'pot odds', category: 'CASH', variant: 'PLO4', viewMode: 'list' };
  assert.equal(rememberTrainingCatalog(category, 'player-one', snapshot, storage), `${category}?resumeCatalog=1`);
  assert.equal(consumeTrainingCatalog(category, 'other-player', storage), null);
  assert.equal(consumeTrainingCatalog('/hub/training', 'player-one', storage), null);
  assert.deepEqual(consumeTrainingCatalog(category, 'player-one', storage), snapshot);
  assert.equal(consumeTrainingCatalog(category, 'player-one', storage), null);
  assert.equal(rememberTrainingCatalog('/hub/profile', 'player-one', snapshot, storage), null);
  assert.equal(rememberTrainingCatalog(category, 'player-one', snapshot, {}), null);
});
