import { chromium } from 'playwright';
const b=await chromium.launch({headless:false,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'en-US',timezoneId:'America/Detroit'});
const p=await ctx.newPage();
await p.goto('https://www.tvtv.us/mi/warren/luUSA-OTA48091',{waitUntil:'domcontentloaded',timeout:90000});
for(let i=0;i<30;i++){if(await p.locator('#lineup').count())break;await p.waitForTimeout(2000)}
console.log('PW title',await p.title());
const reqs=[];p.on('request',r=>{if(r.url().includes('partial'))reqs.push(r.url())});
await p.waitForTimeout(6000);console.log('PW partial reqs',reqs.slice(0,10));
const day=new Date();day.setUTCHours(0,0,0,0);
const out=await p.evaluate(async(d)=>{const res=[];for(const u of [`/partial/source/${d}/19600`]){const r=await fetch(u,{headers:{'hx-request':'true'}});res.push([u,r.status,(await r.text()).slice(0,6000)])}return res},day.toISOString());
for(const o of out)console.log('PW',o[0],o[1],o[2].replace(/\s+/g,' '));
await b.close();
