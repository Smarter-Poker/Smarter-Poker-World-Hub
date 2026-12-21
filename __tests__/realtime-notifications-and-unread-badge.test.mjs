import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('useUnreadCount authenticates Realtime before subscribing to public.notifications and syncs the app badge', () => {
    const src = read('src/hooks/useUnreadCount.jsx');
    const authIdx = src.indexOf('supabase.realtime.setAuth');
    const subIdx = src.indexOf('.subscribe(');
    assert.ok(authIdx !== -1, 'useUnreadCount must call supabase.realtime.setAuth before subscribing');
    assert.ok(subIdx > authIdx, 'supabase.realtime.setAuth must happen before channel.subscribe()');
    assert.match(src, /navigator\.setAppBadge\(/, 'useUnreadCount must update the PWA app badge');
    assert.match(src, /navigator\.clearAppBadge\(/, 'useUnreadCount must clear the PWA app badge when total is 0');
    assert.match(src, /setNotificationCount:\s*syncNotificationCount/, 'UnreadContext must expose setNotificationCount');
});

test('HubNotificationsFeed shares the authenticated badge channel and applies UPDATE read flips', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    const provider = read('src/hooks/useUnreadCount.jsx');
    const authIdx = provider.indexOf('supabase.realtime.setAuth(realtimeToken)');
    assert.ok(authIdx !== -1 && authIdx < provider.indexOf('.then(() => openNotificationChannel())'));
    assert.match(provider, /publish\('UPDATE', payload\)/);
    assert.match(src, /const unsubscribe = subscribeToNotifications\(/);
    assert.doesNotMatch(src, /\.channel\(/, 'overlay and route must share the authenticated badge subscription');
    assert.match(src, /const nowRead = payload\.new\.read === true \|\| payload\.new\.is_read === true/, 'UPDATE handler must reflect read flips in real time');
});

test('UniversalHeader updates liveNotificationCount (rendered badge) when notifCleared arrives', () => {
    const src = read('src/components/ui/UniversalHeader.js');
    assert.match(src, /setNotificationCount:\s*setLiveNotificationCount/, 'UniversalHeader must consume setNotificationCount from useUnreadCount');
    assert.match(src, /if\s*\(notifCleared\s*&&\s*typeof notifCleared\.count === 'number'\)[\s\S]*?setLiveNotificationCount\(notifCleared\.count\)/, 'notifCleared effect must update liveNotificationCount');
});

test('unread-count API uses private no-store, no stale lambda cache, and checks neither read nor is_read is true', () => {
    const src = read('pages/api/notifications/unread-count.js');
    assert.match(src, /Cache-Control.*private, no-store/, 'unread-count must set Cache-Control: private, no-store');
    assert.doesNotMatch(src, /CACHE_TTL_MS/, 'unread-count must not cache counts in per-lambda memory');
    assert.match(src, /\.not\('read', 'is', true\)\s*\.not\('is_read', 'is', true\)/, 'unread-count must use .not(read, is, true).not(is_read, is, true)');
});

import { saveObservedReads, requestFeedPage, invalidateFeedReads, rememberFeedChange, mergeFeedPage, createJoinRefresh } from '../src/lib/notifications/feedSync.mjs';
import { playJoinSound } from '../src/lib/notifications/joinSound.mjs';

test('concurrent feeds share one read only for the same user, token and cursor until a write', async () => {
    const calls = [];
    const get = (user, token, url) => requestFeedPage(user, token, url, async (url, options) => {
        calls.push([url, options.cache]);
        return { ok: true, json: async () => ({ success: true }) };
    });
    const one = get('one', 'session', 'feed');
    assert.equal(get('one', 'session', 'feed'), one);
    const rest = [get('one', 'session', 'cursor'), get('two', 'session', 'feed'), get('one', 'next', 'feed')];
    invalidateFeedReads('one');
    assert.equal(get('two', 'session', 'feed'), rest[1]);
    await Promise.all([one, ...rest, get('one', 'next', 'feed')]);
    assert.equal(calls.length, 5);
    assert.ok(calls.every(([, cache]) => cache === 'no-store'));
});

test('stale refresh and append cannot undo concurrent read, dismissal or insertion', () => {
    for (const append of [true, false]) {
        const changes = new Map();
        rememberFeedChange(changes, 'dismissed', null);
        rememberFeedChange(changes, 'dismissed', { read: true });
        rememberFeedChange(changes, 'read', { read: true });
        rememberFeedChange(changes, 'incoming', { id: 'incoming', read: false }, true);
        rememberFeedChange(changes, 'incoming', { read: true });
        const page = [{ id: 'dismissed' }, { id: 'read', read: false }, { id: 'incoming', read: false }];
        const merged = mergeFeedPage([{ id: 'dismissed' }], page, append, changes);
        assert.deepEqual(merged, [{ id: 'incoming', read: true }, { id: 'read', read: true }]);
    }
});

test('join detail refresh coalesces a burst, discards outdated versions and cancels after unmount', async () => {
    const requests = [], applied = [];
    const load = createJoinRefresh({
        batchMs: 0, apply: (id, result) => applied.push([id, result?.version]),
        failed: error => assert.fail(error),
        request: ids => new Promise(resolve => requests.push({ ids, resolve })),
    });
    const settle = () => new Promise(resolve => setTimeout(resolve, 10));
    for (let i = 0; i < 40; i++) { load.queue(i); load.queue(i); }
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].ids.length, 30);
    load.queue(1);
    requests[0].resolve({ success: true, notifications: [{ id: 1, version: 1 }] });
    await settle();
    assert.equal(applied.length, 29);
    assert.equal(requests[1].ids.length, 11);
    requests[1].resolve({ success: true, notifications: [{ id: 1, version: 2 }] });
    await settle();
    assert.deepEqual(applied.filter(([id]) => id === 1), [[1, 2]]);
    load.queue(1);
    await settle();
    load.close();
    requests[2].resolve({ success: true, notifications: [{ id: 1, version: 3 }] });
    await settle();
    assert.equal(applied.length, 40);
});

test('foreground join sound is scoped to the current account, one tab and one cue per burst', async () => {
    const now = Date.now(), store = new Map(), cues = [];
    const row = { id: 'one', type: 'member_joined', data: { join_delivery: true }, user_id: 'a', created_at: new Date(now).toISOString() };
    let lock = Promise.resolve();
    const browser = {
        fetch: async () => ({ ok:true, json:async()=>({ claimed:true }) }),
        document: { visibilityState: 'visible' }, location: { pathname: '/hub/notifications' },
        navigator: { locks: { request: (_, fn) => lock = lock.then(fn) } },
        localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
        Audio: class { constructor(url) { this.url = url; } play() { cues.push(this.url); } },
    };
    const play = (r, t = now) => playJoinSound(r, () => 'a', browser, t, () => 'fixture');
    await Promise.all([play(row), play(row), play({ ...row, id: 'two' })]);
    assert.equal(cues.length, 1);
    // A successful GET and a play() call both passed with a header-only file.
    // Verify the exact deployed path selected by the playback code.
    const wave = readFileSync(join(ROOT, 'public', cues[0]));
    assert.ok(wave.length > 44, 'join cue must contain audio samples');
    assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wave.toString('ascii', 8, 16), 'WAVEfmt ');
    assert.equal(wave.readUInt16LE(20), 1, 'linear PCM');
    assert.equal(wave.readUInt16LE(22), 1, 'mono');
    assert.equal(wave.readUInt16LE(34), 16);
    assert.equal(wave.toString('ascii', 36, 40), 'data');
    assert.equal(wave.readUInt32LE(40), wave.length - 44);
    const duration = (wave.length - 44) / (2 * wave.readUInt32LE(24));
    assert.ok(duration >= 0.1 && duration <= 0.6, 'brief audible cue');
    let power = 0;
    for (let i = 44; i < wave.length; i += 2) power += (wave.readInt16LE(i) / 32768) ** 2;
    assert.ok(Math.sqrt(power * 2 / (wave.length - 44)) > 0.015, 'cue cannot be silent');
    assert.equal(await play(row, now + 5000), false);
    assert.equal(await play({ ...row, id: 'two' }, now + 5000), false);
    assert.equal(await play({ ...row, id: 'three' }, now + 5000), true);
    for (const key of ['join_sound_off', 'in_app_disabled', 'turned_off', 'join_dismissed']) {
        assert.equal(await play({ ...row, id: key, data: { ...row.data, [key]: true } }, now + 10000), false);
    }
    assert.equal(await play({ ...row, id: 'foreign', user_id: 'b' }, now + 10000), false);
    browser.document.visibilityState = 'hidden';
    assert.equal(await play({ ...row, id: 'hidden' }, now + 10000), false);
    assert.equal(cues.length, 2);
});

test('an observed read can be shared but a failed save is never replayed', async () => {
    const keys = [], writes = [];
    const locks = { request: async (key, options, run) => {
        assert.equal(options.ifAvailable, true);
        keys.push(key);
        return run(keys.length === 2 ? null : {});
    } };
    const persist = async () => { writes.push('saved'); return ['a','b']; };
    assert.deepEqual(await saveObservedReads('same', ['a','b'], persist, locks), ['a','b']);
    assert.equal(await saveObservedReads('same', ['b','a'], persist, locks), null);
    assert.equal(keys[0], keys[1]);
    assert.equal(writes.length, 1);
    await assert.rejects(saveObservedReads('other', ['a','b'], () => {
        writes.push('failure');
        throw new Error('Unknown write outcome');
    }, locks), /Unknown write outcome/);
    assert.notEqual(keys[0], keys[2]);
    assert.deepEqual(writes, ['saved','failure']);
});

test('foreground audio honors primary device and volume and never plays older recovered or restored arrivals', async () => {
    const now = Date.now(), store = new Map([['smarter-poker-push-device-id', 'my-browser']]), volumes = [];
    const browser = { fetch:async()=>({ ok:true,json:async()=>({claimed:true}) }), navigator: { onLine: true }, location: { pathname: '/hub' }, document: { visibilityState: 'visible', hasFocus: () => true },
        localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
        Audio: class { play() { volumes.push(this.volume); } } };
    const play = data => playJoinSound({ id: 'event', user_id: 'me', type: 'member_joined', created_at: new Date(now).toISOString(),
        data: { join_delivery: true, ...data } }, () => 'me', browser, now, () => 'fixture');
    for (const params of [{ join_volume: 0 }, { join_primary_device: 'other' }, { join_closed: true }, { recovered: true },
        { event_at: new Date(now - 61000).toISOString() }, { join_was_dismissed: true }]) assert.equal(await play(params), false);
    browser.navigator.onLine = false;
    assert.equal(await play({}), false);
    browser.navigator.onLine = true;
    assert.equal(await play({ join_primary_device: 'my-browser', join_volume: 72 }), true);
    assert.deepEqual(volumes, [0.72]);
});

test('a fresh restore can supersede an in-flight tombstone without changing the original chronological position', () => {
    const changes = new Map();
    rememberFeedChange(changes, 'old', null);
    rememberFeedChange(changes, 'old', { id: 'old', read: true, created_at: '2026-12-01' }, true);
    const merged = mergeFeedPage([], [{ id: 'new', created_at: '2026-12-04' }, { id: 'old', read: false }], false, changes);
    assert.deepEqual(merged.map(r => r.id), ['new', 'old']);
    assert.equal(merged[1].read, true);
});

test('a reconnect supersedes partial detail reads and a dismissal cancels a late insert', async () => {
    const pending = [], applied = [];
    const load = createJoinRefresh({
        batchMs: 0, apply: id => applied.push(id), failed: error => assert.fail(error),
        request: ids => new Promise(resolve => pending.push(() => resolve({ success: true, notifications: ids.map(id => ({ id })) }))),
    });
    const settle = () => new Promise(resolve => setTimeout(resolve, 10));
    load.queue('stale');
    await settle();
    load.reset();
    load.queue('dismissed');
    load.queue('fresh');
    await settle();
    assert.equal(pending.length, 2);
    load.cancel('dismissed');
    pending[1]();
    await settle();
    pending[0]();
    await settle();
    assert.deepEqual(applied, ['fresh']);
    load.close();
});

test('a storm of distinct joins coalesces into a single bounded authoritative snapshot, then resumes targeted reads', async () => {
    const requests=[], seen=[];
    let snapshots=0;
    const load=createJoinRefresh({batchMs:0, apply:id=>seen.push(id), failed:assert.fail,
        request:async ids=>{requests.push(ids);return {success:true,notifications:ids.map(id=>({id}))};},
        overflow:()=>{snapshots++;load.reset();}});
    let accepted=0;
    for(let id=0;id<10000;id++) if(load.queue(id)) accepted++;
    assert.equal(accepted,120);
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(snapshots,1);
    assert.equal(requests.length,0);
    load.queue('after');
    await new Promise(resolve=>setTimeout(resolve,10));
    assert.deepEqual(seen,['after']);
    load.close();
});
