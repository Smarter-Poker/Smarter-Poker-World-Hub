const {chromium}=require('playwright');const fs=require('fs');
// usage: node browser-proof.cjs <old next.config.js>, from the repository root
const W=process.cwd()+'/';
const vm=require('vm'),{createRequire}=require('module');
async function pol(f){const m={exports:{}};vm.runInNewContext(fs.readFileSync(f,'utf8'),{module:m,require:n=>n==='@ducanh2912/next-pwa'?{default:()=>c=>c}:createRequire(W+'next.config.js')(n),__dirname:W,process,console,URL});
 const r=await m.exports.headers();let v,ro;for(const x of r)for(const h of x.headers){if(h.key.toLowerCase()==='content-security-policy'&&!v&&/connect-src/.test(h.value))v=h.value;if(h.key.toLowerCase()==='content-security-policy-report-only'&&!ro)ro=h.value;}return{v,ro}}
(async()=>{const b=await chromium.launch();for(const [n,f] of [['before',process.argv[2]],['after',W+'next.config.js']]){const p=await pol(f);const pg=await b.newPage();
 await pg.route('**/*',r=>r.request().url().startsWith('https://smarter.poker/')?r.fulfill({contentType:'text/html',headers:{'content-security-policy':p.v,'content-security-policy-report-only':p.ro},body:'<body>x</body>'}):r.fulfill({contentType:/style/.test(r.request().url())?'text/css':'text/html',headers:{'access-control-allow-origin':'*'},body:''}));
 await pg.goto('https://smarter.poker/auth/login');
 const out=await pg.evaluate(async()=>{const v=[];document.addEventListener('securitypolicyviolation',e=>v.push(e.disposition+' '+e.effectiveDirective+' '+e.blockedURI));const g='https://accounts.google.com';const f=async u=>{try{await fetch(u,{mode:'no-cors'});return 'ok'}catch{return 'blocked'}};const res={status:await f(g+'/gsi/status'),fedcm:await f(g+'/gsi/fedcm.json'),outsideGsi:await f(g+'/o/oauth2/revoke')};const i=document.createElement('iframe');i.src=g+'/gsi/iframe/select';document.body.append(i);const l=document.createElement('link');l.rel='stylesheet';l.href=g+'/gsi/style';document.head.append(l);await new Promise(r=>setTimeout(r,600));return{res,v}});
 console.log(n,JSON.stringify(out,null,1));await pg.close()}await b.close()})()
