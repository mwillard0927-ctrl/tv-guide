const WPH = { 'User-Agent': 'AntennaGuide/1.0 (github.com/mwillard0927-ctrl/tv-guide)' };
for (const ev of [{t:'Casablanca',ep:'(1942, Drama)'},{t:'Disorderlies',ep:'(1987, Comedy)'},{t:'Shaft',ep:'(2000, Action)'}]) {
  const year = ((ev.ep || '').match(/\b(19|20)\d{2}\b/) || [])[0] || '';
  try {
    const q = `${ev.t} ${year} film`;
    const sr = await (await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=${encodeURIComponent(q)}`, { headers: WPH })).json();
    const norm = t => t.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/[^a-z0-9]/g, '');
    for (const r of sr.query?.search || []) {
      console.log('WP cand', ev.t, r.title, norm(r.title) === norm(ev.t));
      if (norm(r.title) !== norm(ev.t)) continue;
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, '_'))}`, { headers: WPH });
      console.log('WP sum', res.status, res.url);
      const sum = await res.json();
      console.log('WP ex', (sum.extract||'').slice(0,150));
      break;
    }
  } catch (e) { console.log('WP err', e.message); }
}
