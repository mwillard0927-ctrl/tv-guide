const WPH = { 'User-Agent': 'AntennaGuide/1.0 (github.com/mwillard0927-ctrl/tv-guide)' };
const r=await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=${encodeURIComponent('Casablanca 1942 film')}`,{headers:WPH});
const t=await r.text();console.log('WP search',r.status,t.slice(0,400));
const s=await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/Casablanca_(film)',{headers:WPH});console.log('WP sum',s.status,(await s.text()).slice(0,300));
