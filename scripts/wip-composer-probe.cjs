const { webkit } = require('playwright'); const { spawn } = require('node:child_process'); const os = require('node:os');
const OWNER='33333333-3333-4333-8333-333333333333', ID='abcdefghijk', TYPED='I am reviewing this video before sharing.', OLD='My existing commentary';
const VIDEO={id:ID,videoId:ID,title:'Verified Catalog Poker Study',sourceName:'PokerGO',thumbnail:`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`};
const J=o=>({contentType:'application/json',body:JSON.stringify(o)});
(async()=>{ const port=4123, base=`http://127.0.0.1:${port}`;
 const srv=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{stdio:'ignore'});
 for(let i=0;i<120;i++){try{if((await fetch(base+'/hub/social-media')).ok)break}catch{}await new Promise(r=>setTimeout(r,500))}
 let rebuilt=0,lost=0,bad=0,shown=0,runs=0;
 for(const load of [0,os.cpus().length,os.cpus().length*2]){
  const burn=Array.from({length:load},()=>spawn(process.execPath,['-e','for(;;);'],{stdio:'ignore'}));
  const b=await webkit.launch();
  for(let n=0;n<25;n++){ runs++; const ctx=await b.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,serviceWorkers:'block'}); const page=await ctx.newPage(); const t0=Date.now(), log=[]; const L=s=>log.push(`${Date.now()-t0}ms ${s}`);
   await page.exposeBinding('__L',(_,s)=>L(s));
   page.on('request',r=>{ if(r.isNavigationRequest()&&r.frame()===page.mainFrame())L('LOAD '+r.url()); else if(/auth\/v1/.test(r.url()))L('AUTH '+r.method()+' '+r.url().split('/auth/v1')[1])});
   page.on('pageerror',e=>L('PAGEERROR '+e.message.slice(0,200))); page.on('console',m=>{if(/hydrat|chunk|reload|session|sign|draft|boundary/i.test(m.text()))L('console '+m.text().slice(0,200))});
   await page.addInitScript(({owner,old})=>{ const user={id:owner,email:'v@example.invalid',user_metadata:{username:'ShareFixture'}};
     localStorage.setItem('smarter-poker-auth',JSON.stringify({access_token:'local-browser-fixture-only',refresh_token:'local-browser-fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,user}));
     localStorage.setItem('sp-social-user',JSON.stringify({id:owner,username:'ShareFixture',name:'ShareFixture',ts:Date.now()})); localStorage.setItem('sp-post-draft',old);
     const say=s=>{try{window.__L(s)}catch{}}; const P=Storage.prototype;
     for(const f of ['setItem','removeItem']){const o=P[f];P[f]=function(k,v){if(/sp-post-draft|smarter-poker-auth$|sp-social-user|sp-account-owner/.test(k))say(`${f} ${k} ${String(v||'').slice(0,60)}`);return o.apply(this,arguments)}}
     let seen=null; new MutationObserver(()=>{const c=document.getElementById('shared-post-creator'); if(c!==seen){say(c?(seen?'composer REPLACED':'composer mounted'):'composer REMOVED');seen=c}
       const i=c&&c.querySelector('input:not([type=file]),textarea'); if(i&&i!==window.__i){say('field element new, value='+i.value);window.__i=i}}).observe(document,{childList:true,subtree:true});
     addEventListener('pagehide',()=>say('pagehide')); addEventListener('input',e=>say('input event value='+e.target.value+' connected='+e.target.isConnected),true);
   },{owner:OWNER,old:OLD});
   await page.route('**/*',r=>/127\.0\.0\.1/.test(r.request().url())?r.fallback():r.abort());
   await page.route('**/auth/v1/**',r=>r.fulfill(J({id:OWNER,email:'v@example.invalid',user_metadata:{username:'ShareFixture'}})));
   await page.route('**/rest/v1/**',r=>r.fulfill({contentType:'application/json',body:'[]'}));
   await page.route('**/api/**',r=>r.fulfill(J({success:true,data:[],posts:[],contacts:[]})));
   await page.route('**/api/video-library/catalog**',r=>r.fulfill(J({success:true,data:[VIDEO]})));
   let last='',ok=false; const input=page.locator('#shared-post-creator').getByRole('textbox').first();
   try{ await page.goto(`${base}/hub/social-media?compose=1&shareVideo=${ID}`,{waitUntil:'commit'});
     await page.locator(`[data-video-library-share="${ID}"]`).waitFor({timeout:40000});
     for(let i=0;i<400&&await input.inputValue()!==OLD;i++)await page.waitForTimeout(20);
     L('TYPING'); await input.fill(TYPED); L('TYPED'); ok=true;
     for(let i=0;i<30;i++){const v=await input.inputValue().catch(e=>'ERR'); if(v!==TYPED){ok=false;if(v)last=v;L('VALUE NOW '+v)} await page.waitForTimeout(50)}
   }catch(e){L('ERR '+e.message.slice(0,200))}
   if(log.some(x=>/REMOVED|REPLACED/.test(x))){rebuilt++;ok=false} if(last===OLD)lost++;
  if(!ok){bad++; if(shown++<4)console.log(`=== FAIL load=${load} run=${n}\n`+log.slice(0,90).join('\n'))} else if(n===0)console.log(`=== ok sample load=${load}\n`+log.slice(0,60).join('\n'));
   await ctx.close(); }
  await b.close(); burn.forEach(p=>p.kill('SIGKILL')); console.log(`load=${load}: bad so far ${bad}/${runs} rebuilt=${rebuilt} oldTextReturned=${lost}`);
 }
 srv.kill(); process.exit(0);
})();
