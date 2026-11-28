const FS='http://localhost:8191/v1';
const r=await fetch(FS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd:'request.get',url:'https://www.tvtv.us/mi/warren/luUSA-OTA48091',maxTimeout:60000})});
const j=await r.json();const sol=j.solution;console.log('PG',sol.status,sol.url);
const html=sol.response;console.log('PG len',html.length);
const ids=[...new Set([...html.matchAll(/partial\/source\/[^"'\s]*/g)].map(m=>m[0]))].slice(0,5);console.log('PG partials',ids);
for(const k of ['hx-get','data-station','stationId','station']) {const i=html.indexOf(k);if(i>=0)console.log('PG',k,html.slice(Math.max(0,i-300),i+500).replace(/\s+/g,' '))}
const cookie=sol.cookies.map(c=>c.name+'='+c.value).join('; ');
const sid=(html.match(/partial\/source\/\d+\/(\d+)/)||html.match(/data-station[^0-9]*(\d+)/)||[])[1];
const day=new Date();day.setUTCHours(0,0,0,0);
if(sid){const u=`https://www.tvtv.us/partial/source/${day.toISOString()}/${sid}`;for(const uu of [u,`https://www.tvtv.us/partial/source/${Math.floor(day/1000)}/${sid}`]){const x=await fetch(uu,{headers:{'User-Agent':sol.userAgent,'Cookie':cookie,'hx-request':'true'}});const b=await x.text();console.log('PS',uu,x.status,b.length,b.replace(/\s+/g,' ').slice(0,2500))}}
