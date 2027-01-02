import * as arena from '../src/lib/rewards/arenaRewards.mjs';
import * as firstStops from '../src/lib/firstStops.mjs';
import * as decemberSignupChips from '../src/lib/decemberSignupChips.mjs';
import * as phoneVerification from '../src/lib/phoneVerification.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { savePendingPhoneVerification, readPendingPhoneVerification, clearPendingPhoneVerification, PHONE_CODE_WINDOW_MS } from '../src/lib/pendingPhoneVerification.mjs';

test('SMS entry survives remount for ten minutes, is account scoped, and stores no code', () => {
    const entries = new Map();
    const storage = { getItem: k => entries.get(k), setItem: (k,v) => entries.set(k,v), removeItem: k => entries.delete(k) };
    const sent = 1000000;
    savePendingPhoneVerification(storage, 'one', '2025550123', sent);
    assert.deepEqual(readPendingPhoneVerification(storage, 'one', sent + 599999), {phone:'2025550123', sentAt:sent, expiresAt:sent + PHONE_CODE_WINDOW_MS});
    assert.equal(readPendingPhoneVerification(storage, 'two', sent + 1000), null);
    assert.deepEqual(Object.keys(JSON.parse([...entries.values()][0])).sort(), ['expiresAt','phone','sentAt']);
    assert.equal(readPendingPhoneVerification(storage, 'one', sent + 600000), null);
    assert.equal(entries.size, 0);
    savePendingPhoneVerification(storage, 'one', '2025550123', sent);
    clearPendingPhoneVerification(storage, 'one');
    assert.equal(readPendingPhoneVerification(storage, 'one', sent + 1000), null);
});

test('malformed, future and extended challenge records cannot restore entry', () => {
    for (const pending of ['not-json', JSON.stringify({phone:'short',sentAt:100,expiresAt:600100}), JSON.stringify({phone:'2025550123',sentAt:200,expiresAt:600200}), JSON.stringify({phone:'2025550123',sentAt:100,expiresAt:999999})]) {
        const storage = {getItem:()=>pending,removeItem:()=>{}};
        assert.equal(readPendingPhoneVerification(storage, 'one', 150), null);
    }
});

test('mounted verification page restores the code field after reload without sending another SMS', async () => {
    const require = createRequire(import.meta.url);
    const React = require('react'), ts = require('typescript');
    const { create, act } = require('react-test-renderer');
    const entries = new Map(), sends = [], returns = [];
    const storage = { getItem:k=>entries.get(k), setItem:(k,v)=>entries.set(k,v), removeItem:k=>entries.delete(k) };
    let now = Date.now();
    const mod = {exports:{}};
    const compiled = ts.transpileModule(readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url),'utf8'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS},
    }).outputText;
    vm.runInNewContext(compiled, {
        exports:mod.exports,module:mod,console,sessionStorage:storage,
        Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } },
        setTimeout:()=>1,clearTimeout:()=>{},URLSearchParams,window:{location:{search:'?choice=phone&from=rewards&extra=other',replace:()=>{}}},
        require:name=>{
            if(name==='react'||name==='react/jsx-runtime')return require(name);
            if(name==='next/router')return {useRouter:()=>({query:{},isReady:false,replace:()=>{}})};
            if(name.endsWith('/VerificationConsole'))return {default:props=>React.createElement('div',{id:'console',...props})};
            // 2026-12-14: these mounts name the phone-only pick (?choice=phone), so
            // the page opens on the console rather than the pick-one welcome.
            if(name.endsWith('/VerifyWelcomeChoice'))return {default:props=>React.createElement('div',{id:'choice',...props})};
            if(name.endsWith('/firstStops.mjs'))return firstStops;
            if(name.endsWith('/ChipsLanded'))return {default:()=>null,useFirstGame:()=>null};
            if(name.endsWith('/FirstSignInOpening'))return {useFirstSignInOpening:()=>({openingSettled:true,OpeningComponent:null})};
            if(name.endsWith('/useVipIntroOffer'))return {useVipIntroPrompt:()=>({state:'regular',copy:null,accountId:null,phoneOffer:null})};
            if(name.endsWith('/SEOHead'))return {default:()=>null};
            if(name.endsWith('/authUtils'))return {useRequireAuth:path=>{returns.push(path);return {user:{id:'test-player'},checking:false};},getAccessToken:()=>'',authedFetch:async(...args)=>{sends.push(args);return {ok:true,json:async()=>({success:true})};}};
            if(name.endsWith('/supabase'))return {supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{phone_verified:false}})})})}),auth:{updateUser:async()=>({})}}};
            if(name.endsWith('/clubInvite'))return {safeClubArenaPath:()=>null,fetchPendingJoinPath:async()=>null};
            if(name.endsWith('/phoneWelcome'))return {shouldOfferPhoneWelcome:()=>true};
            if(name.endsWith('/phoneVerification.mjs'))return phoneVerification;
            if(name.endsWith('/decemberSignupChips.mjs'))return decemberSignupChips;
            if(name.endsWith('/pendingPhoneVerification.mjs'))return {
                savePendingPhoneVerification:(s,u,p)=>savePendingPhoneVerification(s,u,p,now),
                readPendingPhoneVerification:(s,u)=>readPendingPhoneVerification(s,u,now),clearPendingPhoneVerification,
            };
            return {};
        },
    });
    let tree;
    const mount=async()=>{await act(async()=>{tree=create(React.createElement(mod.exports.default));});};
    const props=()=>tree.root.findByProps({id:'console'}).props;
    await mount();
    assert.equal(returns[0],'/hub/verify-phone?choice=phone&from=rewards','a cold signed-out visit preserves just the allowed query');
    await act(async()=>props().onPhoneChange({target:{value:'2025550123'}}));
    await act(async()=>props().sendCode());
    assert.equal(props().stage,'code');
    assert.equal(sends.length,1);
    await act(async()=>tree.unmount());
    now+=599999;
    await mount();
    assert.equal(props().stage,'code');
    assert.equal(props().phone,'2025550123');
    assert.equal(props().cooldown,0);
    assert.equal(sends.length,1,'restoration must not send or invalidate a code');
    await act(async()=>props().skip());
    await act(async()=>tree.unmount());
    await mount();
    assert.equal(props().stage,'phone','explicit Skip clears pending verification');
    await act(async()=>tree.unmount());
});


const playerRewards = {
    user_id: 'test-player', club_id: '00000000-0000-0000-0000-000000000003',
    phone_verified: true, phone_eligible: false, phone_reward_paid: true,
    free_spin_used: false, free_spin_available: true, wheel_available: true,
    first_hand: false, first_freeroll: false, diamond_balance: 725, reminders_enabled: true,
};
const wheel = '/hub/club-arena/clubs/' + playerRewards.club_id + '/wheel';

test('new player rewards require the signed-in snapshot and validate the club before linking', async () => {
    const read = (overrides = {}) => arena.readArenaRewards({
        rpc: async (...args) => {
            assert.deepEqual(args, ['fn_my_arena_rewards']);
            return { data: { ...playerRewards, ...overrides } };
        },
    }, 'test-player');
    assert.deepEqual(await read(), playerRewards);
    for (const bad of [{ user_id:'other' }, { diamond_balance:null }, { wheel_available:1 }, { club_id:'../other' }]) {
        await assert.rejects(read(bad), /confirm your rewards/);
    }
    const [account, phone, spin, hand, game] = arena.arenaSteps(playerRewards);
    assert.ok(account.done && phone.done && !hand.done && !game.done);
    assert.equal(phone.href, null);
    assert.equal(spin.href, wheel);
    assert.equal(spin.action, 'Play Free Spin');
    const eligible = { ...playerRewards, phone_verified:false, phone_reward_paid:false, phone_eligible:true };
    assert.equal(arena.arenaSteps(eligible)[1].href, '/hub/verify-phone?choice=phone&from=rewards');
    assert.equal(arena.arenaSteps({ ...eligible, phone_reward_paid:true })[1].href, null);
    const spent = arena.arenaSteps({ ...playerRewards, free_spin_used:true })[2];
    assert.ok(spent.done && spent.action === 'View Spins');
    const welcomeOnly = { ...playerRewards, wheel_available:false };
    assert.equal(arena.arenaSteps(welcomeOnly)[2].href, wheel);
    assert.equal(arena.arenaSteps(welcomeOnly)[2].action, 'Play Free Spin');
    assert.equal(arena.afterPhoneReward(welcomeOnly, null, 'phone', true, 0), wheel);
    assert.equal(arena.arenaSteps({ ...welcomeOnly, free_spin_available:false })[2].href, null);
    assert.equal(arena.arenaSteps({ ...welcomeOnly, free_spin_used:true })[2].href, null);
    assert.equal(arena.arenaSteps({ ...playerRewards, club_id:null })[2].action, 'Find A Club');
    assert.equal(arena.afterPhoneReward(playerRewards, '/hub/club-arena/', 'phone', true, 0), wheel);
    for (const args of [[null, 'vip', true, 0], ['/tools/odds', 'phone', true, 0],
        [null, 'phone', false, 0], [null, 'phone', true, 25]]) {
        assert.equal(arena.afterPhoneReward(playerRewards, ...args), null);
    }
});

test('successful verification shows one confirmation for exactly two seconds then opens the hub, wheel or invited club', async () => {
    const require = createRequire(import.meta.url);
    const React = require('react'), ts = require('typescript');
    const { create, act } = require('react-test-renderer');
    const compiled = ts.transpileModule(readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url),'utf8'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS},
    }).outputText;
    for (const [destination, verified, paid] of [[null,false,false], [null,false,true],
        ['/hub/club-arena/invite/shark-club?ref=1',false,true], [null,true], ['/hub/club-arena/invite/shark-club?ref=1',true]]) {
        const timers = new Map(), navigations = []; let serial = 0;
        const router = {query:destination ? {choice:'phone',next:destination} : {choice:'phone'},replace:path=>navigations.push(path)};
        const mod = {exports:{}};
        vm.runInNewContext(compiled, {
            exports:mod.exports,module:mod,console,sessionStorage:{getItem:()=>null,removeItem:()=>{},setItem:()=>{}},
            localStorage:{setItem:()=>{}},Event:class {},CustomEvent:class {},
            setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
            window:{location:{replace:path=>navigations.push(path)},dispatchEvent:()=>{}},
            require:name=>{
                if(name==='react'||name==='react/jsx-runtime')return require(name);
                if(name==='next/router')return {useRouter:()=>router};
                if(name.endsWith('/VerificationConsole'))return {default:props=>React.createElement('div',{id:'console',...props})};
            // 2026-12-14: these mounts name the phone-only pick (?choice=phone), so
            // the page opens on the console rather than the pick-one welcome.
            if(name.endsWith('/VerifyWelcomeChoice'))return {default:props=>React.createElement('div',{id:'choice',...props})};
            if(name.endsWith('/firstStops.mjs'))return firstStops;
            if(name.endsWith('/ChipsLanded'))return {default:()=>null,useFirstGame:()=>null};
            if(name.endsWith('/FirstSignInOpening'))return {useFirstSignInOpening:()=>({openingSettled:true,OpeningComponent:null})};
            if(name.endsWith('/useVipIntroOffer'))return {useVipIntroPrompt:()=>({state:'regular',copy:null,accountId:null,phoneOffer:null})};
                if(name.endsWith('/SEOHead'))return {default:()=>null};
                if(name.endsWith('/authUtils'))return {useRequireAuth:()=>({user:{id:'test-player'},checking:false}),getAccessToken:()=>'',authedFetch:async()=>({ok:true,status:200,json:async()=>({success:true,vipGranted:true,vipDays:30,welcomeDiamonds:500,diamondsAwarded:25,packageStatus:paid?'granted':undefined})})};
                if(name.endsWith('/arenaRewards.mjs'))return arena;
                if(name.endsWith('/supabase'))return {supabase:{
                    rpc:async()=>({data:playerRewards}),
                    from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{phone_verified:verified}})})})}),
                }};
                if(name.endsWith('/clubInvite'))return {safeClubArenaPath:path=>path||null,fetchPendingJoinPath:async()=>null};
                if(name.endsWith('/phoneWelcome'))return {shouldOfferPhoneWelcome:()=>true};
                if(name.endsWith('/phoneVerification.mjs'))return phoneVerification;
            if(name.endsWith('/decemberSignupChips.mjs'))return decemberSignupChips;
            if(name.endsWith('/pendingPhoneVerification.mjs'))return {readPendingPhoneVerification:()=>null,clearPendingPhoneVerification:()=>{}};
                if(name.endsWith('/EventBus'))return {busEmit:{diamondsEarned:()=>{}}};
                return {};
            },
        });
        let tree;
        await act(async()=>{tree=create(React.createElement(mod.exports.default));});
        if (verified) {
            assert.deepEqual(navigations,[destination||'/hub'],'an already verified account continues without another success form');
            await act(async()=>tree.unmount());
            continue;
        }
        const props=()=>tree.root.findByProps({id:'console'}).props;
        await act(async()=>props().onPhoneChange({target:{value:'2025550123'}}));
        await act(async()=>props().onCodeChange({target:{value:'1234'}}));
        await act(async()=>props().verifyCode());
        assert.equal(props().stage,'done');
        assert.equal(props().welcomeDiamonds,500);
        assert.equal(props().bonusDiamonds,25);
        assert.deepEqual(navigations,[],'success must remain visible before its timer fires');
        const confirmation=[...timers.values()].filter(t=>t.ms===2000);
        assert.equal(confirmation.length,1,'one two-second timer for both destinations');
        await act(async()=>confirmation[0].fn());
        assert.deepEqual(navigations,[destination || (paid ? wheel : '/hub')]);
        if (paid) assert.equal(props().balance,725,'post-credit balance comes from the wallet');
        await act(async()=>tree.unmount());
        assert.equal(timers.size,0,'unmount cancels navigation');
    }
});

test('rewards menu opens a refreshable signed-in checklist with confirmed, account-scoped settings', async () => {
    const require = createRequire(import.meta.url);
    const React = require('react'), ts = require('typescript');
    const { create, act } = require('react-test-renderer');
    const src = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    assert.match(src('src/config/hamburgerMenus.js'), /navigation\('New Player Rewards', '\/hub\/new-player-rewards'/);
    assert.match(src('pages/hub/new-player-rewards.js'), /<StoreImageHeader [^>]*help=\{arenaRewardsHelp\}/);
    assert.equal(arena.arenaRewardsHelp.faqs.length, 2);
    assert.ok(arena.arenaRewardsHelp.faqs.every(({ question, answer }) => question && answer));
    const code = ts.transpileModule(src('pages/hub/new-player-rewards.js'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS},
    }).outputText;
    let current = 'test-player', refuse = false;
    const snapshot = { ...playerRewards, locale:'en', locale_set:true, timezone:'UTC' };
    const writes = [];
    const client = { rpc:async (fn,args) => {
        if (fn === 'fn_my_arena_rewards') return {data:{ ...snapshot }};
        writes.push([fn,args]);
        if (refuse) return {error:{}};
        if (fn === 'fn_set_my_arena_reminders') return {data:args.p_enabled};
        return {data:true};
    }};
    const events = {};
    const target = {addEventListener:(key,fn)=>events[key]=fn, removeEventListener:key=>delete events[key]};
    const exports = {};
    vm.runInNewContext(code, {
        exports, console, document:target, window:target, navigator:{language:'fr-FR'},
        require:name=>{
            if (name === 'react' || name === 'react/jsx-runtime') return require(name);
            if (name === 'lucide-react') return require(name);
            if (name.endsWith('/supabase')) return {supabase:client};
            if (name.endsWith('/authUtils')) return {useRequireAuth:()=>({user:{id:'test-player'},checking:false}),getAuthUserId:()=>current};
            if (name.endsWith('/arenaRewards.mjs')) return arena;
            return {default:name.endsWith('.css')?{}:'div'};
        },
    });
    let tree;
    await act(async()=>{ tree = create(React.createElement(exports.default)); });
    const toggle = () => tree.root.findByProps({'aria-label':'New Player Reminders'});
    assert.ok(toggle().props['aria-pressed']);
    assert.equal(writes.length,0,'a saved language wins over browser defaults');
    assert.equal(tree.root.findByProps({href:wheel}).type,'a');
    refuse=true;
    await act(async()=>toggle().props.onClick());
    assert.ok(toggle().props['aria-pressed'],'a refused write must not flip the switch');
    refuse=false;
    await act(async()=>toggle().props.onClick());
    assert.equal(toggle().props['aria-pressed'],false);
    assert.equal(writes[1][0],'fn_set_my_arena_reminders');
    assert.equal(writes[1][1].p_enabled,false);
    await act(async()=>tree.root.findByType('select').props.onChange({target:{value:'pt'}}));
    assert.equal(writes[2][0],'fn_set_my_arena_locale');
    assert.equal(writes[2][1].p_locale,'pt');
    assert.equal(writes[2][1].p_timezone,'UTC');
    current='another';
    await act(async()=>toggle().props.onClick());
    assert.equal(writes.length,3,'switching accounts never edits the new player');
    snapshot.user_id=current;
    await act(async()=>events.pageshow({persisted:true}));
    assert.equal(tree.root.findAllByProps({href:wheel}).length,0);
    assert.ok(tree.root.findByProps({role:'alert'}));
    await act(async()=>tree.unmount());
    assert.deepEqual(events,{});
});
