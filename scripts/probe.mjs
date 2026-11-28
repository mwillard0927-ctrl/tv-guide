const FS='http://localhost:8191/v1';
let j;for(let k=0;k<4;k++){const r=await fetch(FS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd:'request.get',url:'https://www.tvtv.us/mi/warren/luUSA-OTA48091',maxTimeout:120000})});j=await r.json();if(j.solution)break;console.log('PG retry',j.message)}
const sol=j.solution;console.log('PG',sol.status,sol.url);
const html=sol.response;console.log('PG len',html.length);
const st=[...html.matchAll(/data-id="(\d+)" data-ch="([\d.]+)"/g)].map(m=>m[2]+'='+m[1]);console.log('PG stations',st.length,st.join(' '));
const cookie=sol.cookies.map(c=>c.name+'='+c.value).join('; ');
const sid='19600';
const day=new Date();day.setUTCHours(0,0,0,0);
if(sid){const u=`https://www.tvtv.us/partial/source/${day.toISOString()}/${sid}`;for(const uu of [u,`https://www.tvtv.us/partial/source/${day.toISOString().slice(0,10)}/${sid}`,`https://www.tvtv.us/partial/source/${Math.floor(day/1000)}/${sid}`]){const x=await fetch(uu,{headers:{'User-Agent':sol.userAgent,'Cookie':cookie,'hx-request':'true'}});const b=await x.text();console.log('PS',uu,x.status,b.length,b.replace(/\s+/g,' ').slice(0,5000))}}
