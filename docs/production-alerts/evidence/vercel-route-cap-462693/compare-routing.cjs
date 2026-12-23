const root=process.argv[2],S=process.argv[3];
const {getPathMatch}=require(root+'/node_modules/next/dist/shared/lib/router/utils/path-match');
const {prepareDestination,matchHas}=require(root+'/node_modules/next/dist/shared/lib/router/utils/prepare-destination');
const {convertRewrites}=require(S+'/ru/node_modules/@vercel/routing-utils/dist/superstatic');
const A=require(S+'/cfg0.json').w.beforeFiles,B=require(S+'/cfg.json').w.beforeFiles;
const esc=p=>p;
function nx(rules){const m=rules.map(r=>({r,f:getPathMatch(r.source,{strict:true,removeUnnamedParams:true,regexModifier:undefined,sensitive:false})}));
 return (p,headers,query)=>{for(const {r,f} of m){let ps=f(p);if(!ps)continue;if(r.has){const h=matchHas({headers,url:p},query,r.has,r.missing);if(!h)continue;Object.assign(ps,h)}
  const {parsedDestination:d}=prepareDestination({appendParamsToQuery:true,destination:r.destination,params:ps,query});return d.pathname+' '+JSON.stringify(Object.entries(d.query).sort())}return null}}
function vc(rules){const m=convertRewrites(rules).map((r,i)=>({re:new RegExp(r.src),r,h:rules[i].has}));
 return (p,headers,query)=>{for(const {re,r,h} of m){const x=re.exec(p);if(!x)continue;if(h&&!h.every(c=>c.type==='header'?new RegExp('^'+c.value+'$').test(headers[c.key]||''):query[c.key]===c.value))continue;return r.dest.replace(/\$(\d+)/g,(_,n)=>x[n]??'').replace(/\$(\w+)/g,(_,n)=>x.groups?.[n]??'')}return null}}
const sub=s=>s.replace(/:(\w+)(\([^)]*\))?\*?/g,'zz-$1');
const paths=new Set(A.flatMap(r=>[sub(r.source),sub(r.source)+'/',sub(r.source)+'/extra',sub(r.source)+'x']));
for(const [n,mk] of [['next',nx],['vercel',vc]]){const a=mk(A),b=mk(B);let c=0,bad=0,hit=0;
 for(const p of paths)for(const [h,q] of [[{accept:'text/markdown'},{}],[{accept:'text/html'},{format:'md'}],[{accept:'text/html, text/markdown;q=1'},{format:'md',stack:'10'}],[{accept:'text/html'},{}]]){c++;const x=a(p,h,q),y=b(p,h,q);if(x)hit++;const dq=u=>u&&u.split("?")[0]+JSON.stringify([...new URLSearchParams(u.split("?")[1])]);if(dq(x)!==dq(y)){if(bad++<6)console.log(n,p,x,y)}}
 console.log(n,{cases:c,rewritten:hit,different:bad})}
console.log(convertRewrites(B.filter(r=>r.source.startsWith('/:path(press')||r.source.startsWith('/:path(poker-series')))[0]);
