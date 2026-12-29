import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leaderboard, seasonCalendar, recapCardLines, recapFileName } from '../src/lib/home-games/communityBoards.mjs';

test('the leaderboard shows only scored (opted-in) players, ranked with ties', () => {
  const rows = leaderboard([
    { person: 'Ann', score: 12 }, { person: 'Ben', score: null, introduction: 'hi' }, { person: 'Cal', score: 12 },
    { person: 'Dee', score: 4 }, { person: 'Eve' },
  ], { qualify: 10 });
  assert.deepEqual(rows, [
    { name: 'Ann', score: 12, rank: 1, qualified: true }, { name: 'Cal', score: 12, rank: 1, qualified: true },
    { name: 'Dee', score: 4, rank: 3, qualified: false },
  ]);
  assert.deepEqual(leaderboard(null), []);
});

test('the season calendar lists in-season games by month', () => {
  const season = { first_day: '2026-12-01', last_day: '2027-01-31' };
  const months = seasonCalendar([
    { id: 'b', scheduled_date: '2027-01-05', start_time: '19:00:00', title: 'B', timezone: 'America/Chicago' },
    { id: 'a', scheduled_date: '2026-12-20', start_time: '18:00:00' },
    { id: 'x', scheduled_date: '2027-02-01' }, { id: 'c', scheduled_date: '2026-12-21', status: 'cancelled' },
  ], season);
  assert.deepEqual(months.map((m) => m.label), ['December 2026', 'January 2027']);
  assert.deepEqual(months[0].games[0], { id: 'a', title: 'Poker Night', date: '2026-12-20', time: '18:00', zone: '' });
  assert.deepEqual(seasonCalendar([{ id: 'a', scheduled_date: '2026-12-20' }], null), []);
});

test('the recap card draws only the server card fields', () => {
  const card = { group: 'Friday Night', title: 'Holiday Game', date: '2026-12-12', players: 9, tables: 1, hours: 3.5, champion: 'Ann',
    address: '1 Main St', people: ['Ben'] };
  const lines = recapCardLines(card);
  assert.deepEqual(lines, ['Friday Night', 'Holiday Game · 2026-12-12', '9 Players · 1 Table · 3.5 Hours', 'Champion · Ann', 'Smarter.Poker Home Games']);
  assert.ok(!lines.join(' ').includes('Main St') && !lines.join(' ').includes('Ben'));
  assert.deepEqual(recapCardLines({ group: 'G', date: '2026-12-12', players: 1, tables: 0, hours: null, champion: null }),
    ['G', '2026-12-12', '1 Player · 0 Tables', 'Smarter.Poker Home Games']);
  assert.equal(recapCardLines(null), null, 'no card until the recap is published');
  assert.equal(recapFileName(card), 'friday-night-recap-2026-12-12.png');
});

test('the community page has Leaderboards, Season Calendar and recap cards', () => {
  const src = readFileSync(new URL('../src/components/home-games/HomeCommunity.jsx', import.meta.url), 'utf8');
  assert.match(src, /leaders:'Leaderboards'/);
  assert.match(src, /season:'Season Calendar'/);
  assert.match(src, /\{tab==='leaders' && <Leaderboard groupId=\{groupId\}\/>\}/);
  assert.match(src, /<RecapCards groupId=\{groupId\}\/>/);
  const boards = readFileSync(new URL('../src/components/home-games/CommunityBoards.jsx', import.meta.url), 'utf8');
  assert.match(boards, /const lines=recapCardLines\(d\.card\)/);
  assert.match(boards, /canvas\.toBlob/);
  assert.doesNotMatch(boards, /\.address\b|location_name/);
});

import { composeExchange, readExchange, exchangeRows, resources } from '../src/lib/home-games/communityExchange.mjs';
import { world, load, mount } from './helpers/home-game-screen.mjs';

const wanted={format:'Omaha Cash',day:'Friday',time:'Evening',pace:'Social'};
const requestBody='Game Request · Omaha Cash · Friday · Evening · Social';
const hand={variant:'Hold’em',hero:'as 10h',opponent:'7d6s',board:'AH2s5d',decision:'Fold Or Call'};

test('exchange posts carry only chosen fields, with no arbitrary metadata or instructions',()=>{
  assert.equal(composeExchange('requests',{...wanted,phone:'5555555555'}),requestBody);
  assert.equal(composeExchange('items',{status:'Lost',item:'Keys',address:'1 Main St'}),'Lost And Found · Lost · Keys');
  assert.equal(composeExchange('items',{status:'Lost',item:'Gate Code 1111'}),null);
  assert.equal(composeExchange('requests',{...wanted,day:'Friday At 1 Main St'}),null);
  assert.equal(readExchange(requestBody+' · Private Text'),null);
  assert.equal(readExchange('Hand Review · Hold’em · https://example.com · Unknown · Preflop · Fold Or Call'),null);
  const rows=exchangeRows([{id:'a',content:requestBody,likes_count:1},{id:'b',content:'Hidden'},
    {id:'c',content:requestBody,likes_count:5},{id:'d',content:requestBody,is_pinned:true}],'requests');
  assert.deepEqual(rows.map(row=>row.post.id),['d','c','a']);
});

test('only legal, distinct cards can become equity calculator inputs',()=>{
  const text=composeExchange('hands',hand);
  assert.equal(text,'Hand Review · Hold’em · As Th · 7d 6s · Ah 2s 5d · Fold Or Call');
  const url=new URL(readExchange(text).calculator,'https://smarter.poker');
  assert.equal(url.pathname,'/hub/training/equity-calculator');
  assert.deepEqual(Object.fromEntries(url.searchParams),{variant:'holdem',hero:'As Th',villain:'7d 6s',board:'Ah 2s 5d'});
  for (const patch of [{board:'2s'},{board:'2s3h4s5d6c7s'},{opponent:'As6s'},{hero:'As As'},{hero:'As Th 1 Main St'},{hero:'2S3S4S'},{variant:'Omaha'}])
    assert.equal(composeExchange('hands',{...hand,...patch}),null);
  const omaha=readExchange(composeExchange('hands',{variant:'Omaha',hero:'As2s3c4d',decision:'Bet Sizing'}));
  assert.equal(omaha.calculator,'/hub/training/equity-calculator?variant=plo4&hero=As%202s%203c%204d');
  assert.ok(resources.every(([,link])=>/^\/hub\/[a-z/-]+$/.test(link)));
});

function memberView({staff=false,posts=[],manage=false,exchangeOnly=false}={}) {
  const data={staff,posts,people:[],upcoming:[],history:[],polls:[]};
  const env=world({server:({args})=>{
    if (args?.p_action==='post') data.posts.push({id:'created',mine:true,author:'Ann',content:args.p_data.body,replies:[]});
    return {status:200,body:args?.p_action?{success:true}:data};
  }});
  const Community=load('src/components/home-games/HomeCommunity.jsx',env).default;
  return mount(Community,{groupId:'room',userId:'ana',manage,exchangeOnly},env).then(view=>({env,view,
    click:label=>view.do(()=>view.button(label).props.onClick())}));
}

test('Commander member board opens on demand, writes through the existing room and rejects repeated own requests',async()=>{
  const {env,view,click}=await memberView({exchangeOnly:true});
  try {
    assert.equal(env.requests.length,0);
    await click('Game Requests, Hands And Lost Items');
    assert.doesNotMatch(view.text(),/Offer To Host|Schedule A Game In Commander/);
    let resets=0;
    const form={elements:Object.fromEntries(Object.entries(wanted).map(([k,value])=>[k,{value}])),reset:()=>resets++};
    const submit=()=>view.do(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:form}));
    await submit();
    const writes=()=>env.requests.filter(r=>r.args?.p_action);
    assert.equal(writes().length,1);
    assert.equal(writes()[0].rpc,'hg_night');
    assert.equal(writes()[0].args.p_group,'room');
    assert.equal(writes()[0].args.p_action,'post');
    assert.equal(writes()[0].args.p_data.body,requestBody);
    assert.equal(resets,1);
    assert.match(view.text(),/Omaha Cash · Friday · Evening · Social/);
    await submit();
    assert.match(view.text(),/Already Here/);
    assert.equal(writes().length,1);
    await click('Interested');
    assert.equal(writes()[1].args.p_action,'like');
    assert.equal(writes()[1].args.p_data.id,'created');
    await click('Remove Post');
    assert.equal(writes().length,2,'removal requires confirmation');
    await click('Cancel');
    env.failing=403;
    await click('Refresh');
    assert.doesNotMatch(view.text(),/Omaha Cash|Hand Review|Toke Tracker/);
  } finally { await view.close(); }
});

test('host responses, tools and lost items stay inside the approved room without exposing additional private fields',async()=>{
  const posts=[{id:'r',author:'Ann',content:requestBody,replies:[]},
    {id:'i',author:'Ben',content:'Lost And Found · Lost · Keys',replies:[{id:'c',content:'1 Main St'}]},
    {id:'h',author:'Cal',content:composeExchange('hands',hand),replies:[]}];
  const {view,env,click}=await memberView({staff:true,manage:true,posts});
  try {
    await click('Game Requests');
    assert.match(view.text(),/Schedule A Game In Commander/);
    await click('Offer To Host');
    const write=env.requests.find(r=>r.args?.p_action);
    assert.equal(write.args.p_action,'comment');
    assert.equal(write.args.p_data.id,'r');
    assert.match(write.args.p_data.body,/Check Upcoming Games/);
    await click('Lost And Found');
    assert.match(view.text(),/Lost · Keys/);
    assert.doesNotMatch(view.text(),/1 Main St|Omaha Cash/);
    await click('Hand Review');
    assert.match(view.text(),/As Th/);
    const links=view.root.findAllByType('a').map(n=>n.props.href);
    assert.ok(links.includes('/hub/video-library?q=Fold%20Or%20Call'));
    assert.ok(links.includes(readExchange(posts[2].content).calculator));
    assert.ok(links.every(link=>!link.includes('room')));
    await env.connect(false);
    assert.equal(view.button('Share Hand').props.disabled,true);
  } finally { await view.close(); }
});

import {memberPosts,locationProblem} from '../src/lib/home-games/memberPrivacy.mjs';
test('legacy board text, poll options, foreign images and private media do not expose home details',()=>{
  const photo='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media/comment-images/id/12_abc.jpeg';
  const input={posts:[{content:'１２３ Main Street',photo,replies:[{content:'41.73322, -87.79221'}]},
    {content:'Oak Lawn',photo:'https://example.org/track.jpg'}],
    polls:[{question:'maps.apple.com/?q=test',options:[{label:'https%3A%2F%2Fmaps.app.goo.gl%2Fexample'}]}]};
  const publicView=memberPosts(input);
  assert.equal(publicView.posts[0].photo,photo);
  assert.equal(publicView.posts[1].photo,null);
  assert.equal(memberPosts({...input,private:true}).posts[0].photo,null);
  assert.doesNotMatch(JSON.stringify(publicView),/Street|41\.73|maps\.|example\.org/);
  assert.equal(input.posts[0].content,'１２３ Main Street');
  assert.equal(locationProblem('Oak Lawn · 7 PM'),null);
});

test('a member cannot post a street address or upload a public photo without consent',async()=>{
  const {env,view,click}=await memberView();
  try {
    await click('Community');
    const form={elements:{body:{value:'123 Main Street'}}};
    const send=()=>view.do(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:form}));
    await send();
    assert.match(view.text(),/Contact The Host Directly/);
    form.elements.body.value='A game update';
    form.elements.photo={files:[{size:1}]};
    await send();
    assert.match(view.text(),/Confirm Permission/);
    assert.equal(env.requests.filter(r=>r.args?.p_action||r.url).length,0);
  } finally {await view.close();}
});

test('member-only pictures close on hide and stale album data cannot be used to write',async()=>{
  const env=world({server:({body})=>({status:200,body:body.action==='read'?{ok:true,jpeg:'abc'}:
    {ok:true,photos:[{id:'photo',caption:'123 Main Street',album:'Friday',remove:true}],anniversaries:[]}})});
  const Album=load('src/components/home-games/PrivateAlbum.jsx',env).default;
  const view=await mount(Album,{groupId:'room'},env);
  const click=label=>view.do(()=>view.button(label).props.onClick());
  try {
    assert.doesNotMatch(view.text(),/Main Street/);
    await click('View Photo');
    assert.equal(view.root.findAllByType('img').length,1);
    await env.hide(true);
    assert.equal(view.root.findAllByType('img').length,0);
    await env.hide(false);
    await env.connect(false);
    await click('Remove Photo');
    await click('Confirm Removal');
    assert.equal(env.requests.filter(r=>r.body?.action==='remove').length,0);
  } finally {await view.close();}
});

test('a friend invite waiting on Messenger cannot use its bearer after the owner changes',async()=>{
  const env=world({server:({url,rpc})=>url?{status:200,body:{success:true,data:{friends:[{id:'ben',display_name:'Ben'}]}}}:
    rpc==='hg_bind_home_invitation'?{status:200,body:{bound:true,group:'room',recipient:'ben'}}:
    {status:200,body:{success:true,conversation_id:'conversation'}}});
  let attempts=0,rejected=false;
  const Invite=load('src/components/home-games/FriendInvitation.jsx',env,{
    authUtils:{getAccessToken:()=> 'same-session',getAuthUserId:()=>env.user},
    pacedSend:{sendPaced:async(_messages,{headers})=>{
      attempts++;
      assert.ok(headers().Authorization);
      env.user='other';
      assert.throws(headers,/Invitation Closed/);
      rejected=true;
      throw Error();
    }},
  }).default;
  const view=await mount(Invite,{groupId:'room',invite:'https://smarter.poker/hub/commander/home-games/join?pass=1#pass=example'},env);
  try {
    await view.do(()=>view.button('Invite A Smarter.Poker Friend').props.onClick());
    await view.do(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{elements:{friend:{value:'ben'}}}}));
    await view.do(()=>view.button('Send Invitation').props.onClick());
    assert.equal(attempts,1);
    assert.equal(rejected,true);
    assert.doesNotMatch(view.text(),/Invitation Sent In Messenger/);
  } finally {await view.close();}
});


test('switching users clears private proof and planner links without restoring stale data on reconnect',async()=>{
  const ticket='11111111-1111-4111-8111-111111111111';
  const code='A'.repeat(32);
  const env=world({server:()=>({status:200,body:{success:true,code,validMs:120000}})});
  const Card=load('src/components/home-games/MembershipCheck.jsx',env,{qrcode:{toDataURL:async()=> 'data:image/png;base64,example'}}).default;
  const player=await mount(Card,{groupId:'group',membershipId:'m1'},env);
  try {
    await player.do(()=>player.button('Show Membership Code').props.onClick());
    assert.match(player.text(),/AAAA AAAA/);
    await player.do(()=>env.signedIn('ana'));
    assert.match(player.text(),/AAAA AAAA/);
    await player.do(()=>env.signedIn('another-account'));
    assert.doesNotMatch(player.text(),/AAAA|Show Membership Code/);
    assert.equal(player.root.findAllByType('img').length,0);
  } finally {await player.close();}

  const host=world();
  const row={staff:true,owner:true,games:[{id:'game'}],messages:[],active:false,links:[],visits:0};
  const Planner=load('src/components/home-games/HomePlanner.jsx',host,{
    HomeGameLineup:{listenToLineup:()=>()=>{}},
    plannerRpc:{planner:async(_group,_game,action)=>action==='invite'?{ticket}:row},
    FriendInvitation:{__esModule:true,default:function RecipientPicker(){return null;}},
  }).default;
  const view=await mount(Planner,{groupId:'room',initialGame:'game'},host);
  const links=()=>view.root.findAll(n=>n.type?.name==='RecipientPicker');
  try {
    await view.do(()=>view.root.find(n=>n.type==='select'&&n.props.name==='hours').parent.parent.props.onSubmit({
      preventDefault(){},currentTarget:{elements:{hours:{value:'1'}}}
    }));
    assert.equal(links().length,1);
    await host.connect(false);
    await view.do(()=>host.signedIn('someone-else'));
    await host.connect(true);
    assert.equal(links().length,0);
    assert.doesNotMatch(view.text(),/Create One-Time Link/);
    assert.match(view.text(),/Account Changed/);
  } finally {await view.close();}
});

test('approval alone cannot override a ban or a roster-only membership',async()=>{
  const {checkMembership}=await import('../src/lib/home-games/membershipProof.server.mjs');
  const member={group_id:'g',id:'m',user_id:'player',status:'approved',joined_at:'2026-01-01'};
  const admin={group_id:'g',id:'a',user_id:'staff',status:'approved',role:'admin'};
  for(const row of [member,admin])Object.assign(row,{banned_at:null,is_roster_only:false});
  const db={from(name){
    let rows=name==='commander_home_groups'?[{id:'g',owner_id:'owner',is_active:true}]:[member,admin];
    return {select(){return this;},is(k,v){return this.eq(k,v);},eq(k,v){rows=rows.filter(r=>r[k]===v);return this;},async maybeSingle(){return {data:rows[0]}}};
  }};
  const check=(actor,code)=>checkMembership(db,actor,'g','m',code,'fixture',db);
  const issued=await check('player');
  assert.ok((await check('staff',issued.code)).membershipId);
  for(const [key,value] of [['banned_at','2026-12-20'],['is_roster_only',true]]){
    admin[key]=value;
    assert.equal(await check('staff',issued.code),null);
    admin[key]=key==='banned_at'?null:false;
    member[key]=value;
    assert.equal(await check('player'),null);
    assert.equal(await check('owner',issued.code),null);
    member[key]=key==='banned_at'?null:false;
  }
});

test('an unknown roster scan clears the previous code instead of verifying another player',async()=>{
  const env=world();
  const Screen=load('src/components/home-games/MembershipCheck.jsx',env).default;
  const host=await mount(Screen,{groupId:'room',members:[
    {id:'m1',user_id:'ana',status:'approved'},
    {id:'m2',user_id:'ben',status:'approved',banned_at:'2026-12-01'},
  ]},env);
  try {
    const picker=host.root.findByType('select');
    assert.equal(picker.findAllByType('option').length,2);
    await host.do(()=>picker.props.onChange({target:{value:'m1'}}));
    const enter=value=>host.do(()=>host.root.findByType('input').props.onChange({target:{value}}));
    await enter('A'.repeat(32));
    await enter('11111111-1111-4111-8111-111111111111:'+'B'.repeat(32));
    assert.equal(host.root.findByType('input').props.value,'');
    assert.equal(host.button('Verify Membership').props.disabled,true);
    assert.match(host.text(),/Membership Not Confirmed/);
    assert.equal(env.requests.length,0);
  } finally {await host.close();}
});
test('a private link remains hidden until the intended recipient and room are both confirmed',async()=>{
  let room='wrong';
  const env=world({server:({url,rpc})=>url?{status:200,body:{success:true,data:{friends:[{id:'ben',display_name:'Ben'}]}}}:
    rpc==='hg_bind_home_invitation'?{status:200,body:{bound:true,group:room,recipient:'ben'}}:
    {status:200,body:{success:true,conversation_id:'conversation'}}});

  const Invite=load('src/components/home-games/FriendInvitation.jsx',env,{
    authUtils:{getAccessToken:()=> 'same-session',getAuthUserId:()=>env.user},
  }).default;
  const view=await mount(Invite,{groupId:'room',invite:'https://smarter.poker/hub/commander/home-games/join?pass=1#pass=example'},env);
  try {
    await view.do(()=>view.button('Invite A Smarter.Poker Friend').props.onClick());
    await view.do(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{elements:{friend:{value:'ben'}}}}));
    const links=()=>view.root.findAll(n=>n.props['aria-label']==='Private Invitation');
    await view.do(()=>view.button('Prepare Private Link').props.onClick());
    assert.equal(links().length,0);
    room='room';
    await view.do(()=>view.root.findByType('form').props.onSubmit({preventDefault(){},currentTarget:{elements:{friend:{value:'ben'}}}}));
    await view.do(()=>view.button('Prepare Private Link').props.onClick());
    assert.match(links()[0].props.value,/#pass=example$/);
  } finally {await view.close();}
});
