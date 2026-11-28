import { chromium } from 'playwright';
const b=await chromium.launch({headless:false,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'en-US',timezoneId:'America/Detroit'});
const p=await ctx.newPage();const reqs=[];p.on('request',r=>{const u=r.url();if(u.includes('tvtv.us')&&!/\.(png|webp|css|js|svg|woff2?)/.test(u))reqs.push(r.method()+' '+u+' '+JSON.stringify(r.headers()['hx-request']||''))});
await p.goto('https://www.tvtv.us/mi/warren/luUSA-OTA48091',{waitUntil:'domcontentloaded',timeout:90000});
for(let i=0;i<30;i++){if(await p.locator('#lineup').count())break;await p.waitForTimeout(2000)}
console.log('PW title',await p.title());

await p.waitForTimeout(6000);await p.mouse.wheel(0,1500);await p.waitForTimeout(4000);console.log('PW reqs '+reqs.join(' || '));const h=await p.content();const i=h.indexOf('hx-get');console.log('PW hxs '+[...h.matchAll(/hx-(get|post)="([^"]+)"/g)].map(m=>m[2]).slice(0,30).join(' , '));
const day=new Date();day.setUTCHours(0,0,0,0);
const out=await p.evaluate(async(d)=>{const res=[];for(const u of [`/partial/source/${d}/19600`]){const r=await fetch(u,{headers:{'hx-request':'true'}});res.push([u,r.status,(await r.text()).slice(0,6000)])}return res},day.toISOString());
for(const o of out)console.log('PW',o[0],o[1],o[2].replace(/\s+/g,' '));
await b.close();
