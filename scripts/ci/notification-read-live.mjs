// Explicit manual check. Only the configured account's own inbox check and
// a visible read of exactly that row may change. No push, enrollment or chat.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { APP_ORIGIN, AUTH_ORIGIN, validateConfiguration } from './messenger-live-configuration.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function allowRead(method,url,body,id,visible) {
    return visible === true && uuid.test(id) && method === 'POST' &&
        url === APP_ORIGIN+'/api/notifications/mark-read' && Array.isArray(body?.ids) &&
        Object.keys(body).length === 1 && body.ids.length === 1 && body.ids[0] === id;
}

async function main() {
    validateConfiguration(process.env);
    const expected = process.env.MESSENGER_EXPECTED_SHA;
    const report = { revision:expected, phase:'health' };
    const health = async () => {
        const res = await fetch(APP_ORIGIN+'/api/health',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
        const data = await res.json();
        assert.ok(res.ok && data.status==='ok' && data.commitSha===expected);
        report.deployment = data.deploymentId;
    };
    let browser;
    try {
        await health();
        report.phase='sign-in';
        const { createClient } = await import('@supabase/supabase-js');
        const client = createClient(AUTH_ORIGIN,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
            auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
            global:{fetch:(url,options)=>fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)})},
        });
        const {data:{session}} = await client.auth.signInWithPassword({email:process.env.TEST_USER_EMAIL,password:process.env.TEST_USER_PASSWORD});
        assert.ok(session?.access_token);
        const {data:{user}} = await client.auth.getUser(session.access_token);
        assert.ok(user?.id===session.user.id && user.email?.toLowerCase()===process.env.TEST_USER_EMAIL.toLowerCase());
        const api = async (path,operation) => {
            assert.ok(operation ? path==='/api/notifications/attention' && uuid.test(operation) :
                path==='/api/user/get-header-stats?bust=1' || path==='/api/notifications/feed?bust=1');
            const response = await fetch(APP_ORIGIN+path,{
                method:operation?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
                headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
                body:operation ? JSON.stringify({operation}) : undefined,
            });
            assert.ok(response.ok);
            return response.json();
        };
        const count = async () => {
            const data=await api('/api/user/get-header-stats?bust=1');
            assert.ok(data.success && Number.isInteger(data.notificationCount));
            return data.notificationCount;
        };
        report.phase='self-check';
        const operation = randomUUID();
        const {id} = await api('/api/notifications/attention',operation);
        assert.ok(uuid.test(id));
        const verify = async read => {
            const feed = await api('/api/notifications/feed?bust=1');
            const rows = feed.notifications.filter(n=>n.id===id);
            assert.ok(rows.length===1 && rows[0].read===read && rows[0].is_read===read);
        };
        await verify(false);
        report.before = await count();
        assert.ok(report.before>0);
        report.phase='visible-read';
        const { chromium } = await import('playwright');
        browser = await chromium.launch({headless:true});
        const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
        await context.addInitScript(({session,origin})=>{
            if(location.origin!==origin || window.top!==window) return;
            localStorage.setItem('smarter-poker-auth',JSON.stringify(session));
            localStorage.setItem('sp_firstrun_notif_v2_'+session.user.id,String(Date.now()));
            sessionStorage.setItem('social-intro-seen','true');
        },{session,origin:APP_ORIGIN});
        await context.routeWebSocket('**/*', socket=>socket.close());
        const page = await context.newPage();
        const row = page.locator('[data-notif-id="'+id+'"]');
        const verifyBell = expected => page.waitForFunction(count=>{
            const bell=document.querySelector('.approved-global-header__notifications');
            return !!bell && bell.textContent.trim()===(count>99?'99+':count>0?String(count):'');
        },expected);
        let attempted=false;
        await context.route('**/*',async route=>{
            const request=route.request();
            if (['GET','HEAD','OPTIONS'].includes(request.method())) return route.continue();
            if (!attempted && request.url()===APP_ORIGIN+'/api/notifications/mark-read') {
                const visible = await row.evaluate(el=>{
                    const r=el.getBoundingClientRect();
                    return document.visibilityState==='visible' && r.bottom>0 && r.top<innerHeight && r.height>0;
                }).catch(()=>false);
                if(allowRead(request.method(),request.url(),request.postDataJSON(),id,visible)) {
                    attempted=true;
                    // Hold only this write until the pre-read badge has painted.
                    report.phase='unread-badge';
                    const painted = await verifyBell(report.before).then(()=>true,()=>false);
                    if (!painted) return route.abort();
                    report.phase='visible-read';
                    return route.continue();
                }
            }
            return route.abort();
        });
        const [response] = await Promise.all([
            page.waitForResponse(r=>r.request().method()==='POST' && r.url()===APP_ORIGIN+'/api/notifications/mark-read'),
            page.goto(APP_ORIGIN+'/hub/notifications',{waitUntil:'domcontentloaded'}).then(()=>row.waitFor({state:'visible'})),
        ]);
        assert.ok(attempted && response.ok() && (await response.json()).success===true);
        await verify(true);
        report.phase='read-badge';
        await verifyBell(report.before-1);
        report.phase='reload';
        const reloadedStats = page.waitForResponse(r=>r.request().method()==='GET' &&
            r.url()===APP_ORIGIN+'/api/user/get-header-stats');
        const [,stats] = await Promise.all([page.reload({waitUntil:'domcontentloaded'}),reloadedStats]);
        await row.waitFor({state:'visible'});
        await page.waitForFunction(id=>document.querySelector('[data-notif-id="'+id+'"]')?.classList.contains('unread-notification-row')===false,id);
        await verify(true);
        report.after = await count();
        assert.equal(report.after,report.before-1);
        assert.ok(stats.ok() && (await stats.json()).notificationCount === report.after);
        report.phase='reloaded-badge';
        await verifyBell(report.after);
        await health();
        report.phase='passed';
    } finally {
        await browser?.close();
        mkdirSync('test-results/messenger-notifications',{recursive:true});
        writeFileSync('test-results/messenger-notifications/result.json',JSON.stringify(report));
        console.log(JSON.stringify(report));
    }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    main().catch(()=>{ console.error('Signed-in inbox verification failed. See sanitized phase.'); process.exitCode=1; });
}
