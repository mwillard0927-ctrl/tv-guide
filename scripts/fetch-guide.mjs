// Pulls 7 days of over-the-air listings for ZIP 48091 (Warren, MI) from the
// Gracenote TV grid and writes one JSON file per day into /data.
// Runs on a schedule from .github/workflows/update-guide.yml (Node 20+).
import fs from 'node:fs/promises';

const ZIP = process.env.GUIDE_ZIP || '48091';
const DAYS = 7;
const BLOCK_HOURS = 3;
const TZ = 'America/Detroit';
const AIDS = ['orbebb', 'gapzap', 'cha'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const channels = JSON.parse(await fs.readFile(new URL('../channels.json', import.meta.url)));
const wanted = new Set(channels.map(c => c.num));
const norm = n => String(n || '').trim().replace(/[.\s]/g, '-');

const localDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

function gridUrl(time, aid) {
  const p = new URLSearchParams({
    lineupId: process.env.GUIDE_LINEUP || "USA-lineupId-DEFAULT", timespan: String(BLOCK_HOURS), headendId: 'lineupId',
    country: 'USA', timezone: '', device: '-', postalCode: ZIP, isOverrideMatchingRules: 'false',
    time: String(time), pref: '16,128', userId: '-', aid, languagecode: 'en-us'
  });
  return `https://tvlistings.gracenote.com/api/grid?${p}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
let aid = AIDS[0];

async function getBlock(time) {
  for (let attempt = 0; attempt < AIDS.length * 2; attempt++) {
    try {
      const res = await fetch(gridUrl(time, aid), { headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Referer': 'https://tvlistings.gracenote.com/' } });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.channels) && j.channels.length) return j.channels;
      }
      console.warn(`block ${time} aid=${aid} -> HTTP ${res.status}`);
    } catch (e) { console.warn(`block ${time} aid=${aid} -> ${e.message}`); }
    aid = AIDS[(AIDS.indexOf(aid) + 1) % AIDS.length];
    await sleep(1500);
  }
  return [];
}

const events = new Map(); // key -> event
const seenChannels = new Set();
let start = Math.floor(Date.now() / 1000);
start -= start % 1800; // round down to the half hour
const end = start + DAYS * 86400;

for (let t = start; t < end; t += BLOCK_HOURS * 3600) {
  const chans = await getBlock(t);
  for (const ch of chans) {
    globalThis.__sample ||= ch;
    const num = norm(ch.channelNo);
    seenChannels.add(num);
    if (!wanted.has(num)) continue;
    for (const ev of ch.events || []) {
      const s = Date.parse(ev.startTime), e = Date.parse(ev.endTime);
      if (!s || !e) continue;
      const p = ev.program || {};
      const flags = [...(ev.flag || []), ...(ev.tags || [])].map(String);
      const item = {
        s: s / 1000, e: e / 1000,
        t: p.title || 'TBA',
        ep: p.episodeTitle || undefined,
        d: (p.shortDesc || '').slice(0, 300) || undefined,
        se: p.season ? `S${p.season}${p.episode ? ' E' + p.episode : ''}` : undefined,
        y: p.releaseYear || undefined,
        r: ev.rating || undefined,
        n: flags.some(f => /new|premiere/i.test(f)) || undefined,
        live: flags.some(f => /live/i.test(f)) || undefined,
        g: (ev.filter || []).map(f => String(f).replace(/^filter-/, '')).filter(Boolean).slice(0, 3)
      };
      if (!item.g.length) delete item.g;
      events.set(`${num}|${item.s}`, { num, ...item });
    }
  }
  await sleep(600);
}

if (events.size === 0) {
  console.error('No listings returned — keeping the previous data.');
  console.error('Channel numbers seen:', [...seenChannels].slice(0, 80).join(', '));
  if (globalThis.__sample) console.error('Sample channel:', JSON.stringify(globalThis.__sample).slice(0, 1500));
  process.exit(1);
}

const byDay = {};
for (const ev of events.values()) {
  const day = localDay(ev.s * 1000);
  const num = ev.num; delete ev.num;
  ((byDay[day] ||= {})[num] ||= []).push(ev);
}

await fs.mkdir(new URL('../data/', import.meta.url), { recursive: true });
const days = Object.keys(byDay).sort();
for (const day of days) {
  for (const list of Object.values(byDay[day])) list.sort((a, b) => a.s - b.s);
  await fs.writeFile(new URL(`../data/${day}.json`, import.meta.url), JSON.stringify(byDay[day]));
}

// Remove day files older than yesterday.
const keepFrom = localDay(Date.now() - 86400000);
for (const f of await fs.readdir(new URL('../data/', import.meta.url))) {
  const m = f.match(/^(\d{4}-\d{2}-\d{2})\.json$/);
  if (m && m[1] < keepFrom) await fs.unlink(new URL(`../data/${f}`, import.meta.url));
}

const missing = [...wanted].filter(n => !seenChannels.has(n));
await fs.writeFile(new URL('../data/index.json', import.meta.url), JSON.stringify({
  updated: Math.floor(Date.now() / 1000), zip: ZIP,
  days: (await fs.readdir(new URL('../data/', import.meta.url))).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort(),
  missing
}));
console.log(`Saved ${events.size} listings across ${days.length} days. Channels with no data: ${missing.join(', ') || 'none'}`);
