import { chromium } from 'playwright';
const b=await chromium.launch({headless:false,args:['--disable-blink-features=AutomationControlled']});
const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'en-US',timezoneId:'America/Detroit'});
const p=await ctx.newPage();const reqs=[];
p.on('request',r=>{const u=r.url();if(u.includes('tvtv.us')&&(u.includes('partial')||u.includes('dlg')||u.includes('api')))reqs.push(u)});
await p.goto('https://www.tvtv.us/mi/warren/luUSA-OTA48091',{waitUntil:'domcontentloaded',timeout:90000});
for(let i=0;i<30;i++){if(await p.locator('.gridAiring').count())break;await p.waitForTimeout(2000)}
reqs.length=0;
await p.locator('.gridAiring').nth(3).click({force:true});await p.waitForTimeout(4000);
console.log('PW reqs '+reqs.join(' | '));
for(const u of reqs.filter(u=>!u.includes('/partial/source'))){const t=await p.evaluate(async u=>{const r=await fetch(u,{headers:{'hx-request':'true'}});return r.status+' '+(await r.text())},u);console.log('PW body',u,t.replace(/\s+/g,' ').replace(/<svg[\s\S]*?<\/svg>/g,'').slice(0,3000))}
await b.close();
