import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetEntries, festivalAmount } from '../src/lib/poker-near-me/festivalCosts.mjs';
test('A shared flight guarantee cannot inflate a trip estimate', () => {
  const entries = [{buy_in:'$100.10',guarantee:'$1.5M'},{buy_in:'100.20',guarantee:'$1.5M'},
    {buy_in:1,status:'Cancelled'}, {buy_in:1,is_active:false}, {buy_in:'$20+$5'}];
  assert.deepEqual(budgetEntries(entries,200.30),{totalPriced:2,playableCount:2,totalBuyins:200.30,highestGtd:1500000});
  assert.equal(budgetEntries(entries,200.29).playableCount,1);
  assert.equal(budgetEntries(entries,0).totalBuyins,0);
  assert.equal(festivalAmount('$5,000'),5000);
  for (const x of ['-100','100-250','1,1','TBD','2e3']) assert.equal(festivalAmount(x),0);
});
test('Exclude entries priced in a different currency', () => assert.equal(budgetEntries([{buy_in:20,currency:'EUR'},{buy_in:10,currency:'CAD'}],100,'CAD').totalBuyins,10));
