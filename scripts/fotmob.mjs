// FotMob zenginleştirme katmanı: gerçek xG, şut haritası özetleri, oyuncu reytingleri, sakat/cezalı listesi,
// hakem, hava durumu, stadyum, piyasa değeri. Erişilemezse null döner; model ESPN verisiyle çalışmaya devam eder.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const BASE = 'https://www.fotmob.com/api/data';
const LEAGUE = 71;

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const { stdout } = await run('curl', ['-s', '--compressed', '-m', '60', '-A', UA, '-H', 'accept: application/json', '-w', '\n%{http_code}', url], { maxBuffer: 64 * 1024 * 1024 });
      const cut = stdout.lastIndexOf('\n'), code = stdout.slice(cut + 1).trim();
      if (code === '200') return JSON.parse(stdout.slice(0, cut));
      if (code === '404' || code === '401' || code === '403') return null;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 900 * (i + 1) ** 2));
  }
  return null;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }
const numOf = v => { if (v == null) return null; if (typeof v === 'number') return v; const m = /-?\d+(\.\d+)?/.exec(String(v)); return m ? +m[0] : null; };

const TEAM_KEYS = { expected_goals: 'xg', expected_goals_open_play: 'xgOpen', expected_goals_set_play: 'xgSet', expected_goals_non_penalty: 'npxg', expected_goals_on_target: 'xgot',
  big_chance: 'bc', big_chance_missed_title: 'bcm', touches_opp_box: 'tib', shots_inside_box: 'sib', shots_outside_box: 'sob', shots_woodwork: 'wood', interceptions: 'int',
  duel_won: 'dw', ground_duels_won: 'gdw', aerials_won: 'aw', dribbles_succeeded: 'drb', accurate_crosses: 'crs', long_balls_accurate: 'lb', opposition_half_passes: 'ohp' };
const PL_KEYS = { rating_title: 'r', minutes_played: 'min', goals: 'g', assists: 'a', expected_goals: 'xg', expected_goals_on_target_variant: 'xgot', expected_assists: 'xa', total_shots: 'sh',
  ShotsOnTarget: 'sot', chances_created: 'kp', big_chance_created_team_title: 'bcc', big_chance_missed_title: 'bcm', touches: 'tch', touches_opp_box: 'tib', passes_into_final_third: 'pft',
  accurate_passes: 'pas', dribbles_succeeded: 'drb', 'matchstats.headers.tackles': 'tkl', interceptions: 'int', recoveries: 'rec', clearances: 'clr', shot_blocks: 'blk', duel_won: 'dw', duel_lost: 'dl',
  aerials_won: 'aw', dispossessed: 'dsp', saves: 'sv', goals_conceded: 'gc', goals_prevented: 'gp', expected_goals_on_target_faced: 'xgotF' };

function refOf(info) {
  const r = info?.Referee; if (!r?.text) return null; const s = Object.fromEntries((r.stats || []).map(x => [x.type, x]));
  return { name: r.text, n: s.matches?.value ?? null, yc: s.yellowCards?.value ?? null, ycAvg: s.yellowCards?.average ?? null, rc: s.redCards?.value ?? null, pen: s.penalties?.value ?? null, fouls: s.fouls?.value ?? null, foulsAvg: s.fouls?.average ?? null };
}
const stadOf = info => info?.Stadium ? { name: info.Stadium.name, city: info.Stadium.city, cap: info.Stadium.capacity ?? null } : null;
const wxOf = w => w ? { t: w.temperature, wind: w.windSpeed, desc: w.description, key: w.localizedKey, rain: w.precipChance ?? null, pr: w.precipitation ?? null } : null;
function lineupOf(t) {
  if (!t) return null;
  const pl = (p, starter) => ({ id: String(p.id), name: p.name, shirt: p.shirtNumber != null ? String(p.shirtNumber) : null, pos: p.positionId ?? null, upos: p.usualPlayingPositionId ?? null, mv: p.marketValue ?? null, r: p.performance?.rating ?? null, sr: p.performance?.seasonRating ?? null, starter });
  return { id: String(t.id), formation: t.formation || null, coach: t.coach?.name || null, xiAge: t.averageStarterAge ?? null, xiValue: t.totalStarterMarketValue ?? null, rating: t.rating ?? null,
    players: [...(t.starters || []).map(p => pl(p, 1)), ...(t.subs || []).map(p => pl(p, 0))],
    out: (t.unavailable || []).map(p => ({ id: String(p.id), name: p.name, type: p.unavailability?.type || 'injury', ret: p.unavailability?.expectedReturn || null, mv: p.marketValue ?? null, sr: p.performance?.seasonRating ?? null })) };
}
function slimPlayed(d) {
  const c = d?.content; if (!c || !d.general?.finished) return null;
  const st = {};
  for (const g of c.stats?.Periods?.All?.stats || []) for (const s of g.stats || []) {
    const k = TEAM_KEYS[s.key]; if (!k || st[k]) continue; const raw = s.rawStats;
    st[k] = [numOf(raw?.[0]?.value ?? s.stats?.[0]), numOf(raw?.[1]?.value ?? s.stats?.[1])];
    if (raw?.[0]?.total != null) st[k + 'T'] = [raw[0].total, raw[1]?.total ?? null];
  }
  const players = [];
  for (const p of Object.values(c.playerStats || {})) {
    const o = { id: String(p.id), name: p.name, team: String(p.teamId), gk: p.isGoalkeeper ? 1 : 0 };
    for (const g of p.stats || []) for (const s of Object.values(g.stats || {})) { const k = PL_KEYS[s.key]; if (!k || o[k] != null) continue; const v = s.stat?.value; if (v == null || typeof v === 'boolean') continue; o[k] = v; if (s.stat.total != null) o[k + 'T'] = s.stat.total; }
    players.push(o);
  }
  const hId = String(d.general.homeTeam.id), aId = String(d.general.awayTeam.id), sh = { [hId]: {}, [aId]: {} };
  for (const s of c.shotmap?.shots || []) {
    if (s.isOwnGoal) continue; const t = sh[String(s.teamId)]; if (!t) continue; const xg = s.expectedGoals || 0;
    const sit = s.situation === 'Penalty' ? 'pen' : s.situation === 'FromCorner' ? 'corner' : s.situation === 'SetPiece' || s.situation === 'FreeKick' ? 'set' : s.situation === 'FastBreak' ? 'fast' : s.situation === 'ThrowInSetPiece' ? 'set' : 'open';
    t.n = (t.n || 0) + 1; t[sit] = (t[sit] || 0) + xg; t[sit + 'N'] = (t[sit + 'N'] || 0) + 1;
    if (s.shotType === 'Header') { t.headN = (t.headN || 0) + 1; t.head = (t.head || 0) + xg; }
    if (s.period === 'FirstHalf') t.h1 = (t.h1 || 0) + xg; else t.h2 = (t.h2 || 0) + xg;
    if (s.situation !== 'Penalty') t.dist = (t.dist || 0) + Math.hypot(105 - s.x, 34 - s.y);
    if (s.eventType === 'Goal') t[sit + 'G'] = (t[sit + 'G'] || 0) + 1;
  }
  for (const t of Object.values(sh)) for (const k of Object.keys(t)) t[k] = Math.round(t[k] * 1000) / 1000;
  const info = c.matchFacts?.infoBox;
  return { id: String(d.general.matchId), utc: d.general.matchTimeUTCDate, round: d.general.matchRound, h: hId, a: aId, score: (d.header?.teams || []).map(t => t.score), cov: d.general.coverageLevel,
    st, players, shots: sh, ref: refOf(info), att: info?.Attendance ?? null, stadium: stadOf(info), wx: wxOf(c.weather), lineup: [lineupOf(c.lineup?.homeTeam), lineupOf(c.lineup?.awayTeam)] };
}
function slimNext(d) {
  const c = d?.content; if (!c) return null; const info = c.matchFacts?.infoBox;
  return { id: String(d.general.matchId), utc: d.general.matchTimeUTCDate, round: d.general.matchRound, h: String(d.general.homeTeam.id), a: String(d.general.awayTeam.id),
    ref: refOf(info), stadium: stadOf(info), wx: wxOf(c.weather), lineup: [lineupOf(c.lineup?.homeTeam), lineupOf(c.lineup?.awayTeam)], lineupType: c.lineup?.lineupType || null };
}
function slimTeam(d) {
  if (!d?.details) return null; const sq = [];
  let coach = null;
  for (const g of d.squad?.squad || []) for (const m of g.members || []) {
    if (g.title === 'coach') { coach = m.name; continue; }
    sq.push({ id: String(m.id), name: m.name, shirt: m.shirtNumber != null ? String(m.shirtNumber) : null, role: m.role?.key || null, posDesc: m.positionIdsDesc || null, inj: m.injury ? (m.injury.expectedReturn || 'Belirsiz') : null,
      mv: m.transferValue ?? null, r: m.rating ?? null, age: m.age ?? null, nat: m.cname || null, h: m.height ?? null });
  }
  const v = d.overview?.venue, cap = (v?.statPairs || []).find(p => p[0] === 'Capacity')?.[1] ?? null;
  return { id: String(d.details.id), name: d.details.name, coach, squad: sq, venue: v?.widget?.name || null, cap };
}

export async function fetchFotmob({ RAW, FRESH, log }) {
  const dir = path.join(RAW, 'fm'); fs.mkdirSync(dir, { recursive: true });
  const listOf = d => (d?.fixtures?.allMatches || []).map(m => ({ id: String(m.id), round: +m.round || null, h: String(m.home.id), hn: m.home.name, a: String(m.away.id), an: m.away.name, utc: m.status?.utcTime, fin: !!m.status?.finished, canc: !!m.status?.cancelled }));
  const curL = await get(`${BASE}/leagues?id=${LEAGUE}`);
  if (!curL?.fixtures) { log('FotMob erişilemedi; zenginleştirme atlanıyor'); return null; }
  // güncel sezon + geriye dönük 4 sezon (xG verisi 2022-23'ten itibaren var)
  const season = curL.details?.selectedSeason, seasons = curL.allAvailableSeasons || [], i0 = Math.max(0, seasons.indexOf(season));
  const cur = listOf(curL), hist = {};
  for (const nm of seasons.slice(i0 + 1, i0 + 5)) {
    const f = path.join(dir, `league_${nm.replace('/', '-')}.json`);
    if (fs.existsSync(f)) hist[nm] = JSON.parse(fs.readFileSync(f, 'utf8'));
    else { const l = listOf(await get(`${BASE}/leagues?id=${LEAGUE}&season=${encodeURIComponent(nm)}`)); if (l.length) { hist[nm] = l; if (l.every(m => m.fin || m.canc)) fs.writeFileSync(f, JSON.stringify(l)); } }
  }
  const prev = hist[seasons[i0 + 1]] || [];
  log('FotMob maç listesi', season, cur.length, Object.entries(hist).map(([k, v]) => `${k}:${v.length}`).join(' '));

  const played = {}; let miss = 0, done = 0;
  const fin = [...Object.values(hist).flat(), ...cur].filter(m => m.fin);
  await pool(fin, 4, async m => {
    const f = path.join(dir, `m_${m.id}.json`); let s = null;
    if (fs.existsSync(f)) s = JSON.parse(fs.readFileSync(f, 'utf8'));
    else { s = slimPlayed(await get(`${BASE}/matchDetails?matchId=${m.id}`)); if (s && s.st.xg) fs.writeFileSync(f, JSON.stringify(s)); }
    if (s) played[m.id] = s; else miss++;
    if (++done % 200 === 0) log('FotMob maç', done, '/', fin.length);
  });
  // yaklaşan maçlar: ilk oynanmamış iki hafta + her takımın sıradaki maçı
  const up = cur.filter(m => !m.fin && !m.canc).sort((x, y) => x.utc.localeCompare(y.utc));
  const rounds = [...new Set(up.map(m => m.round))].slice(0, 2), want = new Map(), seen = new Set();
  for (const m of up) { if (rounds.includes(m.round)) want.set(m.id, m); for (const t of [m.h, m.a]) if (!seen.has(t)) { seen.add(t); want.set(m.id, m); } }
  const next = {};
  await pool([...want.values()], 4, async m => { const s = slimNext(await get(`${BASE}/matchDetails?matchId=${m.id}`)); if (s) next[m.id] = s; });
  const teamIds = [...new Set(cur.flatMap(m => [m.h, m.a]))], teams = {};
  await pool(teamIds, 4, async id => { const s = slimTeam(await get(`${BASE}/teams?id=${id}`)); if (s) teams[id] = s; });
  log('FotMob tamam: maç', Object.keys(played).length, 'eksik', miss, 'yaklaşan', Object.keys(next).length, 'takım', Object.keys(teams).length);
  return { season, cur, prev, hist, played, next, teams };
}
