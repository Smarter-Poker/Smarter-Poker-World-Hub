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
    const entries = new Map(), sends = [];
    const storage = { getItem:k=>entries.get(k), setItem:(k,v)=>entries.set(k,v), removeItem:k=>entries.delete(k) };
    let now = Date.now();
    const mod = {exports:{}};
    const compiled = ts.transpileModule(readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url),'utf8'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS},
    }).outputText;
    vm.runInNewContext(compiled, {
        exports:mod.exports,module:mod,console,sessionStorage:storage,
        Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } },
        setTimeout:()=>1,clearTimeout:()=>{},window:{location:{replace:()=>{}}},
        require:name=>{
            if(name==='react'||name==='react/jsx-runtime')return require(name);
            if(name==='next/router')return {useRouter:()=>({query:{choice:'phone'},replace:()=>{}})};
            if(name.endsWith('/VerificationConsole'))return {default:props=>React.createElement('div',{id:'console',...props})};
            // 2026-12-14: these mounts name the phone-only pick (?choice=phone), so
            // the page opens on the console rather than the pick-one welcome.
            if(name.endsWith('/VerifyWelcomeChoice'))return {default:props=>React.createElement('div',{id:'choice',...props})};
            if(name.endsWith('/useVipIntroOffer'))return {useVipIntroPrompt:()=>({state:'regular',copy:null,accountId:null,phoneOffer:null})};
            if(name.endsWith('/SEOHead'))return {default:()=>null};
            if(name.endsWith('/authUtils'))return {useRequireAuth:()=>({user:{id:'test-player'},checking:false}),getAccessToken:()=>'',authedFetch:async(...args)=>{sends.push(args);return {ok:true,json:async()=>({success:true})};}};
            if(name.endsWith('/supabase'))return {supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{phone_verified:false}})})})}),auth:{updateUser:async()=>({})}}};
            if(name.endsWith('/clubInvite'))return {safeClubArenaPath:()=>null,fetchPendingJoinPath:async()=>null};
            if(name.endsWith('/phoneWelcome'))return {shouldOfferPhoneWelcome:()=>true};
            if(name.endsWith('/phoneVerification.mjs'))return phoneVerification;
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


test('successful verification shows one confirmation for exactly two seconds then opens the hub or invited club', async () => {
    const require = createRequire(import.meta.url);
    const React = require('react'), ts = require('typescript');
    const { create, act } = require('react-test-renderer');
    const compiled = ts.transpileModule(readFileSync(new URL('../pages/hub/verify-phone.js', import.meta.url),'utf8'), {
        compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS},
    }).outputText;
    for (const [destination, verified] of [[null,false], ['/hub/club-arena/invite/shark-club?ref=1',false], [null,true], ['/hub/club-arena/invite/shark-club?ref=1',true]]) {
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
            if(name.endsWith('/useVipIntroOffer'))return {useVipIntroPrompt:()=>({state:'regular',copy:null,accountId:null,phoneOffer:null})};
                if(name.endsWith('/SEOHead'))return {default:()=>null};
                if(name.endsWith('/authUtils'))return {useRequireAuth:()=>({user:{id:'test-player'},checking:false}),getAccessToken:()=>'',authedFetch:async()=>({ok:true,status:200,json:async()=>({success:true,vipGranted:true,vipDays:30,welcomeDiamonds:500,diamondsAwarded:25})})};
                if(name.endsWith('/supabase'))return {supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{phone_verified:verified}})})})})}};
                if(name.endsWith('/clubInvite'))return {safeClubArenaPath:path=>path||null,fetchPendingJoinPath:async()=>null};
                if(name.endsWith('/phoneWelcome'))return {shouldOfferPhoneWelcome:()=>true};
                if(name.endsWith('/phoneVerification.mjs'))return phoneVerification;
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
        assert.deepEqual(navigations,[destination||'/hub']);
        await act(async()=>tree.unmount());
        assert.equal(timers.size,0,'unmount cancels navigation');
    }
});
