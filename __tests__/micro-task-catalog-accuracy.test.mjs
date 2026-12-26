import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOffer } from '../src/lib/offerwall/adapters/contract.mjs';
import { warningsOf, firstPayoutOf } from '../src/lib/offerwall/guidance.mjs';
import { whatToDo } from '../src/lib/offerwall/whatToDo.mjs';

test('a deal level is not a game and the low registration reward is distinct', () => {
  const task = normalizeOffer({id:'185385',provider:'offerwallgg',clickUrl:'https://offerwall.gg/example',
    category:'games',title:'eBay $500 Gift Card',payoutDiamonds:1126,
    milestones:['Landing on Level 1.', 'Level 1 deal completion.', 'Level 2 deal completion.', 'Register.']
      .map((title,i)=>({id:String(i),title,payoutDiamonds:[111,446,558,11][i]}))});
  assert.equal(task.category,'signups');
  assert.doesNotMatch(whatToDo(task).join(' '),/install|game/i);
  assert.equal(firstPayoutOf(task).diamonds,11);
  assert.ok(warningsOf(task).includes('Deals May Require A Purchase'));
});
test('spending is disclosed without inventing a card or an install',()=>{
  assert.ok(warningsOf({milestones:[{title:'Make a purchase',payoutDiamonds:5}]}).includes('Purchase Needed'));
  assert.deepEqual(warningsOf({description:'No purchases required'}),[]);
  assert.doesNotMatch(whatToDo({category:'games',title:'Browser Game',description:'No download. Play online.'}).join(' '), /install/i);
});

test('a timed in-app purchase and a direct deposit are specific costs',()=>{
  assert.deepEqual(warningsOf({milestones:[{title:'First time in app purchase (within 15 days)',payoutDiamonds:11}]}),['Purchase Needed']);
  assert.deepEqual(warningsOf({milestones:[{title:'Set up a direct deposit (Min. $500.00).',payoutDiamonds:5}]}),['Deposit Needed']);
});

test('a previous game label cannot override the corrected deal in progress', async () => {
  const { buildOfferFeed } = await import('../src/lib/offerwall/feed/aggregate.mjs');
  const offer = { provider: 'offery', offer_id: 'ip-1', title: 'Gift Card', category: 'games' };
  const feed = await buildOfferFeed({
    userId: '11111111-1111-4111-8111-111111111111',
    env: {},
    req: { headers: { 'x-vercel-ip-country': 'US' } },
    activityRows: [{ ...offer, event: 'start', diamonds: 600, created_at: '2026-12-24T00:00:00Z' }],
    catalogRows: [{
      ...offer, id: 'offery:ip-1', payout_diamonds: 600, status: 'live',
      tracking_url: 'https://offery.io/click/k/ip-1/[USER_ID]',
      milestones: [
        { id: 'm1', title: 'Register.', payoutDiamonds: 100 },
        { id: 'm2', title: 'Level 1 deal completion.', payoutDiamonds: 500 },
      ],
    }],
  });
  assert.equal(feed.inProgress[0].category, 'signups');
  assert.equal(feed.inProgress[0].paidMilestones, 0);
});
