// Pulls ~7 days of over-the-air listings for Warren, MI (tvtv.us lineup
// USA-OTA48091) and writes one JSON file per local day into /data.
// tvtv.us sits behind Cloudflare, so a real Chromium (Playwright, under xvfb)
// loads the site and makes the schedule requests from inside the page.
// Runs on a schedule from .github/workflows/update-guide.yml.
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const LINEUP = process.env.GUIDE_LINEUP || 'USA-OTA48091';
const PAGE = `https://www.tvtv.us/mi/warren/lu${LINEUP}`;
const TZ = 'America/Detroit';
const DAYS = 8; // UTC days fetched; covers 7 full local days

const channels = JSON.parse(await fs.readFile(new URL('../channels.json', import.meta.url)));
const wanted = new Set(channels.map(c => c.num));
const localDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const decode = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
const TYPES = { M: 'Movie', S: 'Sports', N: 'News' };

export function parse(html) {
  const out = [];
  for (const chunk of html.split('<div class="gridAiring').slice(1)) {
    const close = chunk.indexOf('>');
    const head = chunk.slice(0, close), rest = chunk.slice(close + 1);
    const get = k => (head.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1];
    const time = +get('time'), run = +get('runtime');
    if (!time || !run) continue;
    const body = rest.startsWith('<div>') ? rest.slice(5, rest.indexOf('</div>')) : rest.slice(0, rest.indexOf('</div>'));
    const sub = body.match(/<span class="gridSubtitle">([\s\S]*?)<\/span>/);
    const title = decode(body.replace(/<span class="gridSubtitle">[\s\S]*?<\/span>/, ''));
    const q = (get('qualifiers') || '').split(',');
    const cls = (head.match(/^([^"]*)"/) || [, ''])[1].trim().split(/\s+/);
    const type = cls.find(c => TYPES[c]);
    out.push({
      s: time / 1000, e: time / 1000 + run * 60, t: title || 'TBA',
      ep: sub ? decode(sub[1]) || undefined : undefined,
      n: q.includes('New') || undefined, live: q.includes('Live') || undefined,
      pr: q.some(x => /premiere/i.test(x)) || undefined, fi: q.some(x => /finale/i.test(x)) || undefined,
      g: type ? [TYPES[type]] : undefined, id: get('id')
    });
  }
  return out;
}

export function parseDetails(html) {
  const main = html.split('id="cast-panel"')[0];
  const mainPanel = main.includes('id="main-panel"') ? main.slice(main.indexOf('id="main-panel"')) : main;
  const plain = [...mainPanel.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m => decode(m[1])).filter(Boolean);
  const h2 = [...mainPanel.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map(m => decode(m[1])).filter(Boolean);
  const genres = [...(mainPanel.match(/<p class="[^"]*">((?:\s*<span>[^<]*<\/span>\s*)+)<\/p>/) || [, ''])[1].matchAll(/<span>([^<]*)<\/span>/g)].map(m => decode(m[1])).filter(Boolean);
  let d, dir, cast;
  const rest = [];
  for (const p of plain) {
    if (/^Director/i.test(p)) dir = p.replace(/^Directors?:\s*/i, '');
    else rest.push(p);
  }
  if (rest.length) { const last = rest[rest.length - 1]; if (last.length > 25 && !/^[^.]*\([^)]*\)(, [^.]*\([^)]*\))*$/.test(last)) d = rest.pop(); }
  if (rest.length) cast = rest[0].slice(0, 200);
  const out = { d, info: h2.join(' · ') || undefined, cast, dir, genres: genres.length ? genres : undefined };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

if (process.argv[2] === '--details') { console.log(parseDetails(await fs.readFile(process.argv[3], 'utf8'))); process.exit(0); }
if (process.argv[2] === '--test') { console.log(parse(await fs.readFile(process.argv[3], 'utf8'))); process.exit(0); }

const browser = await chromium.launch({ headless: false, args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', timezoneId: TZ });
const page = await ctx.newPage();

let stations = [];
for (let attempt = 1; attempt <= 4 && !stations.length; attempt++) {
  try {
    await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    for (let i = 0; i < 30; i++) { if (await page.locator('#lineup').count()) break; await page.waitForTimeout(2000); }
    const html = await page.content();
    stations = [...html.matchAll(/data-id="(\d+)" data-ch="([\d.]+)"/g)].map(m => ({ id: m[1], num: m[2].replace('.', '-') }));
  } catch (e) { console.warn(`page load attempt ${attempt}: ${e.message}`); }
  if (!stations.length) await page.waitForTimeout(5000);
}
const byNum = new Map();
for (const s of stations) if (wanted.has(s.num) && !byNum.has(s.num)) byNum.set(s.num, s.id);
console.log(`Lineup has ${stations.length} stations; ${byNum.size} of ${wanted.size} wanted channels found.`);
if (!byNum.size) { console.error('Could not load the lineup — keeping the previous data.'); await browser.close(); process.exit(1); }

const startUtc = Date.parse(localDay(Date.now()) + 'T00:00:00Z');
const jobs = [];
for (let d = 0; d < DAYS; d++) for (const [num, id] of byNum) jobs.push({ num, id, day: startUtc + d * 86400000 });

const events = new Map();
let ok = 0, bad = 0;
const BATCH = 6;
for (let i = 0; i < jobs.length; i += BATCH) {
  const batch = jobs.slice(i, i + BATCH);
  const results = await page.evaluate(async list => Promise.all(list.map(async j => {
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(`/partial/source/${j.day}/${j.id}`, { headers: { 'hx-request': 'true' } });
        if (r.ok) return { ...j, html: await r.text() };
      } catch (e) {}
      await new Promise(r => setTimeout(r, 1500));
    }
    return { ...j, html: null };
  })), batch);
  for (const r of results) {
    if (!r.html) { bad++; continue; }
    ok++;
    for (const ev of parse(r.html)) events.set(`${r.num}|${ev.s}`, { num: r.num, ...ev });
  }
  await page.waitForTimeout(400);
}
// ---- Program details (synopsis, cast, etc.), cached between runs ----
const cacheUrl = new URL('../data/details-cache.json', import.meta.url);
let cache = {};
try { cache = JSON.parse(await fs.readFile(cacheUrl, 'utf8')); } catch (e) {}
const ids = [...new Set([...events.values()].map(e => e.id).filter(Boolean))];
const firstAir = {};
for (const e of events.values()) if (e.id && !(firstAir[e.id] <= e.s)) firstAir[e.id] = e.s;
const nowS = Date.now() / 1000;
const soon = id => Math.max(firstAir[id], nowS - 7200);
const evById = {};
for (const e of events.values()) if (e.id && !evById[e.id]) evById[e.id] = e;

// 1) TVmaze: fast, free episode synopses (one request per show)
const showCache = {};
async function tvmazeShow(title) {
  const key = title.toLowerCase();
  if (key in showCache) return showCache[key];
  showCache[key] = null;
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(title)}&embed=episodes`);
      if (r.status === 429) { await new Promise(r => setTimeout(r, 3000)); continue; }
      if (r.ok) { const j = await r.json(); const eps = (j._embedded?.episodes || []).map(e => ({ n: (e.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''), s: e.season, e: e.number, d: e.summary })); eps.about = j.summary; showCache[key] = eps; }
      break;
    } catch (e) {}
  }
  await new Promise(r => setTimeout(r, 450));
  return showCache[key];
}
const MAZE_BUDGET = Date.now() + 8 * 60000;
let maze = 0;
const mazeNeed = ids.filter(id => evById[id].ep && !(cache[id] && (cache[id].d || cache[id].mz))).sort((a, b) => soon(a) - soon(b));
for (const id of mazeNeed) {
  if (Date.now() > MAZE_BUDGET) break;
  const ev = evById[id];
  const eps = await tvmazeShow(ev.t);
  const want = ev.ep.toLowerCase().replace(/[^a-z0-9]/g, '');
  const hit = eps && eps.find(e => e.n === want && e.d);
  const about = !hit && eps && eps.about ? { d: decode(eps.about), info: 'About the series', src: 'TVmaze' } : {};
  cache[id] = { ...(cache[id] || {}), mz: 1, ...(hit ? { d: decode(hit.d), se: `S${hit.s} E${hit.e}`, src: 'TVmaze' } : about) };
  if (hit) maze++;
}
console.log(`TVmaze: checked ${Object.keys(showCache).length} shows, filled ${maze} episode synopses.`);

// 1b) Wikipedia: plot summaries for movies still without one
const WP_BUDGET = Date.now() + 5 * 60000;
const WPH = { 'User-Agent': 'AntennaGuide/1.0 (github.com/mwillard0927-ctrl/tv-guide)' };
let wp = 0, wpErr = 0;
const movieNeed = ids.filter(id => (evById[id].g || []).includes('Movie') && !(cache[id] && (cache[id].d || cache[id].wp2))).sort((a, b) => soon(a) - soon(b));
for (const id of movieNeed) {
  if (Date.now() > WP_BUDGET) break;
  const ev = evById[id];
  const year = ((ev.ep || '').match(/\b(19|20)\d{2}\b/) || [])[0] || '';
  let hit = null, img, limited = false;
  try {
    const wget = async u => { for (let k = 0; k < 3; k++) { const r = await fetch(u, { headers: WPH }); if (r.ok) return r.json(); if (r.status === 404) return {}; limited = true; if (wpErr++ < 5) console.warn(`Wikipedia ${r.status} for ${u}`); await new Promise(z => setTimeout(z, 3000 * (k + 1))); } return {}; };
    const ok = ex => ex && /film|movie/i.test(ex) && (!year || ex.includes(year));
    const trim = ex => ex.length > 700 ? ex.slice(0, 700).replace(/\s+\S*$/, '') + '…' : ex;
    // Direct page guesses first (REST API is far less rate-limited than search)
    for (const title of [`${ev.t} (${year} film)`, `${ev.t} (film)`, ev.t]) {
      if (!year && title.includes('( film)')) continue;
      const sum = await wget(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
      if (sum.type === 'standard' && ok(sum.extract)) { hit = trim(sum.extract); img = sum.thumbnail?.source; break; }
    }
    if (!hit) {
      const q = `${ev.t} ${year} film`;
      const sr = await wget(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=${encodeURIComponent(q)}`);
      const norm = t => t.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/[^a-z0-9]/g, '');
      for (const r of sr.query?.search || []) {
        if (norm(r.title) !== norm(ev.t)) continue;
        const sum = await wget(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, '_'))}`);
        if (ok(sum.extract)) { hit = trim(sum.extract); img = sum.thumbnail?.source; break; }
      }
    }
  } catch (e) { if (wpErr++ < 5) console.warn('Wikipedia error', e.message); }
  cache[id] = { ...(cache[id] || {}), ...(limited && !hit ? {} : { wp2: 1 }), ...(hit ? { d: hit, src: 'Wikipedia' } : {}), ...(img ? { img } : {}) };
  if (hit) wp++;
  await new Promise(r => setTimeout(r, 300));
}
console.log(`Wikipedia filled ${wp} of ${movieNeed.length} movies needing a synopsis.`);

// 1c) Movie posters from Wikipedia for movies that got a synopsis elsewhere
const POSTER_BUDGET = Date.now() + 3 * 60000;
let posters = 0;
for (const id of ids.filter(id => (evById[id].g || []).includes('Movie') && cache[id] && !cache[id].img && !cache[id].wpi).sort((a, b) => soon(a) - soon(b))) {
  if (Date.now() > POSTER_BUDGET) break;
  const ev = evById[id];
  const year = ((ev.ep || '').match(/\b(19|20)\d{2}\b/) || [])[0] || '';
  let limited = false, img;
  for (const title of [year && `${ev.t} (${year} film)`, `${ev.t} (film)`, ev.t].filter(Boolean)) {
    try {
      const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, { headers: WPH });
      if (r.status === 429) { limited = true; break; }
      if (!r.ok) continue;
      const sum = await r.json();
      if (sum.type === 'standard' && /film|movie/i.test(sum.extract || '') && (!year || (sum.extract || '').includes(year))) { img = sum.thumbnail?.source; break; }
    } catch (e) {}
  }
  if (!limited) cache[id] = { ...cache[id], wpi: 1, ...(img ? { img } : {}) };
  if (img) posters++;
  await new Promise(r => setTimeout(r, 250));
}
console.log(`Wikipedia posters added: ${posters}.`);

// 1d) Show artwork + ratings from TVmaze, cached by show title in data/shows.json
const showsUrl = new URL('../data/shows.json', import.meta.url);
let shows = {};
try { shows = JSON.parse(await fs.readFile(showsUrl, 'utf8')); } catch (e) {}
const titles = [...new Set([...events.values()].filter(e => !(e.g || []).includes('Movie')).map(e => e.t))];
const SHOW_BUDGET = Date.now() + 4 * 60000;
let showAdds = 0;
for (const t of titles) {
  if (Date.now() > SHOW_BUDGET) break;
  if (t in shows) continue;
  try {
    const r = await fetch(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(t)}`);
    if (r.status === 429) { await new Promise(z => setTimeout(z, 3000)); continue; }
    if (r.status === 404) { shows[t] = 0; continue; }
    if (r.ok) {
      const j = await r.json();
      const n = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
      shows[t] = n(j.name || '') === n(t) ? { img: j.image?.medium, r: j.rating?.average || undefined, about: j.summary ? decode(j.summary).slice(0, 400) : undefined } : 0;
      showAdds++;
    }
  } catch (e) {}
  await new Promise(z => setTimeout(z, 450));
}
const showsOut = {}; for (const t of titles) if (shows[t] !== undefined) showsOut[t] = shows[t];
await fs.mkdir(new URL('../data/', import.meta.url), { recursive: true });
await fs.writeFile(showsUrl, JSON.stringify(showsOut));
console.log(`TVmaze show info: ${showAdds} new, ${Object.keys(showsOut).length} of ${titles.length} titles known.`);

// 2) tvtv program details for anything still without a synopsis (movies, specials, news...)
const need = ids.filter(id => !(cache[id] && ((cache[id].d && cache[id].info !== 'About the series') || cache[id].tv))).sort((a, b) => soon(a) - soon(b));
console.log(`Programs: ${ids.length} unique, ${need.length} still need details.`);
const DETAIL_BUDGET = Date.now() + 12 * 60000; // the rest waits for the next run
const DB = 12;
for (let i = 0; i < need.length && Date.now() < DETAIL_BUDGET; i += DB) {
  const batch = need.slice(i, i + DB);
  const res = await page.evaluate(async list => Promise.all(list.map(async id => {
    for (let k = 0; k < 2; k++) {
      try { const r = await fetch(`/dlg/program?id=${encodeURIComponent(id)}`, { headers: { 'hx-request': 'true' } }); if (r.ok) return [id, await r.text()]; } catch (e) {}
      await new Promise(r => setTimeout(r, 1000));
    }
    return [id, null];
  })), batch);
  for (const [id, html] of res) if (html) { const old = cache[id] || {}; const det = parseDetails(html); cache[id] = { ...det, ...old, d: old.info === 'About the series' ? (det.d || old.d) : (old.d || det.d), info: old.info === 'About the series' && det.d ? det.info : (old.info || det.info), src: old.info === 'About the series' && det.d ? undefined : old.src, tv: 1 }; }
}
console.log(`Synopses now cached for ${ids.filter(id => cache[id] && cache[id].d).length} of ${ids.length} programs.`);
await browser.close();

// Prune cache to programs still in the guide and save it
const keep = {}; for (const id of ids) if (cache[id]) keep[id] = cache[id];
await fs.mkdir(new URL('../data/', import.meta.url), { recursive: true });
await fs.writeFile(cacheUrl, JSON.stringify(keep));
for (const ev of events.values()) {
  const c = ev.id && keep[ev.id];
  if (c) for (const k of ['d', 'info', 'se', 'cast', 'dir', 'src', 'img']) if (c[k]) ev[k] = c[k];
  if (c && c.genres && c.genres.length) ev.g = [...new Set([...(ev.g || []), ...c.genres])].slice(0, 4);
  delete ev.id;
}
console.log(`Fetched ${ok} station-days (${bad} failed), ${events.size} listings.`);
if (events.size === 0) { console.error('No listings returned — keeping the previous data.'); process.exit(1); }

const byDay = {};
for (const ev of events.values()) {
  const day = localDay(ev.s * 1000);
  const num = ev.num; delete ev.num; delete ev.id;
  ((byDay[day] ||= {})[num] ||= []).push(ev);
}
const dataDir = new URL('../data/', import.meta.url);
await fs.mkdir(dataDir, { recursive: true });
const today = localDay(Date.now());
for (const day of Object.keys(byDay)) {
  if (day < today) continue;
  for (const list of Object.values(byDay[day])) list.sort((a, b) => a.s - b.s);
  await fs.writeFile(new URL(`${day}.json`, dataDir), JSON.stringify(byDay[day]));
}
const keepFrom = localDay(Date.now() - 86400000);
for (const f of await fs.readdir(dataDir)) {
  const m = f.match(/^(\d{4}-\d{2}-\d{2})\.json$/);
  if (m && m[1] < keepFrom) await fs.unlink(new URL(f, dataDir));
}
const days = (await fs.readdir(dataDir)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort();
await fs.writeFile(new URL('index.json', dataDir), JSON.stringify({
  updated: Math.floor(Date.now() / 1000), lineup: LINEUP, days,
  missing: [...wanted].filter(n => !byNum.has(n))
}));
console.log(`Saved days: ${days.join(', ')}`);
