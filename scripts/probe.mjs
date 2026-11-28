const FS='http://localhost:8191/v1';
async function get(url){const r=await fetch(FS,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cmd:'request.get',url,maxTimeout:60000})});const j=await r.json();return j.solution?{status:j.solution.status,body:j.solution.response}:{status:'ERR',body:JSON.stringify(j).slice(0,300)}}
for(const u of ['https://www.tvtv.us/api/v1/lineup/USA-OTA48091/channels','https://www.tvtv.us/api/v1/lineups?postalCode=48091&country=USA']){const x=await get(u);console.log('TVTV',u,x.status,String(x.body).replace(/<[^>]+>/g,'').slice(0,1200))}
