module.exports={testDir:''+process.cwd()+'/e2e',testMatch:[process.env.SPEC||'personal-assistant-completion.spec.ts'],workers:1,retries:0,timeout:150000,reporter:[['list']],expect:{timeout:20000},outputDir:''+process.cwd()+'/hunt-out',
use:{baseURL:'http://127.0.0.1:4100',serviceWorkers:'block',contextOptions:process.env.VARIANT==='reduce'?{reducedMotion:'reduce'}:{},storageState:{cookies:[],origins:[]},trace:process.env.TR||'off'},
projects:[{name:'w',use:{browserName:'webkit',viewport:{width:390,height:844},isMobile:true,hasTouch:true}}]}
