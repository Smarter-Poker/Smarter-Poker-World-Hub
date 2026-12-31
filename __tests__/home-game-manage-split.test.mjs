// LAW (2026-12-18): a host downloads only the manage tab they open.
//
// The manage page was one 1,911-line file. Its heavy children were already
// separate downloads, but all eight tabs, the member row, the schedule form
// and every request handler still arrived on first load, and the tournament
// form's download started on every visit whether or not it was opened. A
// download that failed with no signal also reloaded the whole site, because
// next/dynamic leaves the failure as an unhandled rejection.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { MANAGE_PAGE, MANAGE_DIR, manageParts } from './helpers/home-game-manage-source.mjs';

const require = createRequire(import.meta.url);
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const page = read(MANAGE_PAGE);

const TABS = { night: 'GameDesk', events: 'EventsTab', tournaments: 'TournamentsTab', planner: 'HomePlanner',
  members: 'MembersTab', saves: 'AudienceTab', settings: 'SettingsTab' };
const DIALOGS = ['ScheduleEventModal', 'HostRosterPickerModal', 'HostCreateTableModal', 'TournamentEditModal', 'HomeAnnouncement'];

test('every tab in the bar is its own download, and so is every dialog', () => {
  const bar = [...page.matchAll(/\{ ?id: ?'(\w+)', ?label:/g)].map((m) => m[1]);
  assert.deepEqual(bar.sort(), Object.keys(TABS).sort(), 'a new tab is added to this law and to TAB_PARTS');
  const parts = page.slice(page.indexOf('const TAB_PARTS'), page.indexOf('};', page.indexOf('const TAB_PARTS')));
  for (const [id, name] of Object.entries(TABS)) {
    assert.match(page, new RegExp(`const ${name} = tabChunk\\(\\(\\) => import\\('[^']+/${name}'\\)\\);`), name);
    assert.match(parts, new RegExp(`\\b${id}: ${name}\\b`), `${id} is fetched early when a link opens it`);
    assert.match(page, new RegExp(`activeTab ?=== ?'${id}' && (?:isGroupStaff && )?\\(?\\s*<${name}\\b`), `${name} renders only on its tab`);
  }
  for (const name of DIALOGS) assert.match(page, new RegExp(`const ${name} = dialogChunk\\(\\(\\) => import\\('[^']+/${name}'\\)\\);`), name);
  assert.match(page, /\{scheduleOpened\.current && <ScheduleEventModal/, 'downloaded when first opened, then kept so typed text survives');
  assert.match(page, /\{tournamentModal\.open && <TournamentEditModal/);
  assert.match(read(MANAGE_DIR + 'EventsTab.jsx'), /const HomeGameLineup = tabChunk\(\(\) => import\('\.\.\/HomeGameLineup'\)\);/);
});

test('the first load stays inside its budget', () => {
  // Static imports are the first load. Each new one is a decision, not a habit.
  const statics = [...page.matchAll(/^import .* from '([^']+)';/gm)].map((m) => m[1].replace(/^(\.\.\/)+/, ''));
  assert.deepEqual(statics.sort(), [
    'lucide-react', 'next/router', 'react',
    'src/components/commander/CommanderPageShell', 'src/components/commander/player/PlayerLocaleSwitcher',
    'src/components/home-games/HomeGameManagement.module.css',
    'src/components/home-games/KeepListing', // the listing question is above every tab
    'src/components/home-games/manage/tabChunk',
    'src/components/poker-near-me/CasinoActionDialog', 'src/components/seo/SEOHead',
    'src/hooks/useTrainingBus', 'src/lib/authUtils', 'src/lib/commander/usePlayerLocale',
    'src/lib/home-games/hostConsole.mjs', 'src/lib/home-games/urls', 'src/lib/supabase', 'src/stores/toastStore',
  ]);
  // The site mounts ToastContainer, which listens only to the Hub store.
  for (const file of [MANAGE_PAGE, ...manageParts()]) assert.doesNotMatch(read(file), /from 'react-hot-toast'/);
  const lines = page.split('\n').length;
  assert.ok(lines <= 560, `the page is ${lines} lines; move tab code into ${MANAGE_DIR}`);
  for (const file of manageParts()) {
    const n = read(file).split('\n').length;
    assert.ok(n <= 450, `${file} is ${n} lines`);
  }
  // The loader is on the first load, so it may not import a tab or its data layer.
  const loader = [...read(MANAGE_DIR + 'tabChunk.jsx').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(loader.sort(), ['lucide-react', 'next/dynamic', 'react']);
});

test('state that must survive a tab switch is held by the page', () => {
  for (const name of ['group', 'settingsDraft', 'listingDraft', 'stale', 'expandedEventId', 'eventRsvps', 'deleteError', 'activeTab']) {
    assert.match(page, new RegExp(`const \\[${name}, set`), name);
  }
  assert.ok(read(MANAGE_DIR + 'SettingsTab.jsx').includes("edit('description',e.target.value)"));
  assert.match(page, /setDraft=\{setSettingsDraft\}/);
});

function loadChunk() {
  const React = require('react');
  const dynamicCalls = [];
  const code = require('typescript').transpileModule(read(MANAGE_DIR + 'tabChunk.jsx'), { compilerOptions: { jsx: 2, module: 1, target: 9, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  const listeners = new Map();
  const window = { addEventListener: (n, f) => listeners.set(n, f), removeEventListener: (n, f) => { if (listeners.get(n) === f) listeners.delete(n); }, location: { reload() { window.reloads += 1; } }, reloads: 0 };
  const navigator = { onLine: false };
  vm.runInNewContext(code, { module, exports: module.exports, window, navigator, React, require(name) {
    if (name === 'next/dynamic') return { default: (load, options) => { dynamicCalls.push({ load, options }); return () => null; }, __esModule: true };
    if (name === 'lucide-react') return { Loader2: () => null, RefreshCw: () => null };
    return require(name);
  } });
  return { ...module.exports, React, dynamicCalls, listeners, window, navigator };
}
const text = (node) => (typeof node === 'string' ? node : (node?.children || []).map(text).join(' '));

test('a failed download never rejects, so the site-wide reload does not fire', async () => {
  const kit = loadChunk();
  kit.tabChunk(() => Promise.reject(new Error('Loading chunk 7 failed')));
  const [{ load, options }] = kit.dynamicCalls;
  assert.equal(options.ssr, false);
  assert.equal(options.loading, kit.PartLoading);
  assert.equal(typeof (await load()).default, 'function');
  kit.tabChunk(() => Promise.reject(new Error('offline'))).preload();
  await new Promise((r) => setImmediate(r)); // an unhandled rejection would fail this test
});

test('with no signal a tab offers Try Again, retries on reconnect, and keeps its props', async () => {
  const kit = loadChunk();
  const { act, create } = require('react-test-renderer');
  const h = kit.React.createElement;
  let online = false, calls = 0;
  const Part = kit.retryable(async () => { calls += 1; if (!online) throw new Error('Loading chunk 7 failed'); return { default: ({ who }) => h('p', null, 'Opened For ' + who) }; });
  let view;
  await act(async () => { view = create(h(Part, { who: 'Dan' })); });
  assert.match(text(view.toJSON()), /This Part Did Not Load/);
  assert.equal(view.root.findByProps({ role: 'alert' }).type, 'p');
  await act(async () => { await view.root.findByType('button').props.onClick(); });
  assert.equal(calls, 1);
  assert.doesNotMatch(text(view.toJSON()), /Reload Page/, 'a reload with no signal would lose the console');
  online = true;
  await act(async () => { await kit.listeners.get('online')(); });
  assert.match(text(view.toJSON()), /Opened For Dan/);
  assert.equal(kit.listeners.has('online'), false);
  // Leaving and returning does not ask again.
  await act(async () => { view.unmount(); });
  await act(async () => { view = create(h(Part, { who: 'Ann' })); });
  assert.match(text(view.toJSON()), /Opened For Ann/);
  assert.equal(kit.window.reloads, 0);
});

test('a part that still fails with a signal offers a page reload, pressed by the host', async () => {
  const kit = loadChunk();
  kit.navigator.onLine = true;
  const { act, create } = require('react-test-renderer');
  const Part = kit.retryable(async () => { throw new Error('404'); });
  let view;
  await act(async () => { view = create(kit.React.createElement(Part)); });
  await act(async () => { await view.root.findByType('button').props.onClick(); });
  const buttons = view.root.findAllByType('button');
  assert.equal(buttons[1].props.children, 'Reload Page');
  assert.equal(kit.window.reloads, 0);
  buttons[1].props.onClick();
  assert.equal(kit.window.reloads, 1);
});

test('HomePlanner still exports planner for its existing importers', () => {
  assert.match(read('src/components/home-games/HomePlanner.jsx'), /import \{planner\} from '\.\.\/\.\.\/lib\/home-games\/plannerRpc';\nexport \{planner\};/);
  assert.match(read(MANAGE_DIR + 'ScheduleEventModal.jsx'), /import \{ planner \} from '\.\.\/\.\.\/\.\.\/lib\/home-games\/plannerRpc';/);
});

import {changesFor,confirmedGroup,discoveryState,rebaseDraft,settingsError} from '../src/lib/home-games/hostSettings.mjs';
import * as zone from '../src/lib/poker-near-me/pnmToday.mjs';
import * as rules from '../src/lib/home-games/hostSettings.mjs';
import * as schedule from '../src/lib/home-games/playerSchedule.mjs';

{
  const base={id:'a',name:'Friday',visibility:'public',is_private:false,updated_at:'v1',max_players:9,requires_approval:true,typical_buyin_min:0};
  test('a save sends only changed editor fields without erasing zero or false',()=>{
   assert.deepEqual(changesFor(base,{max_players:'9',name:' Friday ',owner_id:'x',settings:{},requires_approval:false,typical_buyin_min:'0',typical_buyin_max:'90'}),{requires_approval:false,typical_buyin_max:90});
   assert.deepEqual(changesFor({...base,contact_phone:'555'},{contact_phone:' '}),{contact_phone:null});
  });
  test('a timed out save can be reconciled without reapplying it or losing another edit',()=>{
   const draft={name:'Thursday',max_players:10};
   assert.deepEqual(rebaseDraft(base,draft,{...base,name:'Thursday',max_players:11}),{draft:{max_players:10},conflicts:['max_players']});
   assert.deepEqual(rebaseDraft(base,draft,{...base,id:'b'}),{draft:{},conflicts:[]});
   assert.deepEqual(rebaseDraft(base,draft,{...base,description:'new'}),{draft,conflicts:[]});
  });
  test('only an authoritative matching response confirms a save',()=>{
   const ok={success:true,group:base};
   assert.ok(confirmedGroup(ok,'a',{max_players:9}));
   for(const result of [null,{group:base},{...ok,group:{...base,updated_at:null}},{...ok,group:{...base,id:'b'}}]) assert.equal(confirmedGroup(result,'a',{max_players:9}),false);
   assert.equal(confirmedGroup(ok,'a',{max_players:8}),false);
   assert.equal(confirmedGroup(ok,'a',{description:null}),false);
  });
  test('capacity, money range, time zone and stale inputs must be reviewed before publication',()=>{
   for(const changes of [{max_players:null},{max_players:101},{typical_buyin_min:100,typical_buyin_max:0},{name:null},{timezone:'Invalid/Zone'},{website_url:'javascript:void(0)'},{website_url:'https://guest@invalid.example/'},{timezone:null},{requires_approval:'false'},{website_url:'https://maps.apple.com/secret'},{description:'Meet at 234 Main Street'}])assert.ok(settingsError(base,changes));
   assert.ok(settingsError({...base,updated_at:null},{}));
   assert.equal(settingsError(base,{timezone:'America/Chicago',max_players:100,typical_buyin_max:0}),'');
  });
  test('a public link alone never proves an active public listing',()=>{
   const listing={listed:true,fresh:true};
   assert.equal(discoveryState(base,listing,'fri'),'Listed');
   for(const g of [{...base,is_private:true},{...base,is_active:false},{...base,is_private:undefined}])assert.equal(discoveryState(g,listing,'fri'),'Private');
   for(const l of [null,{...listing,private:true},{...listing,fresh:false},{...listing,listed:false}])assert.notEqual(discoveryState(base,l,'fri'),'Listed');
   assert.equal(discoveryState(base,listing,null),'Unconfirmed');
  });
}

// Mount the actual Commander tab and public preview. Replace only network and unrelated controls.

const ts = require('typescript');
const React = require('react');
const {act,create} = require('react-test-renderer');
const h = React.createElement;
const empty = ()=>null;
const scheduleEmbed = require('../src/lib/home-games/scheduleEmbed.mjs');
function load(name, imports, net, globals={}) {
  const source = readFileSync(new URL('../src/components/home-games/'+name+'.jsx',import.meta.url),'utf8');
  const js = ts.transpileModule(source,{compilerOptions:{jsx:2,target:9,module:1,esModuleInterop:true}}).outputText;
  const exports = {};
  vm.runInNewContext(js,{...globals, React, exports, fetch:net, console, require:(name)=>{
    if (name==='react') return React;
    if (name.endsWith('.css')) return {};
    const key=Object.keys(imports).find(k=>name.endsWith(k));
    if (!key && name==='./DangerZone') return load('manage/DangerZone', imports, net, globals);
    if (!key) throw Error('Unexpected module '+name);
    return imports[key];
  }});
  return exports;
}
const base = {id:'a',name:'Friday',visibility:'public',is_private:false,updated_at:'v1',timezone:'America/Chicago',requires_approval:true,owner_id:'user',max_players:9,invite_code:'SECRET'};
const words = node=>typeof node==='string'?node:(node?.children||[]).map(words).join(' ');
async function mount(net,extra={},globals={}) {
  const overview=load('manage/SettingsOverview',{'playerSchedule.mjs':schedule,'pnmToday.mjs':zone,'hostSettings.mjs':rules},net,globals);
  const Tab=load('manage/SettingsTab',{
    'lucide-react':{Users:empty,AlertCircle:empty,Megaphone:empty},
    'toastStore':{toast:{success:()=>{}}},EventBus:{},authUtils:{getAccessToken:globals.accessToken || (()=> 'fixture')},
    clipboard:{},PublicListingCode:empty,HomeListing:empty,HostTools:{ExportEverything:empty,ExportRoster:empty,TransferGroup:empty},PaymentSafetyNotice:{PaymentWordingWarning:empty},'scheduleEmbed.mjs':scheduleEmbed,
    'hostSettings.mjs':rules,'pnmToday.mjs':zone,SettingsOverview:overview,tabChunk:{tabChunk:()=>empty}
  },net,globals).default;
  let view, refreshes=0;
  function Parent(){
    const [draft,setDraft]=React.useState(null);
    const [group,onGroupSaved]=React.useState(base);
    return h(Tab,{group,onGroupSaved,draft,setDraft,id:group.id,currentUserId:'user',canEdit:true,
      members:[],events:[],pageSlug:'friday',isGroupOwner:true,fetchData:()=>{refreshes++},...extra});
  }
  await act(async()=>{view=create(h(Parent));});
  return {view, text:()=>words(view.toJSON()), refreshes:()=>refreshes,
    field:key=>view.root.findByProps({id:'hg-setting-'+key}),
    submit:()=>view.root.findByType('form').props.onSubmit({preventDefault(){}})};
}
test('typing changes only a scoped draft, submit sends a single conditional write',async()=>{
  const requests=[];
  const p=await mount(async(url,req)=>{
    requests.push([url,req.method,JSON.parse(req.body)]);
    return {ok:true,json:async()=>({success:true,group:{...base,name:'New Game',updated_at:'v2'}})};
  });
  await act(async()=>p.field('name').props.onChange({target:{value:'New Game'}}));
  assert.deepEqual(requests,[]);
  await act(async()=>{p.submit();p.submit();});
  assert.deepEqual(requests,[['/api/commander/home-games/groups/a','PATCH',{name:'New Game',expected_updated_at:'v1'}]]);
  assert.match(p.text(),/Settings Saved/);
  assert.equal(p.field('name').props.value,'New Game');
});
test('conflicts and unknown responses retain the edited name and refresh without replay',async()=>{
  for(const response of [{ok:false,status:409,json:async()=>({})},{ok:true,json:async()=>({success:true,group:base})},{ok:true,json:async()=>({success:true,group:{...base,name:'Edited'}})},null]){
    let requests=0;
    const p=await mount(async()=>{requests++;if (!response)throw Error('offline');return response;});
    await act(async()=>p.field('name').props.onChange({target:{value:'Edited'}}));
    await act(async()=>p.submit());
    assert.equal(requests,1);
    assert.equal(p.refreshes(),1);
    assert.equal(p.field('name').props.value,'Edited');
    assert.doesNotMatch(p.text(),/Settings Saved/);
  }
});
test('an unconfirmed Social Page never creates a QR or share action and cohosts cannot delete',async()=>{
  const p=await mount(()=>assert.fail('write'),{isGroupOwner:false,canEdit:false});
  assert.doesNotMatch(p.text(),/Open Live|Delete Group|Share On X/);
  assert.equal(p.view.root.findByType('fieldset').props.disabled,true);
  const preview=p.view.root.findByProps({'aria-label':'Group Overview'});
  assert.doesNotMatch(words(preview),/SECRET/);
  assert.match(words(preview),/Contact The Host Directly/);
});

import { publicPosterUrl, posterFromProfile, posterTextSafe } from '../src/lib/home-games/publicPoster.mjs';
test('posters only encode public profiles, never private invitation tokens or residential details',()=>{
  assert.equal(publicPosterUrl('/hub/home-games/river-club'),'https://smarter.poker/hub/home-games/river-club');
  for(const url of ['https://other.invalid/hub/home-games/room','/hub/home-games/room?invite=secret','/hub/commander/home-games/join','/hub/home-games/../member','/hub/home-games/room#private']) assert.equal(publicPosterUrl(url),null);
  assert.equal(posterFromProfile({group:{is_private:true}}),null);
  const group={name:'River Club',city:'Chicago',state:'IL',address:'42 North St',invite_code:'x',default_stakes:'1/2',default_game_type:'NLH'};
  assert.deepEqual(posterFromProfile({group}),{name:'River Club',area:'Chicago, IL',format:'1/2 · NLH'});
  assert.equal(posterFromProfile({page:{city:'Oak Lawn',state:'IL'},group:{name:'Club'}}).area,'Oak Lawn, IL');
  assert.equal(posterFromProfile({page:{city:'123 Main St',state:'IL'},group:{name:'Club'}}).area,'IL');
  for(const text of ['42 North St','Friday, 800 N Main Road','Gate code 123','42.021,-87.831','https://example.org'])assert.equal(posterTextSafe(text),false);
  assert.equal(posterTextSafe('Friday at 7 PM · $1/$2 NLH'),true);
});
test('host resources and public descriptions require direct host contact',()=>{
  for(const f of ['src/lib/poker-near-me/tournamentValue.mjs','pages/api/ai/home-games.js','pages/club-commander/home-game-templates.js','pages/club-commander/home-game-partners.js','pages/club-commander/home-game-qr-poster.js']){
    assert.match(read(f),/contact the host directly for the address/i);
    assert.doesNotMatch(read(f),/exact address shared only after|revealed only to approved|automatic reminders and the game address/i);
  }
  assert.doesNotMatch(read(MANAGE_DIR+'SettingsTab.jsx'),/api\.qrserver\.com/);
  assert.doesNotMatch(read('src/components/social/ClubPageDashboard.jsx'),/handleSavePnmDetails/);
  assert.match(read('src/components/social/ClubPageDashboard.jsx'),/manage\?tab=settings/);
});

test('history records public policy and capacity changes without showing private metadata',async()=>{
 const change={fields:['name','invite_code','max_players','is_private','__proto__','contact_phone'],before:{max_players:8,is_private:false,name:'SECRET'},after:{max_players:9,is_private:true,contact_phone:'SECRET'}};
 const lines=rules.historyLines(change).join(' ');
 assert.match(lines,/8 → 9/);
 assert.match(lines,/Off → On/);
 assert.doesNotMatch(lines,/SECRET|invite_code|__proto__/);
 const owner=await mount(empty,{history:[change]});
 assert.match(owner.text(),/8 → 9/);
 const admin=await mount(empty,{history:[change],isGroupOwner:false});
 assert.doesNotMatch(admin.text(),/Recent Settings Changes|8 → 9/);
});

test('history stages a review only for the latest matching safe transition',async()=>{
  const entry={fields:['max_players','is_private','name'],created_at:'2026-12-25T03:00:00Z',
    before:{max_players:7,is_private:true,name:'Secret'},after:{max_players:9,is_private:false}};
  assert.deepEqual(rules.restorableSettings([entry],0,base),{max_players:7,visibility:'private'});
  assert.deepEqual(rules.restorableSettings([entry,entry],1,base),{});
  assert.deepEqual(rules.restorableSettings([entry],0,{...base,updated_at:null}),{});
  const p=await mount(()=>assert.fail('no implicit save'),{history:[entry]});
  const restore=p.view.root.findAllByType('button').find(b=>words(b).includes('Review Previous'));
  await act(async()=>restore.props.onClick());
  assert.equal(p.field('capacity').props.value,7);
  assert.match(p.text(),/Review Before Saving/);
  assert.doesNotMatch(p.text(),/Review Previous/);
});

test('recovery never crosses accounts, rooms, expiration or revisions and drops text and publication',()=>{
  const record={user:'owner',id:'a',at:100,revision:'v1',values:{max_players:8,visibility:'public',
    name:'Name',contact_phone:'123',invite_code:'x',stakes:'secret',default_game_type:'home'}};
  const read=(user,group,now=101)=>rules.interruptedChoices(record,user,group,now);
  assert.deepEqual(read('owner',base),{max_players:8});
  assert.equal(read('staff',base),null);
  assert.equal(read('owner',{...base,id:'b'}),null);
  assert.equal(read('owner',{...base,updated_at:'v2'}),null);
  assert.equal(read('owner',base,3600101),null);
});

test('anonymous listing preview rejects an unmatched room and uses seats including guests',async()=>{
  const payload={success:true,data:{page:{slug:'friday',city:'Austin',state:'TX'},group:{id:'a',name:'12 Main Street',invite_code:'SECRET'},
    upcoming_games:[{id:'g',status:'confirmed',max_players:9,rsvp_seats:8,rsvp_yes:3,rsvp_closed:false,stakes:'41.111,-87.555',address:'SECRET',scheduled_date:'2099-03-07',start_time:'15:00'}]}};
  assert.equal(rules.listingPreview(payload,'b','friday'),null);
  assert.equal(rules.listingPreview(payload,'a','wrong'),null);
  const preview=rules.listingPreview(payload,'a','friday');
  assert.doesNotMatch(JSON.stringify(preview),/Street|SECRET|41\.111/);
  const g=preview.games[0];
  assert.equal(rules.publicSeatSummary(g),'1 Open Seat');
  assert.ok(rules.canShareGame(g));
  for (const patch of [{closed:true},{deadline:'invalid'},{rsvp_seats:null},{rsvp_seats:9}])
    assert.equal(rules.canShareGame({...g,...patch}),false);
  let failed=false;
  const net=async(url,opts)=>{
    assert.equal(url,'/api/public/home-games/friday?preview=1');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.cache,'no-store');
    return {ok:!failed,json:async()=>payload};
  };
  const Tab=load('manage/SettingsOverview',{'playerSchedule.mjs':schedule,'pnmToday.mjs':zone,'hostSettings.mjs':rules},net).default;
  let view;
  const render=status=>h(Tab,{group:base,status,events:[],members:[],pageSlug:'friday'});
  await act(async()=>{view=create(render('Listed'));});
  const click=label=>act(async()=>view.root.findAllByType('button').find(b=>words(b)===label).props.onClick());
  await click('Preview Public Listing');
  assert.match(words(view.toJSON()),/1 Open Seat/);
  failed=true;
  await click('Refresh Public Preview');
  assert.match(words(view.toJSON()),/Public Listing Unavailable/);
  assert.doesNotMatch(words(view.toJSON()),/1 Open Seat/);
  await act(async()=>view.update(render('Paused')));
  assert.doesNotMatch(words(view.toJSON()),/Preview Public Listing/);
});

test('the shared fetch wrapper keeps anonymous previews anonymous and still authenticates staff reads',async()=>{
  const app=read('pages/_app.js');
  const wrapper=app.slice(app.indexOf('window.fetch = function patchedFetch'),app.indexOf("console.log('[ANTIGRAVITY] Global auth fetch interceptor installed"));
  const window={location:{origin:'https://example.test'}};
  vm.runInNewContext(wrapper,{window,stopRunawayRequest:null,plainRefusals:null,Request,Headers,
    localStorage:{getItem:()=>JSON.stringify({access_token:'test-only'})},
    _originalFetch:async(input,init)=>new Headers(init?.headers || input?.headers).get('Authorization')});
  const path='/api/public/home-games/friday?preview=1';
  assert.equal(await window.fetch(path,{credentials:'omit'}),null);
  assert.equal(await window.fetch(new Request(window.location.origin+path,{credentials:'omit'})),null);
  assert.equal(await window.fetch('/api/commander/home-games/groups'),'Bearer test-only');
  assert.equal(await window.fetch('/api/commander/home-games/groups',{headers:{Authorization:'Bearer explicit'}}),'Bearer explicit');
});

test('room readiness never implies fresh discovery or known demand from stale records',()=>{
 const event={waitlist_count:3,rsvp_closes_at:'2025-01-01'};
 const stale=rules.roomHealth(base,[event],[],'Listed',true);
 assert.equal(stale.lifecycle,'Refresh Required');
 assert.equal(stale.waiting,null);
 assert.deepEqual(stale.issues,[]);
 const paused=rules.roomHealth(base,[event],[],'Paused',false,Date.parse('2026-01-01'));
 assert.equal(paused.closed,1);
 assert.equal(paused.waiting,3);
 for(const tab of ['members','events','listing']) assert.ok(paused.issues.some(x=>x[1]===tab));
 const ready=rules.roomHealth(base,[{}],[{user_id:'other',status:'approved',role:'admin'}],'Listed',false);
 assert.equal(ready.waiting,null);
 assert.ok(!ready.issues.some(x=>x[1]==='members'));
 const effects=(group,edit)=>Object.fromEntries(rules.impactSummary(group,'Listed',edit));
 assert.equal(effects(base,true)['Poker Near Me'],'Verify After Saving');
 assert.equal(effects({...base,visibility:'private'})['Public Search'],'Hidden');
 assert.equal(effects({...base,requires_approval:false}).Membership,'Open');
 assert.equal(effects(base).Membership,'Approval Required');
 assert.match(effects(base)['Exact Address'],/Contact Host/);
});

test('owner device copy and undo never restore a publication rule, private text or another revision',()=>{
 const input={max_players:8,typical_buyin_min:0,typical_buyin_max:'50',default_game_type:'PLO',timezone:'America/New_York',
   visibility:'private',requires_approval:false,contact_phone:'SECRET',address:'SECRET',invite_code:'SECRET',description:'SECRET'};
 const record=rules.defaultSnapshot('user',base,input,100);
 const expected={max_players:8,typical_buyin_min:0,typical_buyin_max:'50',default_game_type:'PLO',timezone:'America/New_York'};
 assert.deepEqual(record.values,expected);
 assert.deepEqual(rules.readSnapshot({...record,values:input},'user',base,101),expected);
 assert.equal(rules.defaultSnapshot('admin',base,input),null);
 assert.equal(rules.readSnapshot(record,'user',{...base,updated_at:'v2'},101),null);
 assert.equal(rules.readSnapshot(record,'user',{...base,owner_id:'other'},101),null);
 assert.equal(rules.readSnapshot(record,'user',base,3600100),null);
 assert.equal(rules.defaultSnapshot('user',base,{timezone:'Invalid/Zone',default_game_type:'SECRET'}),null);
 const actual={...base,...input,updated_at:'v2'};
 const undo=rules.undoSnapshot('user',base,actual,rules.changesFor(base,input),200);
 assert.deepEqual(undo.values,{max_players:9,timezone:base.timezone});
 assert.equal(rules.undoSnapshot('user',base,actual,{max_players:12}),null);
 assert.equal(rules.undoSnapshot('user',base,{...actual,updated_at:base.updated_at},{max_players:8}),null);
});

test('a conflicting edit cannot be written without reviewing each overlapping field',async()=>{
 let requests=0;
 const draft={id:'a',user:'user',base,values:{name:'My Game',max_players:6},conflicts:['name','max_players']};
 const p=await mount(async()=>{requests++;throw Error('no network expected');},{draft});
 await act(async()=>p.submit());
 assert.equal(requests,0);
 assert.match(p.text(),/Changed Elsewhere/);
 const first=rules.resolveConflict(draft,'max_players',false);
 assert.deepEqual(first.values,{name:'My Game'});
 assert.deepEqual(first.conflicts,['name']);
 assert.equal(rules.resolveConflict(first,'name',false),null);
 assert.deepEqual(rules.resolveConflict(first,'name',true).conflicts,[]);
 assert.deepEqual(rules.resolveConflict(first,'name',true).values,{name:'My Game'});
});

test('stale owner state cannot expose private invitation codes or destructive actions',async()=>{
 const p=await mount(()=>assert.fail('no request'),{stale:true});
 assert.doesNotMatch(p.text(),/SECRET|Delete Group|Invite A Friend With A One-Time Link/);
 assert.ok(p.view.root.findByType('fieldset').props.disabled);
});

test('saved defaults survive a new tab and successful saves allow an owner to stage a scoped undo',async()=>{
 const storage=()=>{
   const data=new Map();
   return {data,getItem:key=>data.get(key)??null,removeItem:key=>data.delete(key),setItem:(k,v)=>data.set(k,v)};
 };
 const localStorage=storage();
 const globals=()=>({window:{localStorage,sessionStorage:storage(),addEventListener(){},removeEventListener(){},setInterval(){},clearInterval(){}},
   document:{getElementById:()=>null,addEventListener(){},removeEventListener(){}}});
 const button=(p,label)=>p.view.root.findAllByType('button').find(node=>words(node)===label);
 const click=(p,label)=>act(async()=>button(p,label).props.onClick());
 const p=await mount(()=>assert.fail('no implicit writes'),{},globals());
 await act(async()=>p.field('zone').props.onChange({target:{value:'America/New_York'}}));
 await act(async()=>p.field('name').props.onChange({target:{value:'Do Not Persist'}}));
 assert.equal(localStorage.data.size,0);
 await click(p,'Save Defaults On This Device For One Hour');
 assert.equal(localStorage.data.size,1);
 assert.doesNotMatch(JSON.stringify([...localStorage.data]),/Do Not Persist|SECRET/);
 await act(async()=>p.view.unmount());
 let count=0;
 const second=await mount(async(_url,req)=>{
   count++;
   assert.deepEqual(JSON.parse(req.body),{expected_updated_at:'v1',timezone:'America/New_York'});
   return {ok:true,json:async()=>({success:true,group:{...base,timezone:'America/New_York',updated_at:'v2'}})};
 },{},globals());
 await click(second,'Review Unsaved Defaults');
 assert.equal(second.field('zone').props.value,'America/New_York');
 assert.equal(localStorage.data.size,0);
 await act(async()=>second.submit());
 await click(second,'Review My Previous Defaults');
 assert.equal(second.field('zone').props.value,base.timezone);
 assert.equal(count,1);
 await act(async()=>second.view.unmount());
});

test('inactive public metadata and invalid timezones cannot unlock anonymous sharing',()=>{
 const page={slug:'room'};
 const data={page,group:{id:'a',name:'Poker'},upcoming_games:[{id:'g',status:'confirmed',timezone:'Bad/Zone'}]};
 for(const patch of [{is_public:false},{home_listing:{paused:true}}]) {
   assert.equal(rules.listingPreview({success:true,data:{...data,page:{...page,...patch}}},'a','room'),null);
 }
 assert.equal(rules.listingPreview({success:true,data},'a','room').games[0].timezone,undefined);
});

test('a seat link is not copied when its game becomes unavailable before the click',async()=>{
 const g={id:'scheduled',status:'confirmed',max_players:9,rsvp_seats:2,rsvp_closed:false,scheduled_date:'2099-03-07',start_time:'15:00'};
 let reads=0;
 const copied=[];
 const net=async(_url,opts)=>{
   assert.equal(opts.credentials,'omit');
   const full=++reads>1;
   return {ok:true,json:async()=>({success:true,data:{group:{id:'a'},page:{slug:'friday'},
      upcoming_games:[{...g,rsvp_seats:full?9:2}]}})};
 };
 const Tab=load('manage/SettingsOverview',{'playerSchedule.mjs':schedule,'pnmToday.mjs':zone,'hostSettings.mjs':rules},net,
   {navigator:{clipboard:{writeText:async text=>copied.push(text)}}}).default;
 let view;
 await act(async()=>{view=create(h(Tab,{group:base,status:'Listed',events:[],members:[],pageSlug:'friday'}));});
 const click=label=>act(async()=>view.root.findAllByType('button').find(b=>words(b)===label).props.onClick());
 await click('Preview Public Listing');
 await click('Copy Next Game Link');
 assert.equal(reads,2);
 assert.deepEqual(copied,[]);
 assert.match(words(view.toJSON()),/Availability Changed/);
 await act(async()=>view.unmount());
});

test('multiple settings changes can be reviewed individually only across a verified chain',async()=>{
  const recent={created_at:'2026-12-26T11:00:00Z',fields:['max_players'],before:{max_players:8},after:{max_players:9}};
  const older={created_at:'2026-12-25T11:00:00Z',fields:['max_players','requires_approval','is_private','name'],
    before:{max_players:6,requires_approval:false,is_private:true,name:'SECRET'},
    after:{max_players:8,requires_approval:true,is_private:false}};
  const history=[recent,older];
  assert.deepEqual(rules.restorableSettings(history,1,base),{max_players:6,requires_approval:false,visibility:'private'});
  for(const bad of [null,{...recent,fields:null},{...recent,created_at:older.created_at},{...recent,created_at:'invalid'},
    {...recent,created_at:'2026-12-23T11:00:00Z'}]) assert.deepEqual(rules.restorableSettings([bad,older],1,base),{});
  for(const bad of [{before:{max_players:7}},{after:{max_players:10}},{after:{max_players:'9'}}])
    assert.equal(rules.restorableSettings([{...recent,...bad},older],1,base).max_players,undefined);
  const privateNow={...base,is_private:true,visibility:'private'};
  assert.deepEqual(rules.restorableSettings([{...recent,fields:['is_private'],before:{is_private:false},after:{is_private:true}}],0,privateNow),{});
  const writes=[];
  const p=await mount(async(_url,opts)=>{
    writes.push(JSON.parse(opts.body));
    return {ok:true,json:async()=>({success:true,group:{...base,updated_at:'v2',max_players:6}})};
  },{history});
  const review=p.view.root.findAllByType('button').find(b=>/Review Previous\s+Capacity\s+·\s+6/.test(words(b)));
  await act(async()=>review.props.onClick());
  assert.equal(p.field('capacity').props.value,6);
  assert.equal(p.field('approval').props.checked,true);
  assert.equal(p.field('visibility').props.value,'public');
  assert.deepEqual(writes,[]);
  await act(async()=>p.submit());
  assert.deepEqual(writes,[{max_players:6,expected_updated_at:'v1'}]);
});

test('a privacy save requires matching visibility, privacy flag and Social transaction receipt',()=>{
  const group={...base,visibility:'private',is_private:true,updated_at:'v2'};
  const saved={success:true,social_page_synced:true,group};
  const verify=receipt=>confirmedGroup(receipt,'a',{visibility:'private'});
  assert.ok(verify(saved));
  assert.equal(verify({success:true,group}),false);
  assert.equal(verify({...saved,group:{...group,is_private:false}}),false);
  assert.equal(verify({...saved,group:{...group,visibility:'public'}}),false);
  const impact=Object.fromEntries(rules.impactSummary({...group,visibility:'public'},'Listed',false));
  assert.equal(impact['Poker Near Me'],'Hidden');
  assert.equal(impact.Membership,'Invitation Required');
});

test('lost sessions cannot submit and replacement sessions cannot inherit a save response',async()=>{
  let token=null,writes=0;
  const p=await mount(async()=>{
    writes++;
    token='second';
    return {ok:true,json:async()=>({success:true,group:{...base,name:'Edited',updated_at:'v2'}})};
  },{},{accessToken:()=>token});
  await act(async()=>p.field('name').props.onChange({target:{value:'Edited'}}));
  await act(async()=>p.submit());
  assert.equal(writes,0);
  assert.match(p.text(),/Sign In Again/);
  token='first';
  await act(async()=>p.submit());
  assert.equal(writes,1);
  assert.equal(p.refreshes(),1);
  assert.match(p.text(),/Session Changed/);
  assert.doesNotMatch(p.text(),/Settings Saved/);
});

test('a device copy overwritten in another window must be offered again before review',async()=>{
  let copy=JSON.stringify(rules.defaultSnapshot('user',base,{max_players:6}));
  const localStorage={getItem:()=>copy,removeItem:()=>{copy=null;}};
  const p=await mount(()=>assert.fail('no writes'),{},{
    window:{localStorage,addEventListener(){},removeEventListener(){},setInterval(){},clearInterval(){}},
    document:{getElementById:()=>null,addEventListener(){},removeEventListener(){}}
  });
  const review=()=>p.view.root.findAllByType('button').find(b=>words(b)==='Review Unsaved Defaults').props.onClick();
  copy=JSON.stringify(rules.defaultSnapshot('user',base,{max_players:4}));
  await act(async()=>review());
  assert.equal(p.field('capacity').props.value,9);
  assert.ok(copy);
  assert.match(p.text(),/Device Copy Changed/);
  await act(async()=>review());
  assert.equal(p.field('capacity').props.value,4);
  assert.equal(copy,null);
  await act(async()=>p.view.unmount());
});

test('expanded group branding and schedule settings validate residential leaks, display Co-Host history, and lock visibility to Owner', async () => {
  assert.match(
    rules.settingsError(base, { city: '123 Oak Lawn', state: 'IL' }),
    /Without Street Numbers Or ZIP Codes/
  );
  assert.equal(
    rules.settingsError(base, {
      city: 'Oak Lawn',
      state: 'IL',
      frequency: 'weekly',
      typical_day: 'Monday,Friday',
      typical_time: '19:00',
      profile_photo_url: 'https://smarter.poker/images/logo.png',
      cover_photo_url: 'https://smarter.poker/images/cover.png',
    }),
    ''
  );
  const cohostHistory = [{
    created_at: '2026-12-28T12:00:00Z',
    actor: 'Co-Host',
    fields: ['max_players'],
    before: { max_players: 8 },
    after: { max_players: 9 },
  }];
  const ownerView = await mount(empty, { history: cohostHistory, isGroupOwner: true });
  assert.match(ownerView.text(), /Co-Host/);
  assert.equal(ownerView.field('visibility').props.disabled, false);

  const cohostView = await mount(empty, { isGroupOwner: false, canEdit: true });
  assert.equal(cohostView.field('visibility').props.disabled, true);
  assert.match(cohostView.text(), /Only The Group Owner Can Change Group Visibility/);
});

test('only an owner can submit a revision-checked calendar with sibling settings intact',async()=>{
  const group={...base,settings:{other:true},auto_generate_games:false,frequency:'biweekly',typical_day:'Friday',typical_time:'19:00:00'};
  let sent;
  const p=await mount(async(url,req)=>{
    sent=JSON.parse(req.body);
    return {ok:true,json:async()=>({success:true,group:{...group,...sent,updated_at:'v2'}})};
  },{group});
  await act(async()=>p.field('automatic').props.onChange({target:{checked:true}}));
  await act(async()=>p.submit());
  assert.equal(sent,undefined);
  await act(async()=>p.field('anchor').props.onChange({target:{value:'2027-01-01'}}));
  await act(async()=>p.submit());
  assert.deepEqual(sent,{expected_updated_at:'v1',auto_generate_games:true,settings:{other:true,home_calendar_v1:{anchor:'2027-01-01'}}});
  assert.match(p.text(),/Settings Saved/);
  const other=await mount(()=>assert.fail(),{group,isGroupOwner:false});
  assert.throws(()=>other.field('automatic'));
  assert.equal(rules.confirmedGroup({success:true,group},group.id,{calendar_skip:null}),false);
  assert.ok(rules.settingsError(group,{auto_generate_weeks_ahead:13}));
  assert.ok(rules.settingsError(group,{calendar_skip:'2027-02-30'}));
  assert.equal(rules.calendarProblem({...group,frequency:'irregular'},{auto_generate_games:false}), '');
});

import { suggestedNights } from '../src/lib/home-games/hostSchedule.mjs';

test('suggestions follow the owner calendar, skips, cancellations and Monday-based cadence',()=>{
  const now=Date.parse('2027-01-01T12:00:00Z');
  const room={...base,frequency:'biweekly',typical_day:'Friday, Sunday',typical_time:'19:00',
    settings:{home_calendar_v1:{anchor:'2027-01-03',skip:['2027-01-15']}}};
  const dates=group=>suggestedNights(group,[{scheduled_date:'2027-01-17',status:'cancelled'}],now).map(x=>x.date);
  assert.deepEqual(dates(room),['2027-01-03','2027-01-29','2027-01-31','2027-02-12']);
  assert.deepEqual(dates({...room,typical_day:'fri,sun'}),dates(room));
  assert.deepEqual(dates({...room,frequency:'monthly',typical_day:'Friday',
    settings:{home_calendar_v1:{anchor:'2027-01-29'}}}),['2027-01-29']);
  assert.deepEqual(dates({...room,frequency:'weekly',settings:{home_calendar_v1:{anchor:'2027-01-08',skip:['2027-01-08']}}}).slice(0,2),
    ['2027-01-10','2027-01-15']);
  assert.equal(dates({...room,settings:{},created_at:'2027-01-04T02:00:00Z'})[0],'2027-01-03');
  for(const calendar of [{anchor:'2027-02-29'},{skip:'2027-01-15'},{anchor:'2027-01-01',skip:[false]},{}])
    assert.deepEqual(dates({...room,settings:{home_calendar_v1:calendar}}),[]);
  assert.deepEqual(dates({...room,timezone:'Invalid/Zone'}),[]);
});

test('a vacation is inclusive across the clock change, deduplicated and revision checked',async()=>{
  assert.equal(rules.holidayRange('2027-03-14','2027-03-13','2027-03-15'),'2027-03-13,2027-03-14,2027-03-15');
  assert.equal(rules.holidayRange('2027-03-14','2027-03-14',''),null);
  assert.equal(rules.holidayRange(null,'2027-03-15','2027-03-12'),null);
  assert.equal(rules.holidayRange(null,'2027-01-01','2027-06-30'),null);
  let sent;
  const group={...base,settings:{other:1,home_calendar_v1:{anchor:'2027-01-01'}}};
  const p=await mount(async(url,req)=>{
    sent=JSON.parse(req.body);
    return {ok:true,json:async()=>({success:true,group:{...group,...sent,updated_at:'v2'}})};
  },{group});
  for(const [key,value] of [['skip','2027-03-13'],['through','2027-03-15']]){
    await act(async()=>p.field(key).props.onChange({target:{value}}));
  }
  await act(async()=>p.view.root.findAllByType('button').find(b=>words(b)==='Skip Date Range').props.onClick());
  assert.equal(sent,undefined);
  await act(async()=>p.submit());
  assert.deepEqual(sent,{expected_updated_at:'v1',settings:{other:1,home_calendar_v1:{
    anchor:'2027-01-01',skip:['2027-03-13','2027-03-14','2027-03-15']}}});
  assert.match(p.text(),/Settings Saved/);
  await act(async()=>p.view.unmount());
});

test('owner templates cross rooms only through a reviewed draft and leave access, clock and text behind',async()=>{
  const data=new Map();
  const globals={window:{sessionStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
    addEventListener(){},removeEventListener(){},setInterval(){},clearInterval(){}},
    document:{getElementById:()=>null,addEventListener(){},removeEventListener(){}}};
  const source={...base,max_players:8,stakes:'$1/$2',default_game_type:'PLO',typical_buyin_min:0,
    contact_phone:'SECRET',description:'Home address',auto_generate_games:true};
  const first=await mount(()=>assert.fail('implicit write'),{group:source},globals);
  const click=(p,label)=>act(async()=>p.view.root.findAllByType('button').find(b=>words(b)===label).props.onClick());
  await click(first,'Save Template 1');
  assert.doesNotMatch(JSON.stringify([...data]),/SECRET|address|Friday|approval|visibility|Chicago|auto_generate/);
  assert.equal(rules.readTemplates(globals.window,'different').length,0);
  assert.equal(rules.saveTemplate(globals.window,'different',source,0),false);
  assert.equal(rules.readTemplates(globals.window,'user',Date.now()+3600000)[0],null);
  await act(async()=>first.view.unmount());
  let sent;
  const group={...base,id:'b',updated_at:'rev2',timezone:'America/New_York',requires_approval:false};
  const second=await mount(async(url,req)=>{
    sent=JSON.parse(req.body);
    assert.equal(url,'/api/commander/home-games/groups/b');
    return {ok:true,json:async()=>({success:true,group:{...group,...sent,updated_at:'rev3'}})};
  },{id:'b',group},globals);
  await click(second,'Review Template 1');
  assert.equal(second.field('capacity').props.value,8);
  assert.equal(sent,undefined);
  await act(async()=>second.submit());
  assert.deepEqual(sent,{expected_updated_at:'rev2',max_players:8,stakes:'$1/$2',default_game_type:'PLO',typical_buyin_min:0});
  await act(async()=>second.view.unmount());
  const admin=await mount(empty,{isGroupOwner:false},globals);
  assert.doesNotMatch(admin.text(),/Save Template|Review Template/);
  await act(async()=>admin.view.unmount());
});

test('prior defaults use only the last completed cash game in this room',()=>{
  const game={group_id:'a',status:'completed',format:'cash',game_type:'NLH',max_players:7,
    scheduled_date:'2027-01-02',start_time:'19:00',stakes:'123 Main Street',notes:'secret'};
  const events=[game,...[{group_id:'other'},{format:'tournament'},{status:'cancelled'},{scheduled_date:'2027-11-10'}]
    .map(patch=>({...game,scheduled_date:'2027-01-03',max_players:15,...patch}))];
  const previous=rules.previousCashGame(base,events,base.timezone,Date.parse('2027-01-05T12:00:00Z'));
  assert.deepEqual(previous.values,{default_game_type:'NLH',max_players:7});
  assert.equal(previous.date,game.scheduled_date);
});

test('round trips to the same wall time do not leave an unsavable draft',async()=>{
  const p=await mount(()=>assert.fail('implicit write'),{group:{...base,typical_time:'19:00:00'}});
  for(const value of ['20:00','19:00']) await act(async()=>p.field('time').props.onChange({target:{value}}));
  assert.match(p.text(),/No Pending Edits/);
  assert.doesNotMatch(p.text(),/Discard Edits/);
  await act(async()=>p.view.unmount());
});

test('an owner-only calendar draft cannot outlive a transfer',async()=>{
  const group={...base,owner_id:'different'};
  const draft={id:group.id,user:'user',base,values:{auto_generate_games:false}};
  const p=await mount(()=>assert.fail('implicit write'),{group,draft});
  await act(async()=>p.submit());
  assert.match(p.text(),/Only The Owner Can Change The Automatic Calendar/);
  await act(async()=>p.view.unmount());
});

test('an automatic calendar needs a fresh decision for a mismatched clock and can always be switched off',async()=>{
  const group={...base,state:'NV',timezone:'America/New_York',frequency:'weekly',typical_day:'Friday',typical_time:'19:00:00',auto_generate_games:false};
  const sent=[];
  const p=await mount(async(url,req)=>{
    const updates=JSON.parse(req.body);
    sent.push(updates);
    return {ok:true,json:async()=>({success:true,group:{...group,...updates,updated_at:'v2'}})};
  },{group});
  assert.match(p.text(),/Review The Saved Room Time Zone/);
  const confirm=()=>p.view.root.findByProps({id:'hg-confirm-room-clock'});
  await act(async()=>p.field('automatic').props.onChange({target:{checked:true}}));
  await act(async()=>p.submit());
  assert.equal(sent.length,0);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  await act(async()=>p.field('time').props.onChange({target:{value:'20:00'}}));
  assert.equal(confirm().props.checked,false);
  await act(async()=>p.submit());
  assert.equal(sent.length,0);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  await act(async()=>p.submit());
  assert.equal(sent.length,1);
  assert.equal(sent[0].timezone,undefined);
  assert.equal(sent[0].auto_generate_games,true);
  assert.equal(rules.changesAutomaticSchedule({...group,auto_generate_games:true},{description:'Game'}),false);
  assert.equal(rules.changesAutomaticSchedule(group,{auto_generate_games:false}),false);
  assert.ok(rules.calendarProblem({...group,auto_generate_games:true,typical_day:null},{auto_generate_weeks_ahead:6}));
});

test('the room clock suggestion stages the state default and missing cadence stays unselected',async()=>{
  const group={...base,state:'IL',timezone:'America/New_York',frequency:null};
  const p=await mount(()=>assert.fail('edits must not publish'),{group});
  assert.equal(p.field('frequency').props.value,'');
  const missing=await mount(()=>assert.fail(),{group:{...group,timezone:null}});
  assert.equal(missing.field('zone').props.value,'');
  assert.equal(missing.field('zone').props.placeholder,'America/Chicago');
  await act(async()=>p.view.root.findByProps({id:'hg-use-area-zone'}).props.onClick());
  assert.equal(p.field('zone').props.value,'America/Chicago');
  assert.equal(group.timezone,'America/New_York');
  assert.equal(rules.roomClock({state:'NV',timezone:'America/Los_Angeles'},zone.venueTimeZone).ready,true);
  assert.equal(rules.roomClock({state:'IL',timezone:'Broken'},zone.venueTimeZone).ready,false);
});
