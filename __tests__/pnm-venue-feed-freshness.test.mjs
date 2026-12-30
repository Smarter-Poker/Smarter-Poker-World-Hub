import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import renderer from 'react-test-renderer';

const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
const helper = page.slice(page.indexOf('function useVenueSnapshot('), page.indexOf('export default function VenueDetailPage'));
const hooks = new Function('React', 'fetch', 'document', `
  const { useState, useCallback, useRef, useEffect, useMemo } = React;
  ${helper}
  return { useVenueSnapshot, venuePromotions };
`);

test('Commander owns regular promotions even after a cached promotion is removed', () => {
  const { venuePromotions } = hooks(React);
  const cached = { id:'commander-promo-42', title:'Old Name', source:'club_commander' };
  const jackpot = { id:'commander-promo-jp-12', title:'Jackpot', source:'club_commander' };
  const high = { id:'commander-promo-hh-7', title:'High Hand', source:'club_commander' };
  const notices = [cached, jackpot, high, {id:'activity-2', content:'Local'}];
  const latest = [{id:42, name:'New Name', description:'Updated'}, {id:'cmd_promo_42', name:'Duplicate'}];
  const result = venuePromotions(notices, latest, true);
  assert.deepEqual(result.map(row => row.id), ['cmd_promo_42',jackpot.id,high.id,'activity-2']);
  assert.equal(result[0].content, 'Updated');
  assert.deepEqual(venuePromotions(notices, [], true), notices.slice(1));
  assert.deepEqual(venuePromotions(notices, undefined, false), notices);
  assert.equal(venuePromotions([], latest, true)[0].title, 'New Name');
});

test('venue reads reject late JSON, stale callbacks, wrong rooms and failures, and recover after reconnect', async () => {
  const previous = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const requests = [];
  const { useVenueSnapshot } = hooks(React, (url, options) => new Promise(resolve => {
    requests.push({url, signal:options.signal, resolve});
  }), { hidden:false });
  let result, tree;
  function Probe({id,source}) {
    result = useVenueSnapshot(id,source);
    return null;
  }
  const render = (id,source='floor') => renderer.act(async () => {
    const node = React.createElement(Probe,{id,source});
    if (tree) tree.update(node);
    else tree = renderer.create(node);
  });
  const reply = body => renderer.act(async () => {
    requests.at(-1).resolve({ok:true,json:async()=>body});
  });
  const floor = id => ({success:true,data:{venue:{id},live_games:[{venue_id:id}]}});
  try {
    await render('1');
    assert.equal(result.loading,true);
    await reply(floor(1));
    assert.equal(result.value.venue.id,1);
    const oldRefresh = result.refresh;
    let lateJson;
    await renderer.act(async () => {
      void oldRefresh();
      requests.at(-1).resolve({ok:true,json:()=>new Promise(resolve => { lateJson = resolve; })});
    });
    await render('2');
    assert.equal(requests[1].signal.aborted,true);
    assert.equal(result.value,undefined);
    await oldRefresh();
    assert.equal(requests.length,3);
    await reply(floor(2));
    await renderer.act(async () => lateJson(floor(1)));
    assert.equal(result.value.venue.id,2);
    const refresh = result.refresh;
    void refresh();
    void refresh();
    assert.equal(requests.at(-2).signal.aborted,true);
    await reply(floor(2));
    await renderer.act(async () => requests.at(-2).resolve({ok:false}));
    assert.equal(result.value.venue.id,2);
    void refresh();
    await reply(floor(1));
    assert.equal(result.failed,true);
    assert.equal(result.value,undefined);
    await render('2','waitlist');
    await reply({success:true,data:{venue_id:2,waitlists:[{players:[]}]}});
    assert.equal(result.value.length,1);
    void result.refresh();
    await renderer.act(async () => requests.at(-1).resolve({ok:false}));
    assert.equal(result.failed,true);
    assert.equal(result.value,undefined);
    void result.refresh();
    await reply({success:true,data:{venue_id:1,waitlists:[]}});
    assert.equal(result.failed,true);
    void result.refresh();
    await reply({success:true,data:{venue_id:2,waitlists:[{players:'broken'}]}});
    assert.equal(result.failed,true);
    await render(null,'waitlist');
    assert.equal(result.value,undefined);
    assert.equal(result.loading,false);
    await render('2','waitlist');
    await reply({success:true,data:{venue_id:2,waitlists:[]}});
    assert.deepEqual(result.value,[]);
    await render('2','promotions');
    await reply({success:true,promotions:[{page_id:'1'}]});
    assert.equal(result.failed,true);
    void result.refresh();
    await reply({success:true,promotions:[{page_id:'2'}],promotions_unavailable:true});
    assert.equal(result.partial,true);
    assert.equal(result.failed,false);
    assert.deepEqual(result.value,[{page_id:'2'}]);
    void result.refresh();
    await reply({success:true,promotions:[{page_id:'2'}]});
    assert.equal(result.partial,false);
    assert.deepEqual(result.value,[{page_id:'2'}]);
  } finally {
    await renderer.act(async () => tree?.unmount());
    globalThis.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});

test('venue detail binds snapshot errors to the board, metadata and promotion controls', () => {
  assert.match(page, /useVenueSnapshot\(commanderId, 'waitlist'\)/);
  assert.match(page, /useVenueSnapshot\(commanderId, 'floor'\)/);
  assert.match(page, /venuePromotions\(promoRead.value, commanderFloor\?\.promotions/);
  assert.match(page, /Waitlist Availability Unknown/);
  assert.match(page, /Retry Live Floor/);
  assert.match(page, /floorRead\.value\?\.promotions_unavailable === true/);
  assert.match(page, /if \(roomPromotionsUnavailable\) fetchCommanderFloor\(\)/);
  assert.match(page, /if \(publicPromotionsUnavailable\) promoRead\.refresh\(\)/);
  assert.doesNotMatch(page, /Join Live Waitlist \(No Wait\)|commanderFloor\?\.summary \|\| venue/);
});

import { detailSnapshot } from '../src/lib/poker-near-me/detailSnapshot.mjs';

test('a repeat visit hydrates the same public summary as a cold visit before exposing SWR', () => {
  const mutate = () => {};
  const warm = { data: { followerCount: 12 }, error: new Error('old'), isLoading: false, mutate };
  const cold = { isLoading: true, mutate };
  for (const seed of [undefined, { venue: { id: 1988 }, followerCount: 0 }]) {
    const initial = detailSnapshot(false, warm, seed);
    assert.deepEqual(initial, detailSnapshot(false, cold, seed));
    assert.equal(initial.data, seed);
    assert.equal(initial.error, undefined);
    assert.equal(initial.isLoading, true);
    assert.equal(detailSnapshot(true, warm, seed), warm);
    assert.equal(detailSnapshot(true, cold, seed), cold);
  }
  const read = path => readFileSync(new URL('../pages/hub/' + path, import.meta.url), 'utf8');
  const tour = read('tours/[code].js');
  for (const route of [page, read('series/[id].js'), tour]) {
    assert.match(route, /const hasMounted = useHasMounted\(\)/);
    assert.match(route, /data: swrData, isLoading: loading, error.* = detailSnapshot\(hasMounted, detailResponse/);
  }
  assert.match(tour, /data: scheduleData } = detailSnapshot\(hasMounted, scheduleResponse\)/);
  assert.match(page, /detailSnapshot\(hasMounted, detailResponse, swrFallback\)/);
});
