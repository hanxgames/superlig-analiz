// Süper Lig veri toplayıcı — ESPN açık uç noktalarından ham veriyi çeker, raw/ altına önbellekler.
// Kullanım: node scripts/fetch.mjs [--fresh]
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
import { fetchFotmob } from './fotmob.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const RAW = path.join(ROOT, 'raw');
const FRESH = process.argv.includes('--fresh');
let SEASON = 2026;            // güncel sezon aşağıda ESPN'den okunur; bu değer yalnızca yedektir
let PAST = [2025, 2024, 2023, 2022];
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const CORE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/tur.1';

fs.mkdirSync(path.join(RAW, 'sum'), { recursive: true });
fs.mkdirSync(path.join(RAW, 'odds'), { recursive: true });

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const { stdout } = await run('curl', ['-s', '--compressed', '-m', '60', '-w', '\n%{http_code}', url], { maxBuffer: 64 * 1024 * 1024 });
      const cut = stdout.lastIndexOf('\n');
      const code = stdout.slice(cut + 1).trim();
      if (code === '200') return JSON.parse(stdout.slice(0, cut));
      if (code === '400' || code === '404') return null;
    } catch (e) { /* retry */ }
    await new Promise(r => setTimeout(r, 800 * (i + 1) ** 2));
  }
  return null;
}
async function cached(file, url, { volatile = false } = {}) {
  const f = path.join(RAW, file);
  if (fs.existsSync(f) && !(volatile && FRESH)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const d = await get(url);
  if (d) fs.writeFileSync(f, JSON.stringify(d));
  return d;
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const num = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };

// Maç öncesi piyasa oranları (ESPN özetinden): [ev, beraberlik, deplasman, alt/üst çizgisi, üst oranı, alt oranı] — Amerikan oran biçimi
function oddsOf(s) {
  for (const o of [...(s?.odds || []), ...(s?.pickcenter || [])]) {
    const h = o.homeTeamOdds?.moneyLine, d = o.drawOdds?.moneyLine, a = o.awayTeamOdds?.moneyLine;
    if ([h, d, a].every(x => typeof x === 'number' && x !== 0)) return [h, d, a, o.overUnder ?? null, o.overOdds ?? null, o.underOdds ?? null];
  }
  return null;
}
// Maç özetini küçült: yalnızca modelin kullandığı alanlar
function slimSummary(s) {
  if (!s || !s.header) return null;
  const comp = s.header.competitions[0];
  const teams = {};
  for (const c of comp.competitors) teams[c.homeAway] = { id: c.team.id, score: num(c.score) };
  const stats = {};
  for (const t of s.boxscore?.teams || []) {
    const o = {}; for (const x of t.statistics || []) o[x.name] = num(x.displayValue);
    stats[t.team.id] = o;
  }
  const rosters = {};
  for (const r of s.rosters || []) {
    rosters[r.team.id] = {
      formation: r.formation || null,
      players: (r.roster || []).map(p => {
        const st = {}; for (const x of p.stats || []) if (x.value) st[x.name] = x.value;
        return {
          id: p.athlete?.id, name: p.athlete?.displayName, pos: p.position?.abbreviation || null, posName: p.position?.displayName || null,
          jersey: p.jersey, starter: !!p.starter, subIn: !!p.subbedIn, subOut: !!p.subbedOut, fp: p.formationPlace, st,
        };
      }),
    };
  }
  const events = (s.keyEvents || []).filter(e => e.team && e.type).map(e => ({
    t: e.type.type, text: e.type.text, min: e.clock?.displayValue || '', sec: e.clock?.value ?? null, period: e.period?.number ?? null,
    team: e.team.id, p: (e.participants || []).map(x => x.athlete?.id).filter(Boolean), pn: (e.participants || []).map(x => x.athlete?.displayName).filter(Boolean),
  }));
  return {
    id: s.header.id, date: comp.date, status: comp.status?.type?.name, teams, stats, rosters, events,
    venue: s.gameInfo?.venue?.fullName || null, city: s.gameInfo?.venue?.address?.city || null, attendance: s.gameInfo?.attendance || 0,
    referee: (s.gameInfo?.officials || [])[0]?.fullName || null,
  };
}

function slimEvent(e) {
  const c = e.competitions[0];
  const o = { id: e.id, date: e.date, status: c.status?.type?.name, league: e.league?.abbreviation || e.season?.slug || null, venue: c.venue?.fullName || null };
  for (const x of c.competitors) {
    const sc = x.score && typeof x.score === 'object' ? x.score.value : x.score;
    o[x.homeAway] = { id: x.team.id, name: x.team.displayName, abbr: x.team.abbreviation, score: sc == null ? null : num(sc) };
  }
  return o;
}

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// 0) Güncel sezonu ESPN'den oku (yeni sezon başladığında elle değişiklik gerekmez)
{
  const sb = await get(`${SITE}/tur.1/scoreboard`), y = sb?.leagues?.[0]?.season?.year;
  if (Number.isInteger(y) && y >= SEASON) { SEASON = y; PAST = [y - 1, y - 2, y - 3, y - 4]; }
  log('sezon', SEASON);
}

// 1) Takımlar
const teamsRaw = await cached('teams.json', `${SITE}/tur.1/teams`, { volatile: true });
const teams = teamsRaw.sports[0].leagues[0].teams.map(x => ({
  id: x.team.id, name: x.team.displayName, abbr: x.team.abbreviation, color: x.team.color, alt: x.team.alternateColor,
}));
log('takım', teams.length);

// 2) Bu sezon: sonuçlar, fikstür, tüm kulvarlar, kadro
const cur = await pool(teams, 6, async t => {
  const [res, fix, allRes, allFix, roster] = await Promise.all([
    cached(`sched_${t.id}_${SEASON}.json`, `${SITE}/tur.1/teams/${t.id}/schedule?season=${SEASON}`, { volatile: true }),
    cached(`fix_${t.id}_${SEASON}.json`, `${SITE}/tur.1/teams/${t.id}/schedule?season=${SEASON}&fixture=true`, { volatile: true }),
    cached(`all_${t.id}_${SEASON}.json`, `${SITE}/all/teams/${t.id}/schedule?season=${SEASON}`, { volatile: true }),
    cached(`allfix_${t.id}_${SEASON}.json`, `${SITE}/all/teams/${t.id}/schedule?season=${SEASON}&fixture=true`, { volatile: true }),
    cached(`roster_${t.id}.json`, `${SITE}/tur.1/teams/${t.id}/roster`, { volatile: true }),
  ]);
  return { t, res, fix, allRes, allFix, roster };
});

const matches = new Map();
const allComp = {};
const rosters = {};
for (const { t, res, fix, allRes, allFix, roster } of cur) {
  for (const src of [res, fix]) for (const e of src?.events || []) matches.set(e.id, slimEvent(e));
  const seen = new Map();
  for (const src of [allRes, allFix]) for (const e of src?.events || []) seen.set(e.id, slimEvent(e));
  allComp[t.id] = [...seen.values()].sort((a, b) => a.date.localeCompare(b.date));
  rosters[t.id] = (roster?.athletes || []).map(p => {
    const st = {};
    for (const c of p.statistics?.splits?.categories || []) for (const x of c.stats || []) st[x.name] = x.value;
    return {
      id: p.id, name: p.displayName, short: p.shortName, age: p.age ?? null, dob: p.dateOfBirth || null, nat: p.citizenship || null,
      pos: p.position?.abbreviation || null, posName: p.position?.displayName || null, jersey: p.jersey || null,
      heightIn: p.height || null, injuries: (p.injuries || []).map(i => ({ status: i.status, date: i.date, detail: i.details?.type || i.longComment || i.shortComment || null })),
      status: p.status?.type || null, st,
    };
  });
}
log('bu sezon maç', matches.size);

// 3) Geçmiş sezon skorları + tüm kulvarlardaki maç tarihleri (dinlenme süresi için)
const past = {}, restPast = {};
for (const y of PAST) {
  const lst = await cached(`teams_core_${y}.json`, `${CORE}/seasons/${y}/teams?limit=50`);
  const ids = (lst?.items || []).map(i => i.$ref.match(/teams\/(\d+)/)[1]);
  const m = new Map(); restPast[y] = {};
  await pool(ids, 6, async id => {
    const d = await cached(`sched_${id}_${y}.json`, `${SITE}/tur.1/teams/${id}/schedule?season=${y}`);
    for (const e of d?.events || []) m.set(e.id, slimEvent(e));
    const a = await cached(`all_${id}_${y}.json`, `${SITE}/all/teams/${id}/schedule?season=${y}`);
    restPast[y][id] = (a?.events || []).filter(e => !/Friendly/.test(e.league?.abbreviation || e.league?.name || '') && e.competitions?.[0]?.status?.type?.name === 'STATUS_FULL_TIME').map(e => [Date.parse(e.date), /Super Lig/.test(e.league?.abbreviation || e.league?.name || '') ? 1 : 0]).sort((p, q) => p[0] - q[0]);
  });
  past[y] = [...m.values()].filter(e => e.status === 'STATUS_FULL_TIME').sort((a, b) => a.date.localeCompare(b.date));
  log('sezon', y, 'takım', ids.length, 'maç', past[y].length);
}

// 4) Maç özetleri (bu sezon + geçen sezon)
const ODDS = {};
const played = [...matches.values()].filter(e => e.status === 'STATUS_FULL_TIME');
const need = [...played.map(e => e.id), ...past[PAST[0]].map(e => e.id)];
let done = 0, miss = 0;
const sums = {};
await pool(need, 8, async id => {
  const f = path.join(RAW, 'sum', `${id}.json`);
  let s = null;
  const fo = path.join(RAW, 'odds', `${id}.json`);
  if (fs.existsSync(f) && fs.existsSync(fo)) s = JSON.parse(fs.readFileSync(f, 'utf8'));
  else {
    const full = await get(`${SITE}/tur.1/summary?event=${id}`);
    s = slimSummary(full);
    if (s && s.status === 'STATUS_FULL_TIME') { fs.writeFileSync(f, JSON.stringify(s)); fs.writeFileSync(fo, JSON.stringify(oddsOf(full))); }
  }
  if (fs.existsSync(fo)) { const o = JSON.parse(fs.readFileSync(fo, 'utf8')); if (o) ODDS[id] = o; }
  if (s) sums[id] = s; else miss++;
  if (++done % 50 === 0) log('özet', done, '/', need.length);
});
log('özet tamam', Object.keys(sums).length, 'eksik', miss);
// yalnızca oran: daha eski sezonların oynanmış maçları (kalıcı önbellek) ve önümüzdeki 12 günün maçları (her çalıştırmada yenilenir)
{
  // eski sezon oranları yalnızca deneyler için gerekir (--tum-oranlar); olağan çalıştırmada indirilmez
  const old = process.argv.includes('--tum-oranlar') ? PAST.slice(1).flatMap(y => past[y].map(e => e.id)) : [], soon = [...matches.values()].filter(e => e.status !== 'STATUS_FULL_TIME' && Date.parse(e.date) - Date.now() < 12 * 86400000).map(e => e.id);
  await pool(old, 8, async id => { const fo = path.join(RAW, 'odds', `${id}.json`); let o;
    if (fs.existsSync(fo)) o = JSON.parse(fs.readFileSync(fo, 'utf8')); else { const full = await get(`${SITE}/tur.1/summary?event=${id}`); if (!full) return; o = oddsOf(full); fs.writeFileSync(fo, JSON.stringify(o)); }
    if (o) ODDS[id] = o; });
  await pool(soon, 6, async id => { const o = oddsOf(await get(`${SITE}/tur.1/summary?event=${id}`)); if (o) ODDS[id] = o; });
  log('oran', Object.keys(ODDS).length, 'yaklaşan maçta', soon.filter(id => ODDS[id]).length, '/', soon.length);
}

// ikili dosya indirme (logolar); PNG imzası doğrulanır
async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 500) return true;
  for (let i = 0; i < 3; i++) {
    try { await run('curl', ['-s', '-m', '40', '-A', 'Mozilla/5.0', '-o', file + '.tmp', url]);
      const b = fs.readFileSync(file + '.tmp'); if (b.length > 500 && b.subarray(1, 4).toString() === 'PNG') { fs.renameSync(file + '.tmp', file); return true; } } catch { /* yeniden dene */ }
    await new Promise(r => setTimeout(r, 700 * (i + 1)));
  }
  fs.rmSync(file + '.tmp', { force: true }); return false;
}

// 5) Puan durumu (doğrulama için)
const standings = await cached('standings.json', 'https://site.api.espn.com/apis/v2/sports/soccer/tur.1/standings', { volatile: true });
const table = (standings?.children?.[0]?.standings?.entries || []).map(e => {
  const o = { id: e.team.id }; for (const s of e.stats) o[s.name] = s.value; return o;
});

// 6) FotMob zenginleştirme (isteğe bağlı)
let fm = null;
try { fm = await fetchFotmob({ RAW, FRESH, log }); } catch (e) { log('FotMob hatası:', e.message); }
if (!fm) { try { const old = JSON.parse(fs.readFileSync(path.join(RAW, 'bundle.json'), 'utf8')); if (old.fm) { fm = old.fm; log('FotMob: önceki çekimin verisi kullanılıyor'); } } catch { /* önceki veri yok */ } }
// 7) Kulüp logoları: FotMob (192 px); FotMob yoksa ESPN
fs.mkdirSync(path.join(RAW, 'logos'), { recursive: true });
{
  let n = 0;
  if (fm) await pool(Object.keys(fm.teams), 4, async id => { if (await download(`https://images.fotmob.com/image_resources/logo/teamlogo/${id}.png`, path.join(RAW, 'logos', `fm_${id}.png`))) n++; });
  else await pool(teams, 4, async t => { if (await download(`https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png`, path.join(RAW, 'logos', `espn_${t.id}.png`))) n++; });
  log('logo', n);
}

fs.writeFileSync(path.join(RAW, 'bundle.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(), season: SEASON, teams, matches: [...matches.values()].sort((a, b) => a.date.localeCompare(b.date)),
  allComp, rosters, past, restPast, sums, odds: ODDS, table, fm,
}));
log('bundle yazıldı', (fs.statSync(path.join(RAW, 'bundle.json')).size / 1e6).toFixed(1), 'MB');
