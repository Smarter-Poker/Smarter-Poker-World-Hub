import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibleTournament, eligibleRoom, cashPicks, defaultLobbyChoices } from '../src/lib/poker-near-me/lobbyGames.mjs';
import { rankTopPicksTonight, matchesPokerVariant } from '../src/lib/poker-near-me/personalRanker.mjs';
import { getVenueOpenStatus, isVenueOpenAtMinutes } from '../src/lib/poker-near-me/openNow.mjs';
import { publicVenueShareUrl } from '../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import { getOpenStatus } from '../src/components/poker-near-me/pnm-utils.js';
import { buildPokerVenuePopupHtml, createPokerClusterIcon } from '../src/components/poker-near-me/mapPresentation.js';

const sat = new Date('2026-12-26T07:30:00Z');
const room = {id:12, name:'Room', timezone:'America/Chicago', hours_weekday:'6pm-2am', hours_weekend:'Closed'};
const saved = {'venue-12':true};
test('Friday hours carry into a closed Saturday only until the exact closing minute', () => {
  assert.equal(getVenueOpenStatus(room,sat).state,'closing_soon');
  assert.equal(getOpenStatus(room,sat).open,true);
  assert.equal(isVenueOpenAtMinutes(room,119,sat),true);
  assert.equal(isVenueOpenAtMinutes(room,120,sat),false);
  assert.equal(getOpenStatus(room,new Date('2026-12-26T08:00Z')).open,false);
  assert.equal(getOpenStatus({...room,hours_weekend:'24 hours'},sat).label,'Open 24 Hours');
});
test('missing hours and unknown local clocks never advertise an open room', () => {
  const choices = {...defaultLobbyChoices, saved:true, open:true};
  assert.equal(eligibleRoom(room, choices,saved,+sat),true);
  assert.equal(eligibleRoom(room, choices,{},+sat),false);
  for (const v of [{id:12},{...room,timezone:null},{...room,timezone:'Invalid'}]) {
    assert.equal(getOpenStatus(v,sat).open,null);
    assert.equal(eligibleRoom(v,choices,saved,+sat),false);
  }
});
test('saved, game, budget and arrival time apply together including exact limits', () => {
  const choices = {saved:true,game:'NLH',lead:30,cap:150};
  const row = {venue_id:12,buy_in:'$150',game_type:'NLHE'};
  const at = +sat + 1800000;
  assert.ok(eligibleTournament({row,at},choices,saved,+sat));
  assert.ok(!eligibleTournament({row,at:at-1},choices,saved,+sat));
  for (const patch of [{buy_in:151},{buy_in:null},{venue_id:13},{game_type:'PLO'},{game_type:''}]) {
    assert.ok(!eligibleTournament({row:{...row,...patch},at},choices,saved,+sat));
  }
  assert.equal(matchesPokerVariant('PLO / NLH Mixed','NLH'),false);
  const ranked = rankTopPicksTonight([row,{...row,distance_mi:10.1},{...row,buy_in:155},{...row,game_type:'Stud'}].map(t=>({distance_mi:10,...t})),{preferredGame:'NLH',maxBuyin:150,maxDistanceMi:10});
  assert.equal(ranked.length,1);
  assert.equal(ranked[0].distance_mi,10);
});
test('game filters also narrow listed stakes without promoting listings to live', () => {
  const results = cashPicks([{...room,stakes_cash:['$1/3 NLH','$2/5 PLO']}],'',+sat,'PLO');
  assert.deepEqual(results[0].labels,['$2/5 PLO']);
  assert.equal(results[0].status,'Listed');
});
test('share and directions exclude private rows and tracking parameters', () => {
  const v = {...room,latitude:41,longitude:-88,address:'Secret',phone:'3125551234',url:'?pnm_digest=abc'};
  assert.equal(publicVenueShareUrl(v),'https://smarter.poker/hub/venues/12');
  assert.equal(publicVenueShareUrl({...v,id:'12?tracking'}),null);
  assert.equal(publicVenueShareUrl({...v,source:'self_registration'}),null);
  assert.match(buildPokerVenuePopupHtml(v),/basemap=satellite/);
  for (const patch of [{is_private:true},{venue_type:'home_game'},{address_redacted:true}]) {
    assert.equal(publicVenueShareUrl({...v,...patch}),null);
    assert.doesNotMatch(buildPokerVenuePopupHtml({...v,...patch}),/Secret|tel:|basemap=satellite|maps\/dir/);
  }
});
test('small clusters show distinct trusted venue marks only', () => {
  const base='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/';
  const logos=['https://invalid.example/1.png',base+'1868.png',base+'1868.png',base+'12.png'];
  const cluster={getChildCount:()=>4,getAllChildMarkers:()=>logos.map(roomLogo=>({options:{roomLogo}}))};
  const {html}=createPokerClusterIcon({divIcon:x=>x},cluster);
  assert.equal(html.match(/<img /g)?.length,2);
  assert.doesNotMatch(html,/invalid.example/);
});

import { lobbyPreferences, lobbyProfileKey, prioritizeCash, pricedStarts } from '../src/lib/poker-near-me/lobbyGames.mjs';
import { hostPoint, lobbyRadius, localEvents } from '../src/lib/poker-near-me/localDiscovery.mjs';

test('profiles are isolated and only restore supported non-location preferences', () => {
  const chosen = {game:'PLO',lead:60,cap:100,saved:true,open:true,live:true};
  assert.deepEqual(lobbyPreferences({...chosen,lat:42, radius:150},'a'), chosen);
  assert.equal(lobbyPreferences(chosen,null).saved,false);
  assert.deepEqual(lobbyPreferences({game:'X',lead:-1,cap:99,saved:'yes',live:'false'},'a'), defaultLobbyChoices);
  assert.notEqual(lobbyProfileKey('a'), lobbyProfileKey('b'));
  assert.notEqual(lobbyProfileKey(), lobbyProfileKey('guest'));
});
test('confirmed cash tables surface first in distance order and live only excludes estimates', () => {
  const rows = ['Listed','2 Live','Approx. 5','1 Live','0 Live'].map(status=>({status}));
  assert.deepEqual(prioritizeCash(rows,true),[rows[1],rows[3]]);
  assert.deepEqual(prioritizeCash(rows,false),[rows[1],rows[3],rows[0],rows[2],rows[4]]);
});
test('tournament price filters require a matching upcoming start with a real price',()=>{
  const row = {venue_id:12,buy_in:100,event_date:'2027-01-15',start_time:'7:00 PM',timezone:'America/Chicago',game_type:'NLH'};
  const now = Date.parse('2027-01-15T20:00:00Z');
  const rows = [row,{...row,venue_id:13,buy_in:null},{...row,buy_in:101},{...row,start_time:'9:00 AM'},{...row,venue_id:14,game_type:'PLO'}];
  assert.deepEqual(pricedStarts(rows,'','100','nlh',now),[row]);
  assert.deepEqual(pricedStarts(rows,'110','100','all',now),[]);
});
test('actual stop outranks headquarters in both directions and at a radius boundary',()=>{
  const center={lat:41,lng:-87};
  const hq={id:1,latitude:41,longitude:-87,logo_url:'hq.png'};
  const away={venue_id:1,latitude:36,longitude:-115};
  assert.deepEqual(localEvents([away],center,10,[hq]),[]);
  assert.equal(hostPoint(away,[hq]).logo_url,undefined);
  assert.deepEqual(localEvents([away],{lat:36,lng:-115},10,[hq]),[away]);
  const edge={venue_id:1,latitude:41.145,longitude:-87};
  assert.deepEqual(localEvents([edge],center,10,[{...hq,latitude:41.144}]),[]);
  assert.equal(lobbyRadius({radius:10,svRadius:100,nmRadius:50}),10);
  assert.equal(lobbyRadius({nmRadius:'25'}),25);
  assert.equal(lobbyRadius({radius:200}),150);
  assert.equal(lobbyRadius({radius:'any'}),50);
});
