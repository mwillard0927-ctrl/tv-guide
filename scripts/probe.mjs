const t=Math.floor(Date.now()/1000);const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const pr=await (await fetch('https://tvlistings.gracenote.com/gapzap_webapi/api/Providers/getPostalCodeProviders/USA/48091/gapzap/en-us',{headers:{'User-Agent':UA}})).json();
for(const p of pr.Providers) if(!/CABLE|SATELLITE/.test(p.type)) console.log('PROV',JSON.stringify(p));
const ota=pr.Providers.find(p=>/OTA|ANTENNA/i.test(p.type))||{lineupId:'USA-OTA48091-DEFAULT',headendId:'lineupId',device:'-'};
for(const aid of ['orbebb','cha','digiceltrin']) for(const ov of ['true','false']) for(const [lid,hid,dev] of [[ota.lineupId,ota.headendId,ota.device||'-'],['USA-OTA48091-DEFAULT','lineupId','-'],['USA-MI21605-DEFAULT','MI21605','X']]){
const p=new URLSearchParams({lineupId:lid,timespan:'3',headendId:hid,country:'USA',timezone:'',device:dev,postalCode:'48091',isOverrideMatchingRules:ov,time:String(t),pref:'16,128',userId:'-',aid,languagecode:'en-us'});
const r=await fetch('https://tvlistings.gracenote.com/api/grid?'+p,{headers:{'User-Agent':UA,'Referer':'https://tvlistings.gracenote.com/'}});const txt=await r.text();let s;try{s=(JSON.parse(txt).channels||[]).slice(0,10).map(x=>x.channelNo+':'+x.callSign).join(' ')}catch{s=txt.slice(0,100)}console.log(aid,ov,lid,hid,dev,r.status,s)}
