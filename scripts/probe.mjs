const FS='http://localhost:8191/v1';
let j;for(let k=0;k<4;k++){const r=await fetch(FS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd:'request.get',url:'https://www.tvtv.us/mi/warren/luUSA-OTA48091',maxTimeout:120000})});j=await r.json();if(j.solution)break;console.log('PG retry',j.message)}
const sol=j.solution;console.log('PG',sol.status,sol.url);
const html=sol.response;console.log('PG len',html.length);
console.log('PG hx',[...new Set([...html.matchAll(/hx-get="([^"]+)"/g)].map(m=>m[1]))].slice(0,40));console.log('PG hrefs',[...new Set([...html.matchAll(/href="(\/[^"]+)"/g)].map(m=>m[1]))].filter(h=>!h.includes('.css')).slice(0,60));const gi=html.indexOf('WJBK');console.log('PG wjbk',html.slice(Math.max(0,gi-1500),gi+1500).replace(/\s+/g,' '));const ids=[...new Set([...html.matchAll(/partial\/source\/[^"'\s]*/g)].map(m=>m[0]))].slice(0,5);console.log('PG partials',ids);
for(const k of ['hx-get','data-station','stationId','station']) {const i=html.indexOf(k);if(i>=0)console.log('PG',k,html.slice(Math.max(0,i-300),i+500).replace(/\s+/g,' '))}
const cookie=sol.cookies.map(c=>c.name+'='+c.value).join('; ');
const sid=(html.match(/partial\/source\/\d+\/(\d+)/)||html.match(/data-station[^0-9]*(\d+)/)||[])[1];
const day=new Date();day.setUTCHours(0,0,0,0);
if(sid){const u=`https://www.tvtv.us/partial/source/${day.toISOString()}/${sid}`;for(const uu of [u,`https://www.tvtv.us/partial/source/${Math.floor(day/1000)}/${sid}`]){const x=await fetch(uu,{headers:{'User-Agent':sol.userAgent,'Cookie':cookie,'hx-request':'true'}});const b=await x.text();console.log('PS',uu,x.status,b.length,b.replace(/\s+/g,' ').slice(0,2500))}}
