import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as prefs from '../src/lib/push/push-prefs.js';
import * as gate from '../src/lib/push/push-gate.js';
import * as digest from '../src/lib/push/push-digest.mjs';
import { deliverClubJoinEmails } from '../src/lib/push/clubJoinEmail.mjs';
import { buildWebPushPayload } from '../src/lib/push/web-push.js';
import { buildFcmMessage } from '../src/lib/push/fcm.js';
import { formatNotificationDisplayText } from '../src/lib/notifications/operationalCopy.mjs';
import { sendJoinAlerts } from '../src/lib/push/joinDeviceDelivery.mjs';
import { loadNotificationPushFacts } from '../src/lib/notifications/turnedOff.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const recipient = id(50);

// Execute actual routes with only their external dependencies substituted.
function handler(path, dependencies, entry = 'handler') {
    const source = read(path).replace(/^import[^\n]+;\s*$/gm, '')
        .replace(/^export default withCronHealth[^\n]+;\s*$/gm, '')
        .replace(/^export default /gm, '').replace(/^export /gm, '');
    delete dependencies.default;
    return new Function(...Object.keys(dependencies), source + '\nreturn ' + entry + ';')(...Object.values(dependencies));
}
const response = () => ({ setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; } });

test('authenticated preferences default to email off and require a matching database acknowledgement', async () => {
    const calls = [];
    const db = {
        from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null }) }),
        rpc: async (name, args) => {
            calls.push([name, args]);
            return { data: { email: true } };
        },
    };
    const route = handler('pages/api/notifications/push-types.js', {
        ...prefs, createClient: () => db, applyRateLimit: () => true,
        getServerUserWithFallback: async req => ({ user: req.signedIn ? { id: recipient } : null }),
    });
    const request = async (body, signedIn = true) => {
        const res = response();
        await route({ method: body ? 'PATCH' : 'GET', body, signedIn }, res);
        return res;
    };
    assert.equal((await request(null, false)).code, 401);
    assert.deepEqual((await request()).body.joinChannels, { feed: true, sound: true, push: true, email: false });
    for (const body of [{ joinChannel: 'email', enabled: 'true' }, { joinChannel: 'sms', enabled: true },
        { joinChannel: 'email', enabled: true, userId: id(51) }]) {
        assert.equal((await request(body)).code, 400);
    }
    assert.equal(calls.length, 0);
    assert.equal((await request({ joinChannel: 'email', enabled: true })).body.joinChannels.email, true);
    assert.deepEqual(calls[0], ['set_club_join_channel', { p_user_id: recipient, p_channel: 'email', p_enabled: true }]);
    assert.equal((await request({ joinChannel: 'push', enabled: false })).code, 503);
});

test('email retries use the immutable receipt key, never echo private fields or report an unconfirmed send', async () => {
    const mail = [], outcomes = [];
    const db = { rpc: async (name, args) => {
        if (name === 'claim_join_delivery_mail') return { data: [
            { notification_id: id(1), address: 'a@example.test', claim: id(4), body: 'PRIVATE' },
        ] };
        assert.equal(name, 'finish_club_join_email');
        outcomes.push(args);
        return { data: outcomes.length > 2 };
    } };
    const send = async args => {
        mail.push(args);
        if (mail.length === 1) throw new Error('timeout');
        return { ok: true, id: 'accepted' };
    };
    for (const sent of [0, 0, 1]) assert.equal((await deliverClubJoinEmails(db, send)).sent, sent);
    assert.equal(outcomes[0].p_provider_id, null);
    assert.equal(outcomes[1].p_provider_id, 'accepted');
    assert.deepEqual([...new Set(mail.map(x => x.idempotencyKey))], ['club-join/' + id(1)]);
    assert.doesNotMatch(JSON.stringify(mail), /PRIVATE/);
});

async function dispatch({ count = 1, channels = {}, mute = false, fail = false, dismissed = false, fast = false, devices, notice = {}, read = false, age = 0, access = true } = {}) {
    const rows = Array.from({ length: count }, (_, i) => ({
        id: id(i), event: i % 2 ? 'member_joined' : 'club_invite_joined', related_entity_id: id(i),
        recipient_user_id: recipient, title: 'PRIVATE', body: 'PRIVATE', status: 'processing', claimed_at: 'now',
        created_at: new Date(Date.now() - age - i * 1000).toISOString(), attempts: 1,
    }));
    const tables = {
        push_outbox: rows, push_dispatch_runs: [{ id: 'run' }],
        notifications: rows.map(r => ({ id: r.id, type: r.event, user_id: recipient, read,
            data: { join_delivery: true, join_dismissed: dismissed, in_app_disabled: channels.feed === false, ...notice } })),
        notification_preferences: [{ user_id: recipient, mute_all: mute, preferences: { club_join: channels } }],
        user_notification_preferences: [], push_subscriptions: (devices || ['first']).map((device,i) => ({
            id: id(40+i), user_id: recipient, is_active: true, device_id: device, rotation_revision: '1', endpoint: 'sub-' + i,
            created_at: new Date(i*1000).toISOString(),
        })),
    };
    let bannerClaimed = false;
    const db = {
        rpc: async (name,args) => {
            if (name === 'reserve_join_push') {
                assert.equal(args.p_route,fast?'immediate':'scheduled');
                // The actual transactional burst and device decisions run in
                // club-join-channels-postgres.test.mjs.
                if (bannerClaimed) return {data:{reason:'join_burst'}};
                bannerClaimed=true;
                const single=channels.singleDevice??!Object.hasOwn(channels,'primaryDevice');
                const ids=args.p_candidates.map(c=>c.id);
                return {data:{single,ids:single?ids.slice(0,1):ids,primary:channels.primaryDevice}};
            }
            if (name === 'finish_join_push') return {data:true};
            if (name === 'club_join_alert_eligible') return access === null ? { error: 'unknown' } : { data: access ?
                rows.map(row => ({ notification_id: row.id, recipient_user_id: recipient, push_allowed: true })) : [] };
            if (fast) throw new Error('non-join RPC on immediate path');
            return { data: name === 'claim_push_outbox_batch' ? rows : { ok: true } };
        },
        from(name) {
            let list = tables[name];
            let patch;
            const q = {
                insert: () => q, select: () => q, update(value) { patch = value; return q; }, limit: () => q,
                eq(k, v) { list = list.filter(row => row[k] === v); return q; },
                in(k, v) { list = list.filter(row => v.includes(row[k])); return q; },
                maybeSingle: async () => ({ data: list[0] }),
                then(resolve) {
                    if (fail && name === 'notification_preferences') return resolve({ error: { message: 'failed' } });
                    if (patch) for (const item of list) Object.assign(item, patch);
                    return resolve({ data: list });
                },
            };
            return q;
        },
    };
    const sent = [];
    const noop = async () => ({ sent: 0, unconfirmed: 0 });
    const route = handler('pages/api/cron/push-dispatch.js', {
        ...gate, ...digest, loadNotificationPushFacts, sendJoinAlerts,
        createClient: () => db, validateCronAuth: () => true, deliverClubJoinEmails: noop,
        deliverHomeGameAlertEmails: noop, deliverWeeklyRakebackEmails: noop,
        sweepSavedSearchAlerts: noop, sendHostNotices: noop, remindSavedGames: noop, askAfterGames: noop, tellNewGames: noop, tellPokerWeek: noop, publicImports: noop,
        dispatchSatelliteAwardMessages: noop, dispatchNoticeSmsBackups: noop, isPushConfigured: () => true,
        routeOperationalPushRows: async () => ({ remaining: rows, routed: 0, pending: 0 }),
        isAccountingPush: () => false, isTournamentReminder: () => false, mayDeliverNotification: () => true,
        SUBSCRIPTION_COLUMNS: 'id', isReceiptEvent: () => false, withDeviceReceipt: p => p,
        formatNotificationDisplayText,
        notePushAccepted: async () => false, sendPush: async (_, p, options) => { sent.push({ ...p, ttl: options?.ttl }); return { ok: true }; },
    }, fast ? 'dispatchClaimedJoins' : 'handler');
    const res = response();
    if (fast) res.body = await route(db, rows);
    else await route({}, res);
    return { sent, rows, res };
}

test('real dispatcher honors independent feed, phone, sound, dismissal, retry and burst decisions', async () => {
    const batch = await dispatch({ count: 5, channels: { feed: false, sound: false } });
    assert.equal(batch.res.code, 200);
    assert.equal(batch.res.body.digested, 0);
    assert.equal(batch.rows.filter(row=>row.failure_reason==='join_burst' && row.status==='skipped').length,4);
    assert.equal(batch.rows.filter(row=>row.status==='sent').length,1);
    assert.equal(batch.sent.length, 1);
    assert.equal(batch.sent[0].silent, true);
    assert.equal(batch.sent[0].url, '/hub/club-arena/');
    assert.doesNotMatch(JSON.stringify(batch.sent), /PRIVATE/);
    for (const opts of [{ mute: true }, { channels: { push: false } }, { dismissed: true }]) {
        const blocked = await dispatch(opts);
        assert.equal(blocked.rows[0].status, 'skipped');
        assert.equal(blocked.sent.length, 0);
    }
    const refused = await dispatch({ fail: true });
    assert.equal(refused.res.code, 503);
    assert.equal(refused.rows[0].status, 'pending');
    assert.equal(refused.sent.length, 0);
    assert.equal((await dispatch()).sent.length, 1);
});

test('fast and scheduled sends enforce membership, cross-device reads, quiet favorites and expiry', async () => {
    for (const fast of [false,true]) {
        for (const options of [
            { read: true }, { age: 301000 }, { age: 180000 }, { age: 60000 }, { access: false }, { notice: { join_was_dismissed: true } },
            { notice: { recovered: true } }, { channels: { favoritesOnly: true } },
            { notice: { club_id: 'club' }, channels: { clubs: { club: { push: false } } } },
            { notice: { recipient_role: 'agent' }, channels: { events: { agent: { push: false } } } },
            { channels: { mutedUntil: Date.now() + 60000 } },
        ]) {
            const result = await dispatch({ fast, ...options });
            assert.equal(result.sent.length, 0, JSON.stringify(options));
            assert.equal(result.rows[0].status, 'skipped');
        }
        const delayed = await dispatch({ fast, age: 45000 });
        assert.equal(delayed.sent.length,1);
        assert.ok(delayed.sent[0].ttl > 0 && delayed.sent[0].ttl <= 15);
        assert.equal(delayed.sent[0].data.expiresAt, Date.parse(delayed.rows[0].created_at) + 60000);
        const unknown = await dispatch({ fast, access: null });
        assert.equal(unknown.rows[0].status,'pending');
        assert.equal(unknown.sent.length,0);
        const result = await dispatch({ fast, read: true, notice: { referee_id: 'player' },
            devices: ['phone','tablet','phone'], channels: { feed: false, primaryDevice: 'phone',
                favoritesOnly: true, players: { player: true }, mutedUntil: Date.now() - 1 } });
        assert.equal(result.res.body.ok, true);
        assert.deepEqual(result.sent.map(p => p.silent), [false,true]);
        assert.ok(result.sent[0].data.expiresAt > Date.now());
    }
});

const raw = { title: 'PRIVATE', body: 'PRIVATE', image: '/PRIVATE', tag: 'PRIVATE', url: '/PRIVATE', silent: true,
    data: { event: 'member_joined', outboxId: id(1), risk: 'PRIVATE', confirmedJoin: true, invite: 'PRIVATE' } };

test('native and browser payloads exclude private content and disable sound and vibration', () => {
    const web = buildWebPushPayload(raw);
    const native = buildFcmMessage('test', raw).message;
    assert.doesNotMatch(JSON.stringify([web, native]), /PRIVATE/);
    assert.equal(native.apns.payload.aps.sound, undefined);
    assert.equal(native.android.notification.default_sound, false);
    assert.equal(native.android.notification.tag, web.tag);
    assert.equal(web.silent, true);
    assert.equal(web.vibrate, undefined);
    assert.equal(web.renotify, false);
});

test('two real worker scopes share a display receipt, suppress retries, and leave foreground audio to the app', async () => {
    let state, lock = Promise.resolve();
    const displayed = [], windows = [];
    function worker(path) {
        const listeners = {};
        const self = {
            location: { origin: 'https://smarter.poker' },
            navigator: { locks: { request: (_, show) => (lock = lock.then(show)) } },
            addEventListener: (k, f) => { listeners[k] = f; },
            caches: { open: async () => ({ match: async () => state?.clone(), put: async (_, r) => { state = r; } }) },
            registration: { showNotification: async (title, options) => displayed.push({ title, options }),
                getNotifications: async () => [], pushManager: { getSubscription: async () => null } },
            clients: { matchAll: async () => windows },
        };
        vm.runInNewContext(read(path), { self, Response, URL, console });
        return payload => new Promise(resolve => listeners.push({ data: { json: () => payload }, waitUntil: resolve }));
    }
    const first = worker('public/push/sw.js'), second = worker('worker/index.js');
    windows.push({ url: 'https://smarter.poker/hub', visibilityState: 'visible' });
    const loud = { ...raw, silent: false };
    await Promise.all([first(loud), second(loud)]);
    await second(loud);
    assert.equal(displayed.length, 1);
    assert.equal(displayed[0].options.silent, true);
    assert.doesNotMatch(JSON.stringify(displayed), /PRIVATE/);
    windows.length = 0;
    await second({ ...raw, data: { ...raw.data, outboxId: id(2) } });
    assert.equal(displayed.length, 2);
    assert.equal(displayed[1].options.vibrate, undefined);
    assert.notEqual(displayed[0].options.tag, displayed[1].options.tag);
    for (const scope of [first, second]) {
        await scope({ ...raw, data: { ...raw.data, outboxId: id(3), expiresAt: Date.now() - 1 } });
    }
    assert.equal(displayed.length, 2, 'expired offline delivery is never shown');
});

test('single-device delivery requires a durable decision, uses one backup only for expiry and preserves unknown outcomes',async()=>{
    const row = {id:id(1),recipient_user_id:recipient,claimed_at:'now',created_at:new Date().toISOString(),joinDeadline:Date.now()+60000};
    const devices = [1,2,3].map(i=>({id:id(i),rotation_revision:'1',endpoint:'e'+i,
        device_id:i===2?'tablet':'phone',created_at:new Date(i*1000).toISOString()}));
    for (const failure of ['none','expired','timeout','rejected','throw','ack','claim','expired-ack']) {
        const outcomes = [], requests = [], sent = [];
        const db={rpc:async(name,args)=>{
            if(name==='reserve_join_push'){
                requests.push(args);
                if(failure==='claim')throw new Error('interrupted');
                return {data:{single:true,primary:'phone',privacy:true,backup:args.p_backup,failover:!args.p_backup,
                    ids:[args.p_backup?id(2):id(3)]}};
            }
            outcomes.push(...args.p_results);
            return {data:!failure.endsWith('ack')};
        }};
        const delivery = await sendJoinAlerts(db,row,devices,raw,'scheduled',async(sub,message)=>{
            sent.push([sub.id,buildWebPushPayload(message),buildFcmMessage('native',message).message]);
            if(failure==='throw')throw new Error('transport interrupted');
            if(sent.length===2||failure==='none'||failure==='ack')return {ok:true};
            if(failure.startsWith('expired'))return {ok:false,expired:true,statusCode:410};
            return {ok:false,statusCode:failure==='rejected'?403:undefined};
        });
        assert.deepEqual(requests[0].p_candidates.map(c=>c.id),[id(3),id(2)]);
        assert.deepEqual(sent.map(([id])=>id),failure==='claim'?[]:failure==='expired'?[id(3),id(2)]:[id(3)]);
        assert.equal(delivery.status,['none','expired','ack'].includes(failure)?'sent':'failed');
        for(const [,web,native] of sent){
            assert.doesNotMatch(JSON.stringify([web,native]),/PRIVATE|Club Activity|View Club Joins/);
            assert.equal(web.title,'Smarter Poker');
            assert.equal(web.data.checkDisplay,true);
            assert.equal(web.data.confirmedJoin,undefined,'legacy workers cannot restore the club title');
            assert.equal(web.data.privateJoin,true);
            assert.match(web.data.receipt.token,/^[a-f0-9]{64}$/);
            assert.ok(!JSON.stringify(requests).includes(web.data.receipt.token));
        }
        assert.equal(outcomes.length,sent.length);
        if(failure==='expired')assert.deepEqual(outcomes.map(o=>o.outcome),['expired','accepted']);
        if(['timeout','throw'].includes(failure))assert.equal(outcomes[0].outcome,'unknown');
    }
});

test('new workers verify before display, suppress seen or uncertain joins and report clicks without the receipt token',async()=>{
    for(const path of ['public/push/sw.js','worker/index.js']){
        const listeners={}, shown=[], calls=[];
        let stage='suppressed';
        const token='a'.repeat(64), click='b'.repeat(64);
        const self={
            location:{origin:'https://smarter.poker'},navigator:{},
            registration:{getNotifications:async()=>[],showNotification:async(title,options)=>shown.push({title,options}),
                pushManager:{getSubscription:async()=>null}},
            addEventListener:(name,fn)=>{listeners[name]=fn;},clients:{matchAll:async()=>[]},
        };
        vm.runInNewContext(read(path),{self,URL,Response,console,fetch:async(_,init)=>{
            const body=JSON.parse(init.body);
            calls.push(body);
            if(stage==='unknown')throw new Error('connection lost');
            return {ok:true,json:async()=>({result:'recorded',stage,click})};
        }});
        const push=()=>new Promise(resolve=>listeners.push({data:{json:()=>buildWebPushPayload({...raw,data:{...raw.data,privatePreview:true,
            checkDisplay:true,receipt:{id:id(1),token}}})},waitUntil:resolve}));
        await push();
        stage='unknown';
        await push();
        assert.equal(shown.length,0);
        stage='present';
        await push();
        assert.equal(shown.length,1);
        assert.equal(shown[0].title,'Smarter Poker');
        assert.equal(shown[0].options.body,'New Notification');
        assert.equal(JSON.stringify(shown).includes(token),false);
        const waits=[];
        listeners.notificationclick({notification:{...shown[0].options,close(){}},waitUntil:p=>waits.push(p)});
        await Promise.all(waits);
        assert.deepEqual(calls.at(-1),{id:id(1),stage:'opened',token:click});
        assert.equal(calls.filter(c=>c.stage==='displayed').length,1);
    }
});

test('join transport fails closed on late, ambiguous and cross-account decisions', async () => {
    const row = {id:id(7),recipient_user_id:recipient,claimed_at:'now',created_at:new Date().toISOString(),
        joinDeadline:Date.now()+300000};
    const devices = [1,2,3,4].map(i => ({ id:id(i), user_id:i===3?id(9):recipient, endpoint:'sub'+i,
        is_active:i!==4, created_at:new Date(i*1000).toISOString() }));
    for (const mode of ['missing','multiple','stale','allowed']) {
        const sends = [];
        const db = {rpc:async(name,args)=>{
            if (name === 'finish_join_push') return {data:true};
            assert.deepEqual(args.p_candidates.map(c=>c.id),[id(2),id(1)]);
            return {data:{ids:mode==='allowed'?[id(1)]:[id(1),id(2)],single:mode==='multiple'?true:undefined}};
        }};
        const result=await sendJoinAlerts(db, { ...row, ...(mode==='stale'?{ created_at:new Date(Date.now()-61000).toISOString() }:{}) },
            devices,raw,'immediate',async (_,msg,opts)=>{ sends.push({msg,opts}); return {ok:true}; });
        assert.equal(result.status,mode==='stale'?'skipped':mode==='allowed'?'sent':'failed');
        assert.equal(sends.length,mode==='allowed'?1:0);
        if(sends.length){
            assert.equal(sends[0].opts.joinDeadline,Date.parse(row.created_at)+60000);
            assert.equal(sends[0].msg.data.expiresAt,sends[0].opts.joinDeadline);
            assert.ok(sends[0].opts.ttl>0&&sends[0].opts.ttl<=60);
        }
    }
});

test('both worker scopes cancel a display that expired or was read while waiting for a server decision', async () => {
    for (const path of ['public/push/sw.js','worker/index.js']) {
        for (const reason of ['read','timeout']) {
            const listeners={}, displayed=[], now=Date.now();
            let tick=now, seen=[];
            const self={
                location:{origin:'https://smarter.poker'},navigator:{},
                caches:{open:async()=>({match:async()=>new Response(JSON.stringify(seen))})},
                registration:{getNotifications:async()=>[],showNotification:async t=>displayed.push(t),
                    pushManager:{getSubscription:async()=>null}},
                addEventListener:(name,fn)=>{listeners[name]=fn;},clients:{matchAll:async()=>[]},
            };
            vm.runInNewContext(read(path),{self,URL,Response,console,Date:class extends Date{static now(){return tick;}},fetch:async()=>{
                if (reason==='read') seen=[{id:id(1),at:now}];
                else tick=now+3000;
                return {ok:true,json:async()=>({result:'recorded',stage:'present',click:'b'.repeat(64)})};
            }});
            const data={...raw.data,expiresAt:now+1000,checkDisplay:true,receipt:{id:id(1),token:'a'.repeat(64)}};
            await new Promise(resolve=>listeners.push({data:{json:()=>buildWebPushPayload({...raw,data})},waitUntil:resolve}));
            assert.equal(displayed.length,0,path+' '+reason);
        }
    }
});
