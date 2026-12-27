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

test('review covers changed terms, stale links, cached history and new offers', async () => {
  const { reviewedTask } = await import('../src/lib/offerwall/reviewedTasks.mjs');
  const { taskStanding } = await import('../src/lib/offerwall/taskStanding.mjs');
  const { buildOfferFeed, clearOfferFeedCache } = await import('../src/lib/offerwall/feed/aggregate.mjs');
  const survey = { id:'admantum:19670967', provider:'admantum', offer_id:'19670967',
    status:'live', title:'Ipsos iSay', category:'surveys', description:'Open the app, complete the registration process and complete 2 surveys successfully.',
    requirements:'Open the app, complete the registration process and complete 2 surveys successfully.', payout_diamonds:90, milestones:null, tracking_url:'https://www.admantum.com/example/[USER_ID]' };
  assert.ok(reviewedTask(survey));
  // A saved link must not reopen either failed iframe, even with unchanged terms.
  for (const withdrawn of [
    {...survey, id:'offerwallgg:1783', provider:'offerwallgg', offer_id:'1783', title:'Earn Haus',
      description:'Complete a survey.', requirements:'', payout_diamonds:172},
    {...survey, id:'admantum:19670839', offer_id:'19670839', title:'Fun Surveys',
      description:'Choose any survey and answer honestly!\r \r Set up a quick profile and complete 2 surveys.',
      requirements:'Set up a quick profile and complete 2 surveys.', payout_diamonds:17},
  ]) {
    const staleDb = {from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:withdrawn})})})})};
    for (const review of ['start', () => true]) {
      assert.equal(await taskStanding(staleDb, {provider:withdrawn.provider, offerId:withdrawn.offer_id, review}), 'ended');
    }
  }
  for (const change of [{title:'$500 Gift Card'}, {requirements:'Buy something'}, {payout_diamonds:50},
    {milestones:[{title:'Deal completion',payoutDiamonds:172}]}, {id:'offerwallgg:new'}, {status:'expired'}]) {
    assert.equal(reviewedTask({...survey,...change}),false);
  }
  const row = {...survey,provider:'offerwallgg',id:'offerwallgg:185385',offer_id:'185385',title:'eBay $500 Gift Card'};
  const db = {from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:row})})})})};
  for (const review of ['start', () => true]) {
    assert.equal(await taskStanding(db, {provider:row.provider,offerId:row.offer_id,review}), 'ended');
  }
  const reviewedDb = {from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:survey})})})})};
  const query = {provider:survey.provider,offerId:survey.offer_id};
  assert.equal(await taskStanding(reviewedDb, {...query,review:()=>false}, {env:{}}), 'ended');
  assert.equal(await taskStanding(reviewedDb, {...query,review:()=>true}, {env:{}}), 'open');
  const input = {userId:'11111111-1111-4111-8111-111111111111', env:{}, reviewedOnly:true,
    req:{headers:{'x-vercel-ip-country':'US'}},catalogRows:[row,survey],
    activityRows:[{...row,event:'start',created_at:'2026-12-24T00:00:00Z'}]};
  clearOfferFeedCache();
  const feed = await buildOfferFeed(input);
  assert.equal(feed.offers.some(o=>o.id===row.id),false);
  assert.equal(feed.inProgress[0].startUrl,undefined);
  assert.equal(feed.inProgress[0].canClaimMissing,true);
  assert.ok(feed.offers.some(o=>o.id===survey.id));
  const changed = await buildOfferFeed({...input,catalogRows:[row,{...survey,requirements:'Pay for a deal'}]});
  assert.equal(changed.offers.some(o=>o.id===survey.id),false);
});

test('the three steps retain the actual completion threshold', () => {
  const survey = whatToDo({category:'surveys', provider:'admantum',
    description:'Choose any survey and answer honestly! Set up a quick profile and complete 2 surveys.',
    requirements:'Set up a quick profile and complete 2 surveys.'});
  assert.ok(survey.includes('Complete 2 Surveys'));
  assert.ok(survey.includes('Set Up A Quick Profile'));
  assert.ok(survey.length <= 3);
  assert.deepEqual(whatToDo({category:'games', provider:'admantum',
    description:'New users only: install and complete 20 Journey levels to unlock this content.',
    requirements:'Install & follow instructions'}), ['Install The Game', 'Complete 20 Journey Levels']);
});
