import { chromium } from 'playwright';
const b=await chromium.launch({headless:false,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'en-US',timezoneId:'America/Detroit'});
const p=await ctx.newPage();const reqs=[];
p.on('request',r=>{const u=r.url();if(u.startsWith('https://www.tvtv.us/')&&!/\.(css|js|png|jpg|webp|svg|woff2?)(\?|$)/.test(u))reqs.push(u)});
await p.goto('https://www.tvtv.us/mi/warren/luUSA-OTA48091',{waitUntil:'domcontentloaded',timeout:90000});
for(let i=0;i<30;i++){if(await p.locator('.gridAiring').count())break;await p.waitForTimeout(2000)}
reqs.length=0;
await p.locator('.gridAiring').nth(3).click({force:true});await p.waitForTimeout(4000);
console.log('PW reqs '+reqs.join(' | '));
const d2=await p.evaluate(()=>{const a=document.querySelectorAll('.gridAiring')[3];return a.outerHTML.slice(0,600)+' || parent hx: '+[...document.querySelectorAll('[hx-get*=program],[hx-get*=dlg]')].map(e=>e.getAttribute('hx-get')).slice(0,5).join(',')});console.log('PW el '+d2);const dlg=await p.evaluate(()=>{const d=document.querySelector('dialog[open]')||document.querySelector('[role=dialog]');return d?d.outerHTML:'none'});console.log('PW dlg '+dlg.replace(/\s+/g,' ').replace(/<svg[\s\S]*?<\/svg>/g,'').slice(0,4000));
await b.close();
