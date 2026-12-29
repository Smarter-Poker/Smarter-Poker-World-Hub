import test from 'node:test';
import { tourCalendarToday } from '../src/lib/poker-near-me/tourStopCalendar.mjs';
import assert from 'node:assert/strict';
import { bindMapViewport, scopedMapRows } from '../src/lib/poker-near-me/mapViewport.mjs';
import { buildPokerVenuePopupHtml, buildPokerTourPopupHtml, createPokerVenueGeographySignature } from '../src/components/poker-near-me/mapPresentation.js';

const area = {lat:41.71,lng:-87.75};
const near = {lat:41.74,lng:-87.71};
const far = {lat:44,lng:-87.71};

test('manual camera movement survives remount only within the same center and radius', t => {
  const prior = globalThis.window;
  t.after(() => { globalThis.window = prior; });
  let stored;
  globalThis.window = {sessionStorage:{getItem:()=>stored, setItem:(_,value)=>{stored=value;}}};
  const handlers = new Map();
  let center = near;
  const restored = [];
  const moved = [];
  const map = {
    on(names, fn) { names.split(' ').forEach(n => handlers.set(n,fn)); },
    off(names) { names.split(' ').forEach(n => handlers.delete(n)); },
    getCenter:()=>center, getZoom:()=>12, getMinZoom:()=>1, getMaxZoom:()=>18,
    setView:(pos,zoom)=>restored.push([pos,zoom]),
  };
  const mount = (point=area, radius=25) => bindMapViewport(map,point,radius,v=>moved.push(v));
  const cleanup = mount();
  handlers.get('moveend')();
  assert.equal(stored,undefined);
  handlers.get('dragstart')();
  handlers.get('moveend')();
  cleanup();
  assert.equal(handlers.size,0);
  mount(area,50)();
  mount(far)();
  assert.deepEqual(restored,[]);
  const stop = mount();
  assert.deepEqual(restored,[[[near.lat,near.lng],12]]);
  handlers.get('pnm:reset-view')();
  assert.equal(moved.at(-1),false);
  center = far;
  handlers.get('zoomstart')();
  handlers.get('moveend')();
  stop();
  mount()();
  stored = 'invalid';
  mount()();
  globalThis.window = {};
  mount()();
  assert.equal(restored.length,1);
});

test('map counts, markers and directions share coordinates and exclude hidden or distant rooms', () => {
  const venue = {id:1,name:'Room',...near};
  assert.deepEqual(scopedMapRows([venue,far,{...venue,hideOnMap:true},{}],area,25),[venue]);
  assert.notEqual(createPokerVenueGeographySignature([venue]),createPokerVenueGeographySignature([{...venue,lng:-87}]));
  const tour = {...venue,tour_code:'TOUR',host_venue_logo_url:'/host.png',logo_url:'/badge.png'};
  const popup = buildPokerTourPopupHtml(tour);
  assert.match(popup,/host\.png/);
  assert.doesNotMatch(popup,/badge\.png/);
  for (const html of [popup,buildPokerVenuePopupHtml(venue)]) {
    assert.match(html,/data-lat="41.74" data-lng="-87.71"/);
  }
  assert.doesNotMatch(buildPokerVenuePopupHtml({...venue,venue_type:'home_game'}),/directions-trigger/);
});

test('rank stops after radius, hide only a visible exact host and keep same-brand neighbors', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default:useTourMapStops } = await import('../src/hooks/useTourMapStops.js');
  const start_date = tourCalendarToday();
  const host = {id:1,name:'Room West',venue_type:'casino',latitude:near.lat,longitude:near.lng,logo_url:'/host.png'};
  const rooms = [host,{...host,id:2,name:'Room West Annex'}];
  const tours = [{tour_code:'T',logo_url:'/badge.png',stops:[
    {start_date,venue_id:1},{start_date,...far},{dates:'Jan 1 - Dec 31',...near},
  ]}];
  function results(venueType) {
    let rows;
    function Probe() {
      rows = useTourMapStops({tours,allVenuesForMap:rooms,userLocation:area,filters:{radius:25,venueType}});
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    return rows;
  }
  const rows = results('all');
  assert.equal(rows.length,3);
  assert.equal(rows[2].host_venue_logo_url,'/host.png');
  assert.deepEqual(scopedMapRows(rows,area,25).map(v=>v.id),[2,'tour-stop-T']);
  assert.deepEqual(scopedMapRows(rows.slice(0,2),area,25).map(v=>v.id),[1,2]);
  assert.deepEqual(scopedMapRows(results('casino'),area,25).map(v=>v.id),[1,2]);
  assert.equal(host.hideOnMap,undefined);
});
