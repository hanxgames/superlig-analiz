// Süper Lig tahmin motoru — raw/bundle.json → site/data.json
// Kullanım: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw/bundle.json'), 'utf8'));
const SEASON = B.season;
const DAY = 86400000;

// ───────────────────────── Takım kimlikleri ─────────────────────────
const TM = {
  '9078': ['Alanyaspor', 'ALN', '#F47B20', '#0B7A3B'],
  '132335': ['Amedspor', 'AMD', '#0B8F45', '#D71920'],
  '1895': ['Beşiktaş', 'BJK', '#16181D', '#FFFFFF'],
  '7656': ['Çaykur Rizespor', 'RİZ', '#0C7C43', '#1E5AA8'],
  '19267': ['Erzurumspor FK', 'ERZ', '#1D4FA8', '#FFFFFF'],
  '20729': ['Eyüpspor', 'EYP', '#6B2D8B', '#F5C400'],
  '436': ['Fenerbahçe', 'FB', '#0B2265', '#FFE600'],
  '432': ['Galatasaray', 'GS', '#A90432', '#FDB912'],
  '20070': ['Gaziantep FK', 'GFK', '#C8102E', '#1A1A1A'],
  '996': ['Gençlerbirliği', 'GB', '#D0021B', '#1A1A1A'],
  '789': ['Göztepe', 'GÖZ', '#E8B800', '#C8102E'],
  '7914': ['Başakşehir', 'BŞK', '#F26522', '#091453'],
  '6870': ['Kasımpaşa', 'KSP', '#1B3A8C', '#FFFFFF'],
  '995': ['Kocaelispor', 'KOC', '#0B8A43', '#1A1A1A'],
  '7648': ['Konyaspor', 'KON', '#1B8A2F', '#FFFFFF'],
  '11429': ['Samsunspor', 'SAM', '#D71920', '#FFFFFF'],
  '997': ['Trabzonspor', 'TS', '#7A1C3A', '#5BA4E6'],
  '132334': ['Çorum FK', 'ÇOR', '#C8102E', '#1A1A1A'],
};
const TEAM_IDS = B.teams.map(t => t.id);
// Listede olmayan (yeni yükselen) takımlar için ESPN adı ve nötr renklerle yedek kimlik
for (const t of B.teams) TM[t.id] ??= [t.name, (t.abbr || t.name).slice(0, 3).toLocaleUpperCase('tr'), '#' + (t.color && t.color !== '000000' ? t.color : '4B5A54'), '#' + (t.alt && t.alt !== '000000' ? t.alt : 'FFFFFF')];
const tname = id => TM[id]?.[0] || pastNames[id] || id;
const pastNames = {};

// ───────────────────────── Yardımcılar ─────────────────────────
const r2 = x => Math.round(x * 100) / 100;
const r3 = x => Math.round(x * 1000) / 1000;
const r1 = x => Math.round(x * 10) / 10;
const sum = a => a.reduce((s, x) => s + x, 0);
const mean = a => a.length ? sum(a) / a.length : 0;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const FACT = [1]; for (let i = 1; i < 20; i++) FACT[i] = FACT[i - 1] * i;
const pois = (k, l) => Math.exp(-l) * l ** k / FACT[k];
const MAXG = 9;
function scoreMatrix(lh, la, rho) {
  const m = []; let tot = 0;
  for (let i = 0; i <= MAXG; i++) { m[i] = []; for (let j = 0; j <= MAXG; j++) {
    let p = pois(i, lh) * pois(j, la);
    if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho;
    else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho;
    m[i][j] = Math.max(p, 0); tot += m[i][j];
  } }
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) m[i][j] /= tot;
  return m;
}
function outcome(lh, la, rho) {
  const m = scoreMatrix(lh, la, rho); let p1 = 0, px = 0, p2 = 0, o25 = 0, btts = 0;
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) {
    const p = m[i][j]; if (i > j) p1 += p; else if (i === j) px += p; else p2 += p;
    if (i + j > 2) o25 += p; if (i > 0 && j > 0) btts += p;
  }
  return { p1, px, p2, o25, btts, m };
}
function parseMin(s) { const m = /(\d+)'(?:\+(\d+))?/.exec(s || ''); return m ? { base: +m[1], extra: +(m[2] || 0) } : { base: 0, extra: 0 }; }
const band = (period, base) => period === 1 ? Math.min(2, Math.floor((Math.min(base, 45) - 1) / 15)) : 3 + Math.min(2, Math.floor((Math.min(Math.max(base, 46), 90) - 46) / 15));

// ───────────────────────── Maçları normalize et ─────────────────────────
const XG_PEN = 0.78;
const all = [];
function pushMatch(e, season) {
  if (e.status !== 'STATUS_FULL_TIME' || e.home.score == null) return;
  pastNames[e.home.id] ??= e.home.name; pastNames[e.away.id] ??= e.away.name;
  const m = { id: e.id, t: Date.parse(e.date), date: e.date, season, h: e.home.id, a: e.away.id, hg: e.home.score, ag: e.away.score, s: null };
  const s = B.sums[e.id];
  if (s) {
    const side = id => {
      const st = s.stats[id] || {};
      let penSc = 0, penSv = 0, penMs = 0, og = 0, h1 = 0; const goals = [];
      for (const ev of s.events) {
        if (ev.team !== id) continue;
        const mm = parseMin(ev.min);
        if (ev.t === 'penalty---scored') penSc++; else if (ev.t === 'penalty---saved') penSv++; else if (ev.t === 'penalty---missed') penMs++; else if (ev.t === 'own-goal') og++;
        if (ev.t === 'goal' || ev.t === 'penalty---scored' || ev.t === 'own-goal') {
          if (ev.period === 1) h1++;
          goals.push({ min: mm.base, extra: mm.extra, period: ev.period || (mm.base <= 45 ? 1 : 2), key: (ev.period || 1) * 10000 + (ev.sec ?? mm.base * 60), p: ev.p[0], pn: ev.pn[0], type: ev.t === 'goal' ? 'g' : ev.t === 'own-goal' ? 'og' : 'p' });
        }
      }
      const pens = penSc + penSv + penMs;
      const shots = st.totalShots || 0, sot = st.shotsOnTarget || 0, blk = st.blockedShots || 0;
      const sotNP = Math.max(0, sot - penSc - penSv), off = Math.max(0, shots - sot - blk);
      return { st, shots, sot, blk, sotNP, off, pens, penSc, og, h1, goals, xg: null, formation: s.rosters[id]?.formation || null };
    };
    m.s = { [m.h]: side(m.h), [m.a]: side(m.a) };
    m.ref = s.referee; m.venue = s.venue; m.events = s.events; m.ros = s.rosters;
    if (m.s[m.h].shots + m.s[m.a].shots === 0) m.s = null; // istatistiksiz (hükmen vb.)
  }
  all.push(m);
}
for (const y of Object.keys(B.past).sort()) for (const e of B.past[y]) pushMatch(e, +y);
for (const e of B.matches) pushMatch(e, SEASON);
all.sort((x, y) => x.t - y.t);
const cur = all.filter(m => m.season === SEASON);
const fixtures = B.matches.filter(e => e.status !== 'STATUS_FULL_TIME').map(e => ({ id: e.id, t: Date.parse(e.date), date: e.date, h: e.home.id, a: e.away.id, venue: e.venue, status: e.status })).sort((x, y) => x.t - y.t);
console.log('maç', all.length, 'bu sezon', cur.length, 'fikstür', fixtures.length);

// ───────────────────────── FotMob eşleştirme ─────────────────────────
const FM = B.fm || null;
const E2F_TEAM = {}, F2E_TEAM = {};
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
let fmMatchOf = () => null;
if (FM) {
  const histOf = FM.hist || (FM.prev ? { [`${SEASON - 1}/${SEASON}`]: FM.prev } : {});
  const fmAll = [...Object.entries(histOf).flatMap(([nm, l]) => l.map(m => ({ ...m, season: +nm.slice(0, 4) }))), ...FM.cur.map(m => ({ ...m, season: SEASON }))];
  const idx = new Map(); for (const m of fmAll) { const k = Math.round(Date.parse(m.utc) / 6e4); (idx.get(k) || idx.set(k, []).get(k)).push(m); }
  const votes = {};
  for (const e of [...Object.values(B.past).flat(), ...B.matches]) for (const m of idx.get(Math.round(Date.parse(e.date) / 6e4)) || []) {
    (votes[e.home.id] ??= {})[m.h] = (votes[e.home.id][m.h] || 0) + 1; (votes[e.away.id] ??= {})[m.a] = (votes[e.away.id][m.a] || 0) + 1; }
  for (const [e, v] of Object.entries(votes)) { const best = Object.entries(v).sort((a, b) => b[1] - a[1])[0]; if (best && !F2E_TEAM[best[0]]) { E2F_TEAM[e] = best[0]; F2E_TEAM[best[0]] = e; } }
  const pairIdx = new Map(fmAll.map(m => [`${m.season}|${F2E_TEAM[m.h]}|${F2E_TEAM[m.a]}`, m]));
  fmMatchOf = (season, h, a) => pairIdx.get(`${season}|${h}|${a}`) || null;
  console.log('FotMob takım eşleşmesi', Object.keys(E2F_TEAM).length, 'bu sezon eksik:', TEAM_IDS.filter(id => !E2F_TEAM[id]).map(id => TM[id][0]).join(',') || 'yok');
}

// ───────────────────────── Şut bazlı xG (regresyon) ─────────────────────────
function fitXG() {
  // Şut konumu verisi olmadığından xG, şut tiplerinin sabit kalite oranlarıyla (isabetli 1 : isabetsiz 0,20 : bloke 0,15)
  // tartılır; tek ölçek katsayısı toplam xG = toplam (penaltısız) gol olacak şekilde veriden kalibre edilir.
  const R = { off: 0.20, blk: 0.15 }; let g = 0, u = 0, n = 0;
  for (const m of all) if (m.s) for (const id of [m.h, m.a]) {
    const s = m.s[id]; g += (id === m.h ? m.hg : m.ag) - s.penSc - s.og; u += s.sotNP + R.off * s.off + R.blk * s.blk; n++;
  }
  const k = g / u;
  return { sot: k, off: k * R.off, blk: k * R.blk, n };
}
const XG = fitXG();
for (const m of all) if (m.s) for (const id of [m.h, m.a]) { const s = m.s[id]; s.xgp = XG.sot * s.sotNP + XG.off * s.off + XG.blk * s.blk + XG_PEN * s.pens; s.xg = s.xgp; }
// FotMob'un (Opta) şut bazlı gerçek xG'si varsa onu kullan; yoksa şut tipinden tahmin kalır
let FM_N = 0, FM_BAD = 0;
if (FM) for (const m of all) {
  const fmm = fmMatchOf(m.season, m.h, m.a), d = fmm && FM.played[fmm.id]; if (!d) continue;
  if (d.score?.[0] !== m.hg || d.score?.[1] !== m.ag) { FM_BAD++; continue; }
  m.fm = d; m.att = d.att ?? null; if (d.ref?.name) m.ref = d.ref.name; if (!m.s) continue; FM_N++;
  [m.h, m.a].forEach((id, i) => { const s = m.s[id], g = k => d.st[k]?.[i] ?? null;
    if (g('xg') != null) { s.xg = g('xg'); s.real = 1; }
    Object.assign(s, { bc: g('bc'), bcm: g('bcm'), tib: g('tib'), xgot: g('xgot'), xgOpen: g('xgOpen'), xgSet: g('xgSet'), int: g('int'), dw: g('dw'), aw: g('aw'), awT: d.st.awT?.[i] ?? null, drb: g('drb'), sib: g('sib'), shx: d.shots?.[E2F_TEAM[id]] || null }); });
}
console.log('gerçek xG eşleşen maç', FM_N, 'skor uyuşmazlığı', FM_BAD);
// Model alanları (maç düzeyi): x = xG, nx = penaltısız xG, pg = penaltı golü, xt = isabetli şut xG'si (xGOT)
for (const m of all) {
  const d = m.fm;
  if (d?.st?.xg && d.st.xg[0] != null) {
    const sh = [d.shots?.[d.h] || {}, d.shots?.[d.a] || {}], pn = sh.map(q => q.penN || 0);
    m.x = [d.st.xg[0], d.st.xg[1]]; m.nx = d.st.npxg?.[0] != null ? [d.st.npxg[0], d.st.npxg[1]] : m.x.map((x, i) => Math.max(0, x - XG_PEN * pn[i]));
    m.pg = sh.map(q => q.penG || 0); m.xt = d.st.xgot?.[0] != null ? [d.st.xgot[0], d.st.xgot[1]] : null;
  } else if (m.s) { const q = [m.s[m.h], m.s[m.a]]; m.x = q.map(z => z.xg); m.nx = q.map(z => Math.max(0, z.xg - XG_PEN * z.pens)); m.pg = q.map(z => z.penSc); m.xt = null; }
  else m.x = null;
}
console.log('xG verisi olan maç', all.filter(m => m.x).length, '/', all.length);
// Kadro değeri: takımın son 5 maçtaki ilk 11 piyasa değerinin (log) ortalaması; maçtan önce bilinen bir büyüklük
{
  const last = {}; const side = (m, i) => { const v = m.fm?.lineup?.[i]?.xiValue; return v > 0 ? Math.log(v / 1e6) : null; };
  const pre = id => { const a = last[id]; return a && a.length ? mean(a) : null; };
  for (const m of all) { m.mvx = [side(m, 0), side(m, 1)]; m.mv = [pre(m.h), pre(m.a)]; [m.h, m.a].forEach((id, i) => { const v = side(m, i); if (v != null) { (last[id] ??= []).push(v); if (last[id].length > 5) last[id].shift(); } }); }
  var MV_NOW = Object.fromEntries(Object.entries(last).map(([id, a]) => [id, a.length ? mean(a) : null]));
}
// Piyasa oranları → olasılık → beklenen gol (λ). Oran yoksa mk = null.
const impProb = ml => ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100);
function marketProbs(o) { const q = [impProb(o[0]), impProb(o[1]), impProb(o[2])], t = q[0] + q[1] + q[2]; return q.map(x => x / t); }
function lambdaFromMarket(o, rho = -0.08) {
  const p = marketProbs(o), f = (T, D) => outcome(Math.max(0.05, (T + D) / 2), Math.max(0.05, (T - D) / 2), rho);
  const solveD = T => { let lo = -T + 0.1, hi = T - 0.1; for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2, r = f(T, mid); if (r.p1 - r.p2 < p[0] - p[2]) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  const hasOU = o[3] != null && typeof o[4] === 'number' && typeof o[5] === 'number' && o[4] !== 0 && o[5] !== 0, pOver = hasOU ? impProb(o[4]) / (impProb(o[4]) + impProb(o[5])) : null;
  let lo = 1.2, hi = 5.5;
  for (let i = 0; i < 22; i++) { const T = (lo + hi) / 2, r = f(T, solveD(T)); let more;
    if (hasOU) { let ov = 0; for (let x = 0; x <= MAXG; x++) for (let y = 0; y <= MAXG; y++) if (x + y > o[3]) ov += r.m[x][y]; more = ov < pOver; } else more = r.px > p[1];
    if (more) lo = T; else hi = T; }
  const T = (lo + hi) / 2, D = solveD(T); return [Math.max(0.05, (T + D) / 2), Math.max(0.05, (T - D) / 2)];
}
const ODDS = B.odds || {};
for (const m of all) m.mk = ODDS[m.id] ? lambdaFromMarket(ODDS[m.id]) : null;
console.log('piyasa oranı olan maç', all.filter(m => m.mk).length, '/', all.length);
// Dinlenme: sezon → takım → tüm kulvarlardaki maç zamanları (hazırlık maçları hariç)
const REST = {};
for (const [y, v] of Object.entries(B.restPast || {})) { REST[y] = {}; for (const [id, arr] of Object.entries(v)) REST[y][id] = arr.map(x => x[0]); }
REST[SEASON] = {}; for (const [id, evs] of Object.entries(B.allComp || {})) REST[SEASON][id] = evs.filter(e => !/Friendly/.test(e.league || '')).map(e => Date.parse(e.date)).sort((a, b) => a - b);
const restOf = (season, id, t) => { const arr = REST[season]?.[id]; if (!arr) return null; let prev = null; for (const x of arr) { if (x < t - 3600e3) prev = x; else break; } return prev == null ? null : (t - prev) / DAY; };
console.log('xG katsayıları', XG);

// ───────────────────────── Elo ─────────────────────────
const ELO = { K: 22, H: 65, carry: 0.8, entry: 1410 };
const FIRST_SEASON = all[0].season;
function eloExpected(rh, ra) { return 1 / (1 + 10 ** (-(rh + ELO.H - ra) / 400)); }
function eloUpdate(elo, m) {
  const rh = elo[m.h], ra = elo[m.a], e = eloExpected(rh, ra), sc = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0, gd = Math.abs(m.hg - m.ag);
  const mult = gd <= 1 ? 1 : gd === 2 ? 1.5 : 1.75 + (gd - 3) / 8, d = ELO.K * mult * (sc - e);
  elo[m.h] = rh + d; elo[m.a] = ra - d;
}
function eloSeasonStart(elo, season, teamsIn) {
  for (const id of Object.keys(elo)) elo[id] = 1500 + ELO.carry * (elo[id] - 1500);
  for (const id of teamsIn) if (elo[id] == null) elo[id] = season === FIRST_SEASON ? 1500 : ELO.entry;
}
const seasonTeams = {};
for (const m of all) { (seasonTeams[m.season] ??= new Set()).add(m.h).add(m.a); }
seasonTeams[SEASON] = new Set(TEAM_IDS);
// Elo → gol farkı eğimi (yalnızca 2024 sezonu; test penceresinden önce)
let ELO_SLOPE = 0.55;
{
  const elo = {}; let sxy = 0, sxx = 0, curS = null;
  for (const m of all) {
    if (m.season !== curS) { curS = m.season; eloSeasonStart(elo, curS, seasonTeams[curS]); }
    if (m.season === FIRST_SEASON + 1) { const x = (elo[m.h] + ELO.H - elo[m.a]) / 100; sxy += x * (m.hg - m.ag); sxx += x * x; }
    eloUpdate(elo, m);
  }
  if (sxx > 0) ELO_SLOPE = sxy / sxx;
}
console.log('Elo eğimi (gol/100 puan)', r3(ELO_SLOPE));

// ───────────────────────── Dixon–Coles tipi Poisson reytingleri ─────────────────────────
// P: xi (günlük unutma), sd (sezon indirimi), wx (xG payı), np (penaltısız hedef), K (büzme), pa/pd (yeni yükselen önseli)
function fitDC(train, tNow, P, promoted, init = null) {
  const ids = new Set(); for (const m of train) { ids.add(m.h); ids.add(m.a); }
  const A = {}, D = {}; for (const id of ids) { A[id] = init?.A[id] ?? 1; D[id] = init?.D[id] ?? 1; }
  let pw = 0, pH = 0, pA = 0; const gkN = {}, gkD = {}, fiN = {}, fiD = {};
  const rows = train.map(m => {
    const w = Math.exp(-P.xi * (tNow - m.t) / DAY) * (P.sd ** Math.max(0, P.season - m.season)); let bh = m.hg, ba = m.ag;
    if (m.x) {
      if (P.np) { bh = (1 - P.wx) * (m.hg - m.pg[0]) + P.wx * m.nx[0]; ba = (1 - P.wx) * (m.ag - m.pg[1]) + P.wx * m.nx[1]; pw += w; pH += w * m.pg[0]; pA += w * m.pg[1]; }
      else { bh = (1 - P.wx) * m.hg + P.wx * m.x[0]; ba = (1 - P.wx) * m.ag + P.wx * m.x[1]; }
      fiN[m.h] = (fiN[m.h] || 0) + w * (m.hg - m.x[0]); fiD[m.h] = (fiD[m.h] || 0) + w; fiN[m.a] = (fiN[m.a] || 0) + w * (m.ag - m.x[1]); fiD[m.a] = (fiD[m.a] || 0) + w;
      if (m.xt) { gkN[m.h] = (gkN[m.h] || 0) + w * (m.xt[1] - m.ag); gkD[m.h] = (gkD[m.h] || 0) + w; gkN[m.a] = (gkN[m.a] || 0) + w * (m.xt[0] - m.hg); gkD[m.a] = (gkD[m.a] || 0) + w; }
    }
    return { h: m.h, a: m.a, w, bh, ba };
  });
  let gamma = init?.gamma ?? 1.25, c = init?.c ?? 1.2; const K = P.K ?? 4, pa = P.pa ?? 0.85, pd = P.pd ?? 1.15;
  for (let it = 0, n = init ? 10 : 40; it < n; it++) {
    // sıralı (Gauss–Seidel) güncelleme: önce hücum, sonra savunma, sonra saha avantajı ve taban
    const nA = {}, dA = {}, nD = {}, dD = {};
    for (const id of ids) { const pr = promoted.has(id); nA[id] = K * (pr ? pa : 1); dA[id] = K; nD[id] = K * (pr ? pd : 1); dD[id] = K; }
    for (const r of rows) { nA[r.h] += r.w * r.bh; dA[r.h] += r.w * c * gamma * D[r.a]; nA[r.a] += r.w * r.ba; dA[r.a] += r.w * c * D[r.h]; }
    for (const id of ids) A[id] = nA[id] / dA[id];
    for (const r of rows) { nD[r.a] += r.w * r.bh; dD[r.a] += r.w * c * gamma * A[r.h]; nD[r.h] += r.w * r.ba; dD[r.h] += r.w * c * A[r.a]; }
    for (const id of ids) D[id] = nD[id] / dD[id];
    let la = 0, ld = 0, k = 0; for (const id of ids) { la += Math.log(A[id]); ld += Math.log(D[id]); k++; }
    const ga = Math.exp(la / k), gd = Math.exp(ld / k);
    for (const id of ids) { A[id] /= ga; D[id] /= gd; }
    let ng = 0, dg = 0, nc = 0, dc = 0;
    for (const r of rows) { ng += r.w * r.bh; dg += r.w * A[r.h] * D[r.a]; nc += r.w * r.ba; dc += r.w * A[r.a] * D[r.h]; }
    c = nc / dc; gamma = (ng / dg) / c;
  }
  const KS = 6, gk = {}, fin = {}; for (const id of ids) { gk[id] = (gkN[id] || 0) / ((gkD[id] || 0) + KS); fin[id] = (fiN[id] || 0) / ((fiD[id] || 0) + KS); }
  return { A, D, gamma, c, pen: P.np && pw ? [pH / pw, pA / pw] : [0, 0], gk, fin };
}

// son maç listeleri (form, saha karakteri)
function teamHistory(list) { const H = {}; for (const m of list) { (H[m.h] ??= []).push(m); (H[m.a] ??= []).push(m); } return H; }
const FORM_W = [0.3, 0.25, 0.2, 0.15, 0.1];
function formResid(dc, hist, id, P, season) {
  const ms = (hist[id] || []).filter(m => m.season === season).slice(-5).reverse();
  if (ms.length < 3) return { att: 0, def: 0 };
  let att = 0, def = 0, ws = 0;
  ms.forEach((m, i) => {
    const home = m.h === id, opp = home ? m.a : m.h; if (!dc.A[opp] || !dc.A[id]) return;
    const muF = (home ? dc.c * dc.gamma * dc.A[id] * dc.D[opp] : dc.c * dc.A[id] * dc.D[opp]) + dc.pen[home ? 0 : 1];
    const muA = (home ? dc.c * dc.A[opp] * dc.D[id] : dc.c * dc.gamma * dc.A[opp] * dc.D[id]) + dc.pen[home ? 1 : 0];
    const gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg;
    const bf = m.x ? 0.5 * gf + 0.5 * m.x[home ? 0 : 1] : gf, ba = m.x ? 0.5 * ga + 0.5 * m.x[home ? 1 : 0] : ga;
    att += FORM_W[i] * (bf - muF); def += FORM_W[i] * (ba - muA); ws += FORM_W[i];
  });
  return { att: att / ws, def: def / ws };
}
function venueChar(dc, hist, id, home, tNow) {
  // takıma özgü iç saha / deplasman sapması (güçlü büzme)
  const K = 12; let nf = K, df = K, na = K, da = K;
  for (const m of hist[id] || []) {
    if ((m.h === id) !== home || tNow - m.t > 500 * DAY) continue;
    const opp = home ? m.a : m.h; if (!dc.A[opp] || !dc.A[id]) continue;
    const muF = home ? dc.c * dc.gamma * dc.A[id] * dc.D[opp] : dc.c * dc.A[id] * dc.D[opp];
    const muA = home ? dc.c * dc.A[opp] * dc.D[id] : dc.c * dc.gamma * dc.A[opp] * dc.D[id];
    const w = Math.exp(-0.003 * (tNow - m.t) / DAY);
    nf += w * (home ? m.hg : m.ag); df += w * muF; na += w * (home ? m.ag : m.hg); da += w * muA;
  }
  return { att: nf / df, def: na / da };
}

// Temel tahmin: adım adım λ (faktör şelalesi için her adım saklanır). Adımlar STEP_KEYS sırasındadır.
const STEP_KEYS = ['base', 'rating', 'home', 'value', 'elo', 'form', 'venue', 'rest', 'calib', 'market'];
const STEP_LABEL = { base: 'Lig ortalaması', rating: 'Hücum–savunma gücü', home: 'Saha avantajı', value: 'Kadro değeri', elo: 'Elo düzeltmesi', form: 'Form (son 5 maç)', venue: 'Takıma özgü saha etkisi', rest: 'Dinlenme ve takvim', calib: 'Kalibrasyon', market: 'Piyasa oranı' };
const restMul = (d, r) => d == null || !r ? [1, 1] : d < 3.5 ? [1 - r, 1 + r] : d < 4.5 ? [1 - r / 2, 1 + r / 2] : [1, 1];
function predictSteps(S, h, a, P, tNow, ctx = {}) {
  const { dc, elo, hist } = S; const steps = [], [pH, pA] = dc.pen, rec = () => steps.push([lh + pH, la + pA]);
  const Ah = dc.A[h] ?? (P.pa ?? 0.85), Dh = dc.D[h] ?? (P.pd ?? 1.15), Aa = dc.A[a] ?? (P.pa ?? 0.85), Da = dc.D[a] ?? (P.pd ?? 1.15);
  const base = dc.c * Math.sqrt(dc.gamma), G = 1.4; let lh = base, la = base; rec();
  // hücum–savunma gücü (+ isteğe bağlı bitiricilik ve kaleci düzeltmesi)
  lh = base * Ah * Da * Math.exp(((P.fin || 0) * (dc.fin[h] || 0) - (P.gk || 0) * (dc.gk[a] || 0)) / G);
  la = base * Aa * Dh * Math.exp(((P.fin || 0) * (dc.fin[a] || 0) - (P.gk || 0) * (dc.gk[h] || 0)) / G); rec();
  lh *= Math.sqrt(dc.gamma); la /= Math.sqrt(dc.gamma); rec();
  { const q = P.mvx && ctx.mvx && ctx.mvx[0] != null && ctx.mvx[1] != null && ctx.mv && ctx.mv[0] != null && ctx.mv[1] != null ? [0, 1].map(i => (1 - P.mvx) * ctx.mv[i] + P.mvx * ctx.mvx[i]) : ctx.mv;
    if (P.mv && q && q[0] != null && q[1] != null) { const k = Math.exp(P.mv * clamp(q[0] - q[1], -3, 3) / 2); lh *= k; la /= k; } } rec();
  if (P.wElo) { const T = lh + la, D0 = lh - la, De = ELO_SLOPE * ((elo[h] ?? ELO.entry) + ELO.H - (elo[a] ?? ELO.entry)) / 100, D1 = (1 - P.wElo) * D0 + P.wElo * De;
    lh = Math.max(0.2, (T + D1) / 2); la = Math.max(0.2, (T - D1) / 2); } rec();
  if (P.phi) { const fh = formResid(dc, hist, h, P, P.season), fa = formResid(dc, hist, a, P, P.season);
    lh *= Math.exp(P.phi * clamp(fh.att + fa.def, -2, 2)); la *= Math.exp(P.phi * clamp(fa.att + fh.def, -2, 2)); } rec();
  if (P.venue) { const vh = venueChar(dc, hist, h, true, tNow), va = venueChar(dc, hist, a, false, tNow);
    lh *= vh.att * va.def; la *= va.att * vh.def; } rec();
  if (P.rest && ctx.rest) { const mh = restMul(ctx.rest[0], P.rest), ma = restMul(ctx.rest[1], P.rest); lh *= mh[0] * ma[1]; la *= ma[0] * mh[1]; } rec();
  if (P.sharp && P.sharp !== 1) { const T = lh + la + pH + pA, D1 = P.sharp * (lh + pH - la - pA); lh = Math.max(0.15, (T + D1) / 2 - pH); la = Math.max(0.15, (T - D1) / 2 - pA); } rec();
  if (P.wm && ctx.mk) { lh = (1 - P.wm) * (lh + pH) + P.wm * ctx.mk[0] - pH; la = (1 - P.wm) * (la + pA) + P.wm * ctx.mk[1] - pA; } rec();
  return steps;
}

// ───────────────────────── Geriye dönük test (walk-forward) + parametre seçimi ─────────────────────────
// İlk sezon ısınma; test ikinci sezonun 7. haftasından başlar. Ayar = eski sezonlar, doğrulama = son iki sezon.
const BT_START = all.filter(m => m.season === FIRST_SEASON + 1)[60]?.t ?? all.filter(m => m.season === SEASON - 1)[60]?.t ?? 0;
const btMatches = all.filter(m => m.t >= BT_START);
const VALID_FROM = SEASON - 1;
const promotedOf = season => { const prev = seasonTeams[season - 1] || new Set(); return new Set([...seasonTeams[season]].filter(id => !prev.has(id))); };
function eloTimeline() { // her maç öncesi Elo anlık görüntüsü
  const elo = {}, snap = new Map(); let curS = null;
  for (const m of all) { if (m.season !== curS) { curS = m.season; eloSeasonStart(elo, curS, seasonTeams[curS]); } snap.set(m.id, { [m.h]: elo[m.h], [m.a]: elo[m.a] }); eloUpdate(elo, m); }
  if (curS !== SEASON) eloSeasonStart(elo, SEASON, seasonTeams[SEASON]);
  return { snap, final: elo };
}
const ELO_TL = eloTimeline();
const dayKey = t => Math.floor(t / DAY);
const fitKey = P => [P.xi, P.wx, P.sd, P.np || 0, P.K ?? 4, P.pa ?? 0.85, P.pd ?? 1.15].join('|');
const FITS = new Map();
function walk(fitP) { // uyum parametreleri başına her maç günü için DC uyumu (önceki günün çözümünden ısınarak)
  const key = fitKey(fitP); if (FITS.has(key)) return FITS.get(key);
  const fits = new Map(); let lastKey = null, dc = null, lastSeason = null;
  for (const m of btMatches) {
    const k = dayKey(m.t);
    if (k !== lastKey) {
      const train = all.filter(x => x.t < k * DAY && x.season >= m.season - 2);
      dc = fitDC(train, m.t, { ...fitP, season: m.season }, promotedOf(m.season), m.season === lastSeason ? dc : null); lastKey = k; lastSeason = m.season;
      fits.set(k, { dc, hist: teamHistory(train) });
    }
  }
  FITS.set(key, fits); return fits;
}
function evaluate(P, rho = -0.05, collect = null) {
  const fits = walk(P), acc = () => ({ rps: 0, ll: 0, brier: 0, acc: 0, n: 0 }), R = { all: acc(), tune: acc(), valid: acc() };
  for (const m of btMatches) {
    const f = fits.get(dayKey(m.t)), S = { dc: f.dc, hist: f.hist, elo: ELO_TL.snap.get(m.id) };
    const st = predictSteps(S, m.h, m.a, { ...P, season: m.season }, m.t, { rest: P.rest ? [restOf(m.season, m.h, m.t), restOf(m.season, m.a, m.t)] : null, mv: m.mv, mvx: m.mvx, mk: m.mk }), [lh, la] = st[st.length - 1];
    const o = outcome(lh, la, rho), res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2, p = [o.p1, o.px, o.p2];
    const c1 = p[0] - (res === 0 ? 1 : 0), c2 = p[0] + p[1] - (res <= 1 ? 1 : 0), hit = p.indexOf(Math.max(...p)) === res ? 1 : 0;
    for (const g of [R.all, m.season >= VALID_FROM ? R.valid : R.tune]) { g.rps += (c1 * c1 + c2 * c2) / 2; g.ll -= Math.log(Math.max(p[res], 1e-9)); g.brier += p.reduce((q, x, i) => q + (x - (i === res ? 1 : 0)) ** 2, 0); g.acc += hit; g.n++; }
    if (collect) collect.push({ m, lh, la, o, res, p });
  }
  for (const g of Object.values(R)) if (g.n) { g.rps /= g.n; g.ll /= g.n; g.brier /= g.n; g.acc /= g.n; }
  return R;
}
const BASE_P = { xi: 0.005, wx: 0.6, sd: 0.6, wElo: 0, phi: 0.06, venue: 0, np: 0, gk: 0, fin: 0, rest: 0, sharp: 1, K: 4, pa: 0.85, pd: 1.15, mv: 0, wm: 0 };
if (process.env.DENEY) { const X = await import('./deney.mjs'); if (process.env.DENEY === 'skor') X.runScoreExperiments({ evaluate, BASE_P, VALID_FROM, MAXG, pois }); else X.runExperiments({ evaluate, BASE_P, btMatches, VALID_FROM, outcome }); process.exit(0); }
// Üretim ayarı: deneylerde (scripts/deney.mjs) kazanç veren eksenlerde küçük bir ızgara; diğer faktörler kapalı kalır
let best = null; const gridLog = [];
for (const wx of [0.6, 0.8]) for (const phi of [0.06, 0.12]) for (const mv of [0.15, 0.2, 0.25]) {
  const P = { ...BASE_P, wx, phi, mv }, e = evaluate(P).all;
  gridLog.push({ wx, phi, mv, rps: e.rps, acc: e.acc });
  if (!best || e.rps < best.e.rps) best = { P, e };
}
gridLog.sort((a, b) => a.rps - b.rps);
console.log('ızgara', gridLog.map(g => `wx ${g.wx} form ${g.phi} değer ${g.mv}: RPS ${g.rps.toFixed(4)} isabet %${(g.acc * 100).toFixed(1)}`).join('\n'));
// RPS'si en iyiye çok yakın (0,0005 içinde) ayarlar istatistiksel olarak ayırt edilemez; bunlar arasından isabeti en yüksek olan seçilir
{ const near = gridLog.filter(g => g.rps <= gridLog[0].rps + 0.0005).sort((a, b) => b.acc - a.acc || a.rps - b.rps)[0]; best = { P: { ...BASE_P, wx: near.wx, phi: near.phi, mv: near.mv } }; }
const P = best.P;
// rho: skor olabilirliğini maksimize et
let RHO = -0.05;
{
  const col = []; evaluate(P, 0, col); let bestLL = -Infinity;
  for (let rho = -0.18; rho <= 0.061; rho += 0.01) {
    let ll = 0; for (const c of col) { const m = scoreMatrix(c.lh, c.la, rho); ll += Math.log(Math.max(m[Math.min(c.m.hg, MAXG)][Math.min(c.m.ag, MAXG)], 1e-9)); }
    if (ll > bestLL) { bestLL = ll; RHO = Math.round(rho * 100) / 100; }
  }
}
const btCol = []; const btR = evaluate(P, RHO, btCol), btRes = btR.all;
console.log('seçilen', P, 'rho', RHO, 'RPS', r3(btRes.rps), 'isabet', r3(btRes.acc), 'n', btRes.n, '| doğrulama (son iki sezon) RPS', r3(btR.valid.rps), 'isabet', r3(btR.valid.acc), 'n', btR.valid.n);
// kıyas modelleri
function baseline() {
  // lig frekansı tabanı (sabit olasılık) ve "hep ev sahibi"
  const prior = all.filter(m => m.t < BT_START); const f = [0, 0, 0]; for (const m of prior) f[m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2]++;
  const p = f.map(x => x / prior.length); let rps = 0, hit = 0;
  for (const c of btCol) { const c1 = p[0] - (c.res === 0 ? 1 : 0), c2 = p[0] + p[1] - (c.res <= 1 ? 1 : 0); rps += (c1 * c1 + c2 * c2) / 2; if (c.res === 0) hit++; }
  return { rps: rps / btCol.length, acc: hit / btCol.length, p };
}
const BASE = baseline();
const calib = [[0, .35], [.35, .45], [.45, .55], [.55, .65], [.65, 1.01]].map(([lo, hi]) => {
  const xs = btCol.filter(c => { const mx = Math.max(...c.p); return mx >= lo && mx < hi; });
  return { lo, hi, n: xs.length, pred: r3(mean(xs.map(c => Math.max(...c.p)))), hit: r3(mean(xs.map(c => c.p.indexOf(Math.max(...c.p)) === c.res ? 1 : 0))) };
});
const btOU = mean(btCol.map(c => ((c.o.o25 > 0.5) === (c.m.hg + c.m.ag > 2)) ? 1 : 0));
const btBTTS = mean(btCol.map(c => ((c.o.btts > 0.5) === (c.m.hg > 0 && c.m.ag > 0)) ? 1 : 0));
const btScore = mean(btCol.map(c => { let bi = 0, bj = 0, bp = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (c.o.m[i][j] > bp) { bp = c.o.m[i][j]; bi = i; bj = j; } return bi === c.m.hg && bj === c.m.ag ? 1 : 0; }));
const btBySeason = [...new Set(btCol.map(c => c.m.season))].sort().map(s => { const xs = btCol.filter(c => c.m.season === s); return { season: s, n: xs.length, acc: r3(mean(xs.map(c => c.p.indexOf(Math.max(...c.p)) === c.res ? 1 : 0))), rps: r3(mean(xs.map(c => { const c1 = c.p[0] - (c.res === 0 ? 1 : 0), c2 = c.p[0] + c.p[1] - (c.res <= 1 ? 1 : 0); return (c1 * c1 + c2 * c2) / 2; }))) }; });
const preById = new Map(btCol.map(c => [c.m.id, c]));

// ───────────────────────── Güncel durum (tüm veriye uyum) ─────────────────────────
const NOW = Math.max(Date.parse(B.fetchedAt), cur.length ? cur[cur.length - 1].t : 0);
const trainNow = all.filter(m => m.season >= SEASON - 2);
const DC = fitDC(trainNow, NOW, { ...P, season: SEASON }, promotedOf(SEASON));
const HIST = teamHistory(trainNow);
const STATE = { dc: DC, elo: ELO_TL.final, hist: HIST };
const PP = { ...P, season: SEASON };

// ───────────────────────── Lig ortalamaları ─────────────────────────
const curS = cur.filter(m => m.s);
const LG = (() => {
  const n = cur.length, ns = curS.length * 2;
  const tot = k => sum(curS.map(m => (m.s[m.h].st[k] || 0) + (m.s[m.a].st[k] || 0)));
  const h1 = sum(curS.map(m => m.s[m.h].h1 + m.s[m.a].h1)), gAll = sum(curS.map(m => m.hg + m.ag));
  const bands = [0, 0, 0, 0, 0, 0]; for (const m of curS) for (const id of [m.h, m.a]) for (const g of m.s[id].goals) bands[band(g.period, g.min)]++;
  return {
    matches: n, goals: r2(sum(cur.map(m => m.hg + m.ag)) / n), homeGoals: r2(sum(cur.map(m => m.hg)) / n), awayGoals: r2(sum(cur.map(m => m.ag)) / n),
    homeWin: r3(mean(cur.map(m => m.hg > m.ag ? 1 : 0))), draw: r3(mean(cur.map(m => m.hg === m.ag ? 1 : 0))), awayWin: r3(mean(cur.map(m => m.hg < m.ag ? 1 : 0))),
    o25: r3(mean(cur.map(m => m.hg + m.ag > 2 ? 1 : 0))), btts: r3(mean(cur.map(m => m.hg > 0 && m.ag > 0 ? 1 : 0))),
    corners: r2(tot('wonCorners') / ns), yellows: r2(tot('yellowCards') / ns), reds: r3(tot('redCards') / ns), fouls: r2(tot('foulsCommitted') / ns),
    shots: r2(tot('totalShots') / ns), sot: r2(tot('shotsOnTarget') / ns), xg: r2(sum(curS.map(m => m.s[m.h].xg + m.s[m.a].xg)) / ns),
    h1Share: r3(h1 / Math.max(1, gAll)), bands,
    homeCorners: r2(sum(curS.map(m => m.s[m.h].st.wonCorners || 0)) / curS.length), awayCorners: r2(sum(curS.map(m => m.s[m.a].st.wonCorners || 0)) / curS.length),
    homeShots: r2(sum(curS.map(m => m.s[m.h].shots)) / curS.length), awayShots: r2(sum(curS.map(m => m.s[m.a].shots)) / curS.length),
    homeYellows: r2(sum(curS.map(m => m.s[m.h].st.yellowCards || 0)) / curS.length), awayYellows: r2(sum(curS.map(m => m.s[m.a].st.yellowCards || 0)) / curS.length),
  };
})();

// ───────────────────────── Puan durumu ─────────────────────────
const deductions = Object.fromEntries(B.table.map(r => [r.id, Math.abs(r.deductions || 0)]));
function tableFrom(ms) {
  const T = {}; for (const id of TEAM_IDS) T[id] = { id, mp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: -(deductions[id] || 0) };
  for (const m of ms) { const H = T[m.h], A = T[m.a]; H.mp++; A.mp++; H.gf += m.hg; H.ga += m.ag; A.gf += m.ag; A.ga += m.hg;
    if (m.hg > m.ag) { H.w++; A.l++; H.pts += 3; } else if (m.hg < m.ag) { A.w++; H.l++; A.pts += 3; } else { H.d++; A.d++; H.pts++; A.pts++; } }
  return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
}
const TABLE = tableFrom(cur); const POS = Object.fromEntries(TABLE.map((r, i) => [r.id, i + 1]));
const top6 = new Set(TABLE.slice(0, 6).map(r => r.id)), bot6 = new Set(TABLE.slice(-6).map(r => r.id));

// ───────────────────────── Takım profilleri ─────────────────────────
function xptsOf(xf, xa) { const o = outcome(Math.max(xf, 0.05), Math.max(xa, 0.05), 0); return 3 * o.p1 + o.px; }
function agg(id, ms) {
  const o = { mp: ms.length }; if (!ms.length) return o;
  let w = 0, d = 0, l = 0, gf = 0, ga = 0, cs = 0, fts = 0, btts = 0, o15 = 0, o25 = 0, o35 = 0, h1f = 0, h1a = 0, htW = 0, htD = 0, htL = 0;
  let sf = 0, sfPts = 0, cf = 0, cfPts = 0, leadLost = 0, behindWon = 0, late_f = 0, late_a = 0, goalMinSum = 0, goalMinN = 0, xpts = 0, ns = 0;
  const S = {}; const add = (k, v) => { S[k] = (S[k] || 0) + (v || 0); }; const bF = [0, 0, 0, 0, 0, 0], bA = [0, 0, 0, 0, 0, 0];
  for (const m of ms) {
    const home = m.h === id, opp = home ? m.a : m.h, f = home ? m.hg : m.ag, a = home ? m.ag : m.hg, pts = f > a ? 3 : f === a ? 1 : 0;
    if (pts === 3) w++; else if (pts === 1) d++; else l++; gf += f; ga += a;
    if (a === 0) cs++; if (f === 0) fts++; if (f > 0 && a > 0) btts++; if (f + a > 1) o15++; if (f + a > 2) o25++; if (f + a > 3) o35++;
    if (!m.s) continue; ns++;
    const me = m.s[id], op = m.s[opp];
    h1f += me.h1; h1a += op.h1; if (me.h1 > op.h1) htW++; else if (me.h1 === op.h1) htD++; else htL++;
    for (const k of ['totalShots', 'shotsOnTarget', 'blockedShots', 'wonCorners', 'possessionPct', 'accuratePasses', 'totalPasses', 'effectiveTackles', 'totalTackles', 'totalClearance', 'foulsCommitted', 'yellowCards', 'redCards', 'offsides', 'saves']) { add(k, me.st[k]); add('opp_' + k, op.st[k]); }
    add('xg', me.xg); add('xga', op.xg); add('pens', me.pens); add('pensA', op.pens); add('penSc', me.penSc); add('og', me.og);
    if (me.bc != null) { add('nfm', 1); for (const k of ['bc', 'bcm', 'tib', 'xgot', 'xgSet', 'xgOpen', 'int', 'dw', 'aw', 'awT', 'drb', 'sib']) { add('f_' + k, me[k]); add('fo_' + k, op[k]); }
      add('f_head', me.shx?.headN); add('f_fast', me.shx?.fast); add('f_dist', me.shx?.dist); add('f_shn', (me.shx?.n || 0) - (me.shx?.penN || 0)); }
    xpts += xptsOf(me.xg, op.xg);
    // gol zamanlaması ve maç akışı
    const tl = [...me.goals.map(g => ({ ...g, mine: true })), ...op.goals.map(g => ({ ...g, mine: false }))].sort((x, y) => x.key - y.key);
    let cf_ = 0, ca_ = 0, led = false, trailed = false;
    tl.forEach((g, i) => {
      const b = band(g.period, g.min); if (g.mine) { bF[b]++; cf_++; goalMinSum += Math.min(g.min, 90); goalMinN++; if (b === 5) late_f++; } else { bA[b]++; ca_++; if (b === 5) late_a++; }
      if (i === 0) { if (g.mine) { sf++; sfPts += pts; } else { cf++; cfPts += pts; } }
      if (cf_ > ca_) led = true; if (ca_ > cf_) trailed = true;
    });
    if (led && pts < 3) leadLost += 3 - pts; if (trailed && pts > 0) behindWon += pts;
  }
  const n = ms.length, q = Math.max(ns, 1), pm = k => (S[k] || 0) / q;
  Object.assign(o, {
    w, d, l, gf, ga, gd: gf - ga, pts: 3 * w + d, ppg: r2((3 * w + d) / n), gfpm: r2(gf / n), gapm: r2(ga / n),
    xgf: r2(pm('xg')), xga: r2(pm('xga')), xgd: r2(pm('xg') - pm('xga')), xgfT: r1(S.xg || 0), xgaT: r1(S.xga || 0),
    finish: r1(gf - (S.xg || 0)), gkOver: r1((S.xga || 0) - ga),
    shots: r1(pm('totalShots')), sot: r1(pm('shotsOnTarget')), shotAcc: r3((S.shotsOnTarget || 0) / Math.max(1, S.totalShots)), conv: r3(gf / Math.max(1, S.totalShots)),
    sotConv: r3(gf / Math.max(1, S.shotsOnTarget)), blk: r1(pm('blockedShots')), shotsA: r1(pm('opp_totalShots')), sotA: r1(pm('opp_shotsOnTarget')),
    convA: r3(ga / Math.max(1, S.opp_totalShots)), corners: r1(pm('wonCorners')), cornersA: r1(pm('opp_wonCorners')),
    poss: r1(pm('possessionPct')), passAcc: S.totalPasses ? r3(S.accuratePasses / S.totalPasses) : null, passes: S.totalPasses ? Math.round(pm('totalPasses')) : null,
    tackles: S.totalTackles ? r1(pm('totalTackles')) : null, tackleAcc: S.totalTackles ? r3(S.effectiveTackles / S.totalTackles) : null, clear: S.totalClearance ? r1(pm('totalClearance')) : null,
    fouls: r1(pm('foulsCommitted')), foulsA: r1(pm('opp_foulsCommitted')), yc: r2(pm('yellowCards')), rc: S.redCards || 0, ycA: r2(pm('opp_yellowCards')), ycT: S.yellowCards || 0,
    offs: r1(pm('offsides')), saves: r1(pm('saves')), savePct: r3((S.saves || 0) / Math.max(1, S.opp_shotsOnTarget)),
    pens: S.pens || 0, pensA: S.pensA || 0, penSc: S.penSc || 0,
    cs, csPct: r3(cs / n), fts, ftsPct: r3(fts / n), btts: r3(btts / n), o15: r3(o15 / n), o25: r3(o25 / n), o35: r3(o35 / n),
    h1gf: h1f, h1ga: h1a, h2gf: gf - h1f, h2ga: ga - h1a, htW, htD, htL, bF, bA,
    sf, sfPpg: sf ? r2(sfPts / sf) : null, cf, cfPpg: cf ? r2(cfPts / cf) : null, leadLost, behindWon, lateF: late_f, lateA: late_a,
    goalMin: goalMinN ? Math.round(goalMinSum / goalMinN) : null, xpts: r1(xpts), luck: r1(3 * w + d - xpts),
    ...(S.nfm ? (f => ({ bc: r2(f('f_bc')), bcA: r2(f('fo_bc')), bcm: S.f_bcm || 0, tib: r1(f('f_tib')), tibA: r1(f('fo_tib')), xgot: r2(f('f_xgot')), xgotA: r2(f('fo_xgot')), xgSet: r2(f('f_xgSet')), xgSetA: r2(f('fo_xgSet')),
      xgOpen: r2(f('f_xgOpen')), intc: r1(f('f_int')), duel: r3((S.f_dw || 0) / Math.max(1, (S.f_dw || 0) + (S.fo_dw || 0))), aerial: r3((S.f_aw || 0) / Math.max(1, S.f_awT || 0)), drb: r1(f('f_drb')),
      inBox: r3((S.f_sib || 0) / Math.max(1, S.totalShots || 0)), headers: r1(f('f_head')), fastXg: r2(f('f_fast')), shotDist: S.f_shn ? r1((S.f_dist || 0) / S.f_shn) : null, xgPerShot: r3((S.xg || 0) / Math.max(1, S.totalShots || 0)) }))(k => (S[k] || 0) / S.nfm) : {}),
  });
  return o;
}
function streaks(id, ms) {
  const seq = ms.map(m => { const home = m.h === id, f = home ? m.hg : m.ag, a = home ? m.ag : m.hg; return { r: f > a ? 'G' : f === a ? 'B' : 'M', f, a }; }).reverse();
  const run = pred => { let n = 0; for (const s of seq) { if (pred(s)) n++; else break; } return n; };
  return { win: run(s => s.r === 'G'), unbeaten: run(s => s.r !== 'M'), winless: run(s => s.r !== 'G'), loss: run(s => s.r === 'M'), scoring: run(s => s.f > 0), cs: run(s => s.a === 0), noGoal: run(s => s.f === 0), conceding: run(s => s.a > 0) };
}
const compName = l => /Champions/.test(l) ? 'Şampiyonlar Ligi' : /Europa/.test(l) ? 'Avrupa Ligi' : /Conference/.test(l) ? 'Konferans Ligi' : /Friendly/.test(l) ? 'Hazırlık' : /Super Lig/.test(l) ? 'Süper Lig' : /Cup|Kupa/.test(l) ? 'Kupa' : l;

// Elo geçmişi (bu sezon)
const eloHist = {}; {
  const elo = {}; let cs = null;
  for (const m of all) { if (m.season !== cs) { cs = m.season; eloSeasonStart(elo, cs, seasonTeams[cs]); if (cs === SEASON) for (const id of TEAM_IDS) eloHist[id] = [Math.round(elo[id])]; }
    eloUpdate(elo, m); if (m.season === SEASON) { eloHist[m.h].push(Math.round(elo[m.h])); eloHist[m.a].push(Math.round(elo[m.a])); } }
  for (const id of TEAM_IDS) eloHist[id] ??= [Math.round(ELO_TL.final[id])];
}

// ───────────────────────── Oyuncular ─────────────────────────
const lineOf = (pos, posName) => pos === 'G' ? 'G' : /Back|Defender|Sweeper/.test(posName || '') ? 'D' : /Forward|Striker/.test(posName || '') ? 'F' : 'M';
function playerStats(tid) {
  const ms = cur.filter(m => (m.h === tid || m.a === tid) && m.ros?.[tid]); const P_ = {};
  const get = (id, name) => P_[id] ??= { id, name, ap: 0, st: 0, min: 0, g: 0, pg: 0, a: 0, sh: 0, sot: 0, fc: 0, fs: 0, yc: 0, rc: 0, off: 0, sv: 0, gc: 0, og: 0, onF: 0, onA: 0, pos: {}, log: [] };
  const lastStarters = [];
  ms.forEach((m, mi) => {
    const ros = m.ros[tid], opp = m.h === tid ? m.a : m.h, inAt = {}, outAt = {}, inKey = {}, outKey = {};
    for (const ev of m.events) {
      if (ev.team !== tid) continue; const mm = parseMin(ev.min), base = Math.min(mm.base, 90), key = (ev.period || 1) * 10000 + (ev.sec ?? base * 60);
      if (ev.t === 'substitution') { inAt[ev.p[0]] = base; inKey[ev.p[0]] = key; outAt[ev.p[1]] = base; outKey[ev.p[1]] = key; }
      else if (ev.t === 'red-card') { outAt[ev.p[0]] = base; outKey[ev.p[0]] = key; get(ev.p[0], ev.pn[0]).lastRed = mi; }
      else if (ev.t === 'yellow-card') { const p = get(ev.p[0], ev.pn[0]); p.ycEv = (p.ycEv || 0) + 1; p.lastYel = mi; }
      else if (ev.t === 'penalty---scored') get(ev.p[0], ev.pn[0]).pg++;
    }
    const starters = [];
    for (const pl of ros.players) {
      const p = get(pl.id, pl.name), s = pl.st; p.jersey = pl.jersey;
      const played = pl.starter || pl.subIn || inAt[pl.id] != null; let mins = 0;
      if (played) { const a0 = pl.starter ? 0 : (inAt[pl.id] ?? 75), b0 = outAt[pl.id] ?? 90; mins = Math.max(1, b0 - a0); p.ap++; if (pl.starter) { p.st++; starters.push(pl.id); } p.min += mins;
        const k0 = pl.starter ? 0 : (inKey[pl.id] ?? 2e4), k1 = outKey[pl.id] ?? 9e9;
        for (const g of m.s?.[tid]?.goals || []) if (g.key >= k0 && g.key <= k1) p.onF++;
        for (const g of m.s?.[opp]?.goals || []) if (g.key >= k0 && g.key <= k1) p.onA++;
        if (pl.starter && pl.pos) p.pos[pl.pos + '|' + pl.posName] = (p.pos[pl.pos + '|' + pl.posName] || 0) + 1 + mi / 100; }
      p.g += s.totalGoals || 0; p.a += s.goalAssists || 0; p.sh += s.totalShots || 0; p.sot += s.shotsOnTarget || 0; p.fc += s.foulsCommitted || 0; p.fs += s.foulsSuffered || 0;
      p.yc += s.yellowCards || 0; p.rc += s.redCards || 0; p.off += s.offsides || 0; p.sv += s.saves || 0; p.og += s.ownGoals || 0; if (pl.pos === 'G' && played) p.gc += s.goalsConceded || 0;
      p.log.push({ mi, squad: true, start: pl.starter, min: mins, g: s.totalGoals || 0, a: s.goalAssists || 0 });
    }
    lastStarters.push(starters);
  });
  return { P_, n: ms.length, lastStarters, ms };
}

// FotMob oyuncu verisi: maç maç reyting, dakika, xG, xA; ESPN oyuncusuyla forma numarası üzerinden eşleşir
function fmPlayers(tid, ms) {
  const ft = E2F_TEAM[tid]; if (!FM || !ft) return null; const agg = {}, votes = {};
  ms.forEach((m, mi) => {
    const d = m.fm; if (!d) return; const lu = d.lineup?.[d.h === ft ? 0 : 1], shirt = {};
    for (const p of lu?.players || []) if (p.shirt) shirt[p.shirt] = p;
    for (const pl of m.ros[tid].players) { const f = pl.jersey && shirt[pl.jersey]; if (f) (votes[pl.id] ??= {})[f.id] = (votes[pl.id][f.id] || 0) + 1; }
    for (const p of d.players) { if (p.team !== ft) continue;
      const a = agg[p.id] ??= { id: p.id, name: p.name, min: 0, rw: 0, rm: 0, xg: 0, xa: 0, kp: 0, bcc: 0, tib: 0, tkl: 0, int: 0, rec: 0, dw: 0, dl: 0, pas: 0, pasT: 0, drb: 0, gp: 0, tch: 0, mv: null };
      const mn = p.min || 0; a.min += mn; if (p.r != null && mn > 0) { a.rw += p.r * mn; a.rm += mn; }
      for (const k of ['xg', 'xa', 'kp', 'bcc', 'tib', 'tkl', 'int', 'rec', 'dw', 'dl', 'pas', 'pasT', 'drb', 'gp', 'tch']) a[k] += p[k] || 0; }
    for (const p of lu?.players || []) if (agg[p.id] && p.mv != null) agg[p.id].mv = p.mv;
  });
  const e2f = {}; for (const [e, v] of Object.entries(votes)) e2f[e] = Object.entries(v).sort((a, b) => b[1] - a[1])[0][0];
  const squad = FM.teams?.[ft]?.squad || [];
  return { agg, e2f, squad, sqById: Object.fromEntries(squad.map(p => [p.id, p])), coach: FM.teams?.[ft]?.coach || null, cap: FM.teams?.[ft]?.cap || null, venue: FM.teams?.[ft]?.venue || null };
}
const FPMAP = {};
const PLAYERS = {}; const TEAMX = {};
for (const tid of TEAM_IDS) {
  const { P_, n, lastStarters, ms } = playerStats(tid); const roster = B.rosters[tid] || []; const out = [];
  const FP = fmPlayers(tid, ms), f2e = {};
  for (const r of roster) {
    const s = P_[r.id] || { ap: 0, st: 0, min: 0, g: 0, pg: 0, a: 0, sh: 0, sot: 0, fc: 0, fs: 0, yc: 0, rc: 0, off: 0, sv: 0, gc: 0, og: 0, onF: 0, onA: 0, pos: {}, log: [] };
    const posTop = Object.entries(s.pos).sort((a, b) => b[1] - a[1])[0]?.[0]?.split('|') || [null, null];
    const line = r.pos === 'G' ? 'G' : posTop[0] ? lineOf(posTop[0], posTop[1]) : (r.pos || 'M');
    const recent = [n - 1, n - 2, n - 3, n - 4].filter(i => i >= 0).map(i => s.log.find(l => l.mi === i) || { squad: false, start: false, min: 0, g: 0, a: 0 });
    const l5 = [n - 1, n - 2, n - 3, n - 4, n - 5].filter(i => i >= 0).map(i => s.log.find(l => l.mi === i) || { min: 0, g: 0, a: 0, start: false });
    const flags = [];
    if (s.lastRed === n - 1) flags.push('kirmizi');
    const yel = s.ycEv || 0;
    if (!flags.length && yel > 0 && yel % 4 === 0 && s.lastYel === n - 1) flags.push('sari-ceza');
    else if (yel % 4 === 3) flags.push('sari-sinir');
    const startShare = n > 1 ? s.log.filter(l => l.mi < n - 1 && l.start).length / (n - 1) : 0;
    if (n > 3 && startShare >= 0.5 && !recent[0]?.squad) flags.push('kadro-disi');
    const eRecent = mean(recent.map(x => x.min)) / 90, eSeason = n ? s.min / (90 * n) : 0, e = 0.6 * eRecent + 0.4 * eSeason;
    let fid = FP?.e2f[r.id] || null;
    if (FP && !fid) { const nn = norm(r.name), toks = new Set(nn.split(' ')); const c = FP.squad.filter(q => norm(q.name) === nn || (q.shirt && q.shirt === String(r.jersey || '') && norm(q.name).split(' ').some(t => t.length > 2 && toks.has(t)))); if (c.length === 1) fid = c[0].id; }
    const f = fid ? FP.agg[fid] : null, sq = fid ? FP.sqById[fid] : null; if (fid) f2e[fid] = r.id;
    const xg = f ? f.xg : XG.sot * s.sot + XG.off * Math.max(0, s.sh - s.sot) * 0.8;
    out.push({
      id: r.id, n: sq?.name || f?.name || r.name, pos: line, dp: posTop[0], no: r.jersey || s.jersey || null, age: r.age, nat: r.nat, h: r.heightIn ? Math.round(r.heightIn * 2.54) : null,
      ap: s.ap, st: s.st, min: f ? f.min : s.min, g: s.g, pg: s.pg, a: s.a, sh: s.sh, sot: s.sot, fc: s.fc, fs: s.fs, yc: yel || s.yc, rc: s.rc, off: s.off, sv: s.sv, gc: s.gc,
      onF: s.onF, onA: s.onA, xg: r2(xg), l5: { min: sum(l5.map(x => x.min)), g: sum(l5.map(x => x.g)), a: sum(l5.map(x => x.a)), st: l5.filter(x => x.start).length },
      xa: f ? r2(f.xa) : null, kp: f ? f.kp : null, bcc: f ? f.bcc : null, tib: f ? f.tib : null, da: f ? f.tkl + f.int : null, rec: f ? f.rec : null, drb: f ? f.drb : null,
      duel: f && f.dw + f.dl ? r3(f.dw / (f.dw + f.dl)) : null, pasAcc: f && f.pasT ? r3(f.pas / f.pasT) : null, gp: f && line === 'G' ? r2(f.gp) : null,
      fr: f && f.rm >= 90 ? r2(f.rw / f.rm) : (sq?.r ?? null), mv: (sq?.mv ?? f?.mv) != null ? r2((sq?.mv ?? f?.mv) / 1e6) : null, inj: sq?.inj || null, _real: f ? 1 : 0,
      flags, e: r2(e), _recentStart: recent.map(x => x.start ? 1 : 0), _startShare: startShare,
    });
  }
  // muhtemel 11: son 3 maçtaki ilk 11 ağırlıklı + sezon payı, cezalılar hariç
  const wts = [3, 2, 1];
  const cand = out.filter(p => !p.flags.includes('kirmizi') && !p.flags.includes('sari-ceza') && !p.flags.includes('kadro-disi'))
    .map(p => ({ p, sc: sum(p._recentStart.slice(0, 3).map((v, i) => v * wts[i])) + p._startShare * 1.5 + p.e })).sort((a, b) => b.sc - a.sc);
  // hat sayıları son maçın ilk 11'inden alınır; her hat en yüksek puanlı adaylarla doldurulur
  const byId = Object.fromEntries(out.map(p => [p.id, p])), need = { G: 1, D: 0, M: 0, F: 0 };
  for (const pid of lastStarters[lastStarters.length - 1] || []) { const p = byId[pid]; if (p && p.pos !== 'G') need[p.pos]++; }
  if (need.D + need.M + need.F === 0) { need.D = 4; need.M = 4; need.F = 2; } else need.M += Math.max(0, 10 - need.D - need.M - need.F);
  const xi = [];
  for (const L of ['G', 'D', 'M', 'F']) xi.push(...cand.filter(c => c.p.pos === L).slice(0, need[L]).map(c => c.p));
  for (const c of cand) { if (xi.length >= 11) break; if (c.p.pos !== 'G' && !xi.includes(c.p)) xi.push(c.p); }
  const xiIds = new Set(xi.map(p => p.id));
  // gol payı, hücum/savunma etkisi
  const prior = { F: 0.30, M: 0.10, D: 0.04, G: 0 };
  let rawSum = 0, invSum = 0;
  for (const p of out) {
    const m90 = p.min / 90, k = 3, eff = p.flags.includes('kadro-disi') ? p.e : Math.max(p.e, xiIds.has(p.id) ? 0.7 : 0);
    const npx = p._real ? Math.max(0, p.xg - XG_PEN * p.pg) : p.xg;
    const rate = (0.5 * (p.g - p.pg) + 0.5 * npx + k * prior[p.pos]) / (m90 + k) + (m90 > 0 ? p.pg / (m90 + k) : 0);
    p._raw = rate * eff; rawSum += p._raw;
    const inv = (p._real ? 0.5 * (p.g + p.xg) + 0.4 * (p.a + (p.xa || 0)) + 0.6 * (p.g + 0.7 * p.a) : p.g + 0.7 * p.a + p.xg) / (m90 + k) + k * prior[p.pos] * 1.5 / (m90 + k);
    p._inv = inv * p.e; invSum += p._inv;
  }
  for (const p of out) {
    p.gs = r3(0.97 * p._raw / Math.max(rawSum, 1e-9));
    p.ax = r3(Math.min(0.10, 0.45 * p._inv / Math.max(invSum, 1e-9)));
    p.dx = r3(({ G: 0.05, D: 0.035, M: 0.02, F: 0.005 })[p.pos] * Math.min(1, p.e));
    p.xi = xiIds.has(p.id) ? 1 : 0; delete p._raw; delete p._inv; delete p._real; delete p._recentStart; delete p._startShare;
  }
  PLAYERS[tid] = out; FPMAP[tid] = { f2e };
  // kadro istikrarı
  let changes = 0; for (let i = 1; i < lastStarters.length; i++) { const prev = new Set(lastStarters[i - 1]); changes += lastStarters[i].filter(x => !prev.has(x)).length; }
  const subGoals = sum(Object.values(P_).map(p => sum(p.log.filter(l => !l.start).map(l => l.g))));
  const ageById = Object.fromEntries(roster.map(r => [r.id, r.age]));
  const lastXIages = (lastStarters[lastStarters.length - 1] || []).map(id => ageById[id]).filter(Boolean);
  const forms = {}; for (const m of ms) { const f = m.s?.[tid]?.formation; if (!f) continue; const home = m.h === tid, gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg; const o = forms[f] ??= { f, n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }; o.n++; o.gf += gf; o.ga += ga; if (gf > ga) o.w++; else if (gf === ga) o.d++; else o.l++; }
  TEAMX[tid] = {
    used: Object.values(P_).filter(p => p.ap > 0).length, changes: lastStarters.length > 1 ? r1(changes / (lastStarters.length - 1)) : 0, subGoals,
    xiAge: lastXIages.length ? r1(mean(lastXIages)) : null, squadAge: r1(mean(roster.map(r => r.age).filter(Boolean))),
    formations: Object.values(forms).sort((a, b) => b.n - a.n), lastFormation: ms.length ? ms[ms.length - 1].s?.[tid]?.formation : null,
    scorers: Object.values(P_).filter(p => p.g > 0).length,
    coach: FP?.coach || null, cap: FP?.cap || null, fmVenue: FP?.venue || null, squadValue: FP ? r1(sum(FP.squad.map(q => q.mv || 0)) / 1e6) : null,
    xiValue: (() => { const d = ms[ms.length - 1]?.fm, lu = d?.lineup?.[d.h === E2F_TEAM[tid] ? 0 : 1]; return lu?.xiValue ? r1(lu.xiValue / 1e6) : null; })(),
    attn: (() => { const a = ms.filter(m => m.h === tid && m.att).map(m => m.att); return a.length ? Math.round(mean(a)) : null; })(),
    rating: (() => { const a = ms.map(m => m.fm?.lineup?.[m.fm.h === E2F_TEAM[tid] ? 0 : 1]?.rating).filter(Boolean); return a.length ? r2(mean(a)) : null; })(),
    injured: FP ? FP.squad.filter(q => q.inj).map(q => ({ n: q.name, ret: q.inj, mv: q.mv ? r1(q.mv / 1e6) : null })) : [],
  };
}
// Oyuncu etki puanı (mevkiye göre z-skor)
{
  const pool = { G: [], D: [], M: [], F: [] };
  for (const tid of TEAM_IDS) for (const p of PLAYERS[tid]) if (p.min >= 270) pool[p.pos].push(p);
  const per90 = (p, v) => v / Math.max(p.min, 1) * 90;
  const feats = {
    F: [[p => per90(p, p.g - p.pg + 0.6 * p.pg), .40], [p => per90(p, p.a), .2], [p => per90(p, p.sot), .2], [p => per90(p, p.onF - p.onA), .2]],
    M: [[p => per90(p, p.g), .22], [p => per90(p, p.a), .28], [p => per90(p, p.sh), .12], [p => per90(p, p.fs), .13], [p => per90(p, p.onF - p.onA), .25]],
    D: [[p => -per90(p, p.onA), .40], [p => per90(p, p.onF - p.onA), .25], [p => per90(p, p.g + p.a), .15], [p => -per90(p, p.yc + 3 * p.rc), .08], [p => p.min, .12]],
    G: [[p => p.sv / Math.max(1, p.sv + p.gc), .5], [p => -per90(p, p.gc), .3], [p => p.min, .2]],
  };
  for (const pos of Object.keys(pool)) {
    const xs = pool[pos]; const zs = feats[pos].map(([f]) => { const v = xs.map(f), mu = mean(v), sd = Math.sqrt(mean(v.map(x => (x - mu) ** 2))) || 1; return { f, mu, sd }; });
    for (const tid of TEAM_IDS) for (const p of PLAYERS[tid]) if (p.pos === pos) {
      if (p.min < 90) { p.r = null; continue; }
      const z = sum(zs.map((zz, i) => feats[pos][i][1] * clamp((zz.f(p) - zz.mu) / zz.sd, -2.5, 2.5))), rel = Math.min(1, p.min / 600);
      p.r = Math.round(clamp(60 + 14 * z * rel + 6 * (rel - 0.5), 35, 99));
    }
  }
}

// ───────────────────────── Takım çıktısı ─────────────────────────
const eloRank = Object.fromEntries([...TEAM_IDS].sort((a, b) => ELO_TL.final[b] - ELO_TL.final[a]).map((id, i) => [id, i + 1]));
const TEAMS = {};
for (const id of TEAM_IDS) {
  const ms = cur.filter(m => m.h === id || m.a === id);
  const allc = (B.allComp[id] || []).filter(e => !/Friendly/.test(e.league || ''));
  const playedAll = allc.filter(e => e.status === 'STATUS_FULL_TIME' && Date.parse(e.date) <= NOW + DAY);
  const euro = playedAll.filter(e => !/Super Lig/.test(e.league || ''));
  const oppE = ms.map(m => ELO_TL.final[m.h === id ? m.a : m.h]);
  const rem = fixtures.filter(f => f.h === id || f.a === id);
  const vs = (set) => { const xs = ms.filter(m => set.has(m.h === id ? m.a : m.h)); const a = agg(id, xs); return { mp: xs.length, ppg: a.ppg ?? null, gf: a.gf ?? 0, ga: a.ga ?? 0 }; };
  const fr = formResid(DC, HIST, id, PP, SEASON), vh = venueChar(DC, HIST, id, true, NOW), va = venueChar(DC, HIST, id, false, NOW);
  TEAMS[id] = {
    id, name: TM[id][0], code: TM[id][1], c1: TM[id][2], c2: TM[id][3], pos: POS[id],
    all: agg(id, ms), home: agg(id, ms.filter(m => m.h === id)), away: agg(id, ms.filter(m => m.a === id)),
    l5: agg(id, ms.slice(-5)), streaks: streaks(id, ms),
    elo: Math.round(ELO_TL.final[id]), eloRank: eloRank[id], eloHist: eloHist[id], att: r3(DC.A[id]), def: r3(DC.D[id]),
    formAtt: r2(fr.att), formDef: r2(fr.def), vHome: [r3(vh.att), r3(vh.def)], vAway: [r3(va.att), r3(va.def)],
    vsTop: vs(top6), vsBot: vs(bot6), sosPlayed: Math.round(mean(oppE)) || null, sosRem: Math.round(mean(rem.map(f => ELO_TL.final[f.h === id ? f.a : f.h]))) || null,
    euro: { n: euro.length, last30: euro.filter(e => NOW - Date.parse(e.date) < 30 * DAY).length, comp: euro.length ? compName(euro[euro.length - 1].league) : null },
    lastAny: playedAll.length ? { d: playedAll[playedAll.length - 1].date, comp: compName(playedAll[playedAll.length - 1].league) } : null,
    venue: (() => { const c = {}; for (const m of ms) if (m.h === id && m.venue) c[m.venue] = (c[m.venue] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || null; })(),
    ...TEAMX[id], players: PLAYERS[id],
  };
  if (TEAMX[id].fmVenue) TEAMS[id].venue = TEAMX[id].fmVenue;
  TEAMS[id] = { ...TEAMS[id],
  };
}
// kulüp logoları: raw/logos → site/logos (takımın ESPN kimliğiyle)
{
  const dst = path.join(ROOT, 'site/logos'); fs.mkdirSync(dst, { recursive: true });
  for (const id of TEAM_IDS) {
    const src = [E2F_TEAM[id] && path.join(ROOT, 'raw/logos', `fm_${E2F_TEAM[id]}.png`), path.join(ROOT, 'raw/logos', `espn_${id}.png`)].find(f => f && fs.existsSync(f));
    if (src) { fs.copyFileSync(src, path.join(dst, `${id}.png`)); TEAMS[id].logo = `logos/${id}.png`; }
  }
}
// metrik sıralamaları (1 = en iyi)
const RANKS = {}; {
  const hi = ['bc', 'tib', 'xgot', 'xgSet', 'xgOpen', 'duel', 'aerial', 'intc', 'drb', 'inBox', 'xgPerShot', 'fastXg', 'ppg', 'gfpm', 'xgf', 'xgd', 'shots', 'sot', 'shotAcc', 'conv', 'corners', 'poss', 'passAcc', 'passes', 'tackles', 'savePct', 'csPct', 'xpts', 'finish', 'gkOver', 'luck', 'behindWon', 'lateF', 'o25', 'btts', 'h1gf', 'h2gf', 'tackleAcc', 'clear', 'sfPpg', 'cfPpg', 'sf'];
  const lo = ['bcA', 'tibA', 'xgotA', 'xgSetA', 'bcm', 'shotDist', 'gapm', 'xga', 'shotsA', 'sotA', 'cornersA', 'fouls', 'yc', 'rc', 'ftsPct', 'leadLost', 'lateA', 'convA', 'offs', 'h1ga', 'h2ga', 'cf'];
  for (const split of ['all', 'home', 'away']) for (const k of [...hi, ...lo]) {
    const dir = hi.includes(k) ? -1 : 1; const arr = TEAM_IDS.map(id => [id, TEAMS[id][split][k]]).filter(x => x[1] != null).sort((a, b) => dir * (a[1] - b[1]));
    arr.forEach(([id, v], i) => { ((RANKS[id] ??= {})[split] ??= {})[k] = arr.findIndex(x => x[1] === v) + 1; });
  }
  for (const id of TEAM_IDS) { TEAMS[id].ranks = RANKS[id]; }
  const ar = [...TEAM_IDS].sort((a, b) => DC.A[b] - DC.A[a]), dr = [...TEAM_IDS].sort((a, b) => DC.D[a] - DC.D[b]);
  ar.forEach((id, i) => TEAMS[id].attRank = i + 1); dr.forEach((id, i) => TEAMS[id].defRank = i + 1);
}

// ───────────────────────── Hafta kümeleri ─────────────────────────
const sched = B.matches.map(e => ({ id: e.id, t: Date.parse(e.date), h: e.home.id, a: e.away.id })).sort((x, y) => x.t - y.t);
const WEEK = {}; {
  const ord = {}, cnt = {}; for (const m of sched) { cnt[m.h] = (cnt[m.h] || 0) + 1; cnt[m.a] = (cnt[m.a] || 0) + 1; ord[m.id] = Math.max(cnt[m.h], cnt[m.a]); }
  let cl = [], clusters = []; for (const m of sched) { if (cl.length && m.t - cl[cl.length - 1].t > 2.6 * DAY) { clusters.push(cl); cl = []; } cl.push(m); } if (cl.length) clusters.push(cl);
  for (const c of clusters) { const f = {}; for (const m of c) f[ord[m.id]] = (f[ord[m.id]] || 0) + 1; const wk = +Object.entries(f).sort((a, b) => b[1] - a[1])[0][0];
    for (const m of c) WEEK[m.id] = c.length >= 5 ? wk : -ord[m.id]; }
}

if (FM) for (const e of B.matches) { const r = fmMatchOf(SEASON, e.home.id, e.away.id)?.round; if (r) WEEK[e.id] = r; }
// ───────────────────────── Fikstür tahminleri ─────────────────────────
function restDays(id, t) {
  const evs = (B.allComp[id] || []).filter(e => !/Friendly/.test(e.league || '')).map(e => ({ t: Date.parse(e.date), e })).sort((a, b) => a.t - b.t);
  const prev = evs.filter(x => x.t < t - 3600e3).pop(), next = evs.find(x => x.t > t + 3600e3);
  return { prev: prev ? { days: r1((t - prev.t) / DAY), comp: compName(prev.e.league), away: prev.e.away.id === id, opp: prev.e.home.id === id ? prev.e.away.name : prev.e.home.name } : null,
    next: next ? { days: r1((next.t - t) / DAY), comp: compName(next.e.league) } : null };
}
const shr = (team, lg, n, k = 5) => (team * n + lg * k) / (n + k);
const STEPS_OUT = STEP_KEYS.filter(k => !(k === 'calib' && P.sharp === 1) && !(k === 'market' && !P.wm));
const STEP_OFF = { value: !P.mv, elo: !P.wElo, form: !P.phi, venue: !P.venue, rest: !P.rest };
const FIX = fixtures.map(f => {
  const near = f.t - NOW < 16 * DAY, rh = restDays(f.h, f.t), ra = restDays(f.a, f.t);
  const full = predictSteps(STATE, f.h, f.a, PP, f.t, { rest: near && rh.prev && ra.prev ? [rh.prev.days, ra.prev.days] : null, mv: [MV_NOW[f.h] ?? null, MV_NOW[f.a] ?? null], mk: null });
  const steps = STEPS_OUT.map(k => full[STEP_KEYS.indexOf(k)]);
  const mkt = ODDS[f.id] ? marketProbs(ODDS[f.id]).map(r3) : null;
  const H = TEAMS[f.h], A = TEAMS[f.a], hn = H.home.mp || 0, an = A.away.mp || 0;
  const ex = (kFor, kAg, lgH, lgA) => {
    const lgAll = (lgH + lgA) / 2;
    const hF = shr(H.home[kFor] ?? lgH, lgH, hn), aA = shr(A.away[kAg] ?? lgH, lgH, an), aF = shr(A.away[kFor] ?? lgA, lgA, an), hA = shr(H.home[kAg] ?? lgA, lgA, hn);
    return [r1(hF * aA / lgH), r1(aF * hA / lgA)];
  };
  const co = ex('corners', 'cornersA', LG.homeCorners, LG.awayCorners), sh = ex('shots', 'shotsA', LG.homeShots, LG.awayShots);
  const yc = [r1((shr(H.home.yc ?? LG.homeYellows, LG.homeYellows, hn) + shr(A.away.ycA ?? LG.homeYellows, LG.homeYellows, an)) / 2), r1((shr(A.away.yc ?? LG.awayYellows, LG.awayYellows, an) + shr(H.home.ycA ?? LG.awayYellows, LG.awayYellows, hn)) / 2)];
  const poss = clamp(50 + 0.85 * ((H.all.poss || 50) - (A.all.poss || 50)) + 1.5, 25, 75);
  const fmm = FM && fmMatchOf(SEASON, f.h, f.a), nx = fmm && FM.next[fmm.id]; let info = null;
  if (nx) {
    const side = (i, tid) => (nx.lineup?.[i]?.out || []).map(o => ({ p: FPMAP[tid]?.f2e[o.id] || null, n: o.name, t: o.type === 'suspension' ? 's' : 'i', ret: o.ret || null, mv: o.mv ? r1(o.mv / 1e6) : null }));
    info = { ref: nx.ref, wx: nx.wx, st: nx.stadium, coach: [nx.lineup?.[0]?.coach || null, nx.lineup?.[1]?.coach || null], out: [side(0, f.h), side(1, f.a)] };
    if (nx.ref?.yc && nx.ref?.ycAvg && nx.ref.n) { const k = 1 + (nx.ref.n / (nx.ref.n + 10)) * (nx.ref.yc / nx.ref.ycAvg - 1); yc[0] = r1(yc[0] * k); yc[1] = r1(yc[1] * k); }
  }
  return { id: f.id, d: f.date, h: f.h, a: f.a, v: f.venue || TEAMS[f.h].venue, wk: WEEK[f.id], near: near ? 1 : 0,
    steps: steps.map(s => [r3(s[0]), r3(s[1])]), rest: [rh, ra], ex: { co, sh, yc, poss: r1(poss) }, info, mkt };
});

// ───────────────────────── Tahmin arşivi ─────────────────────────
// Başlamasına 3 saatten az kalan her maçın o anda sitede görünen tahmini (bilinen eksikler dahil) kaydedilir; maç başlayana
// kadar her çalıştırmada tazelenir, başladıktan sonra değişmez. Karne sayfası, model sonradan değişse bile maçtan önce
// yayınlanan son tahmini bu dosyadan okur.
const ARCH_FILE = path.join(ROOT, 'arsiv/tahminler.json');
let ARCH = {}; try { ARCH = JSON.parse(fs.readFileSync(ARCH_FILE, 'utf8')); } catch { /* arşiv henüz yok */ }
{
  let added = 0;
  for (const f of FIX) {
    const dt = Date.parse(f.d) - Date.now(); if (!(dt > 0 && dt < 3 * 3600e3)) continue;
    let [lh, la] = f.steps[f.steps.length - 1];
    if (f.info) {
      const eff = (tid, i) => { let a = 0, d = 0; for (const o of f.info.out[i]) { if (!o.p || (o.t === 'i' && /doubtful|back in training/i.test(o.ret || ''))) continue; const p = PLAYERS[tid].find(x => x.id === o.p); if (p) { a += p.ax; d += p.dx; } } return [Math.max(0.8, 1 - a), Math.min(1.15, 1 + d)]; };
      const [ah, dh] = eff(f.h, 0), [aa, da] = eff(f.a, 1); lh *= ah * da; la *= aa * dh;
    }
    const o = outcome(lh, la, RHO);
    ARCH[f.id] = { at: new Date().toISOString(), d: f.d, h: TM[f.h][0], a: TM[f.a][0], p: [r3(o.p1), r3(o.px), r3(o.p2)], l: [r2(lh), r2(la)], mkt: f.mkt || null }; added++;
  }
  if (added) { fs.mkdirSync(path.dirname(ARCH_FILE), { recursive: true }); fs.writeFileSync(ARCH_FILE, '{\n' + Object.entries(ARCH).sort((x, y) => x[1].d.localeCompare(y[1].d)).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n'); }
  console.log('tahmin arşivi:', Object.keys(ARCH).length, 'kayıt,', added, 'yeni');
}

// ───────────────────────── Sezon simülasyonu (Monte Carlo) ─────────────────────────
function rpois(l) { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
const SIM = (() => {
  const N = 20000, idx = Object.fromEntries(TEAM_IDS.map((id, i) => [id, i])), n = TEAM_IDS.length;
  const base = TEAM_IDS.map(id => { const r = TABLE.find(x => x.id === id); return [r.pts, r.gf - r.ga, r.gf]; });
  const fx = FIX.map(f => [idx[f.h], idx[f.a], f.steps[f.steps.length - 1][0], f.steps[f.steps.length - 1][1]]);
  const posCnt = TEAM_IDS.map(() => new Array(n).fill(0)), ptsAll = TEAM_IDS.map(() => []);
  for (let s = 0; s < N; s++) {
    const pts = base.map(b => b[0]), gd = base.map(b => b[1]), gf = base.map(b => b[2]);
    for (const [h, a, lh, la] of fx) { const x = rpois(lh), y = rpois(la); gd[h] += x - y; gd[a] += y - x; gf[h] += x; gf[a] += y; if (x > y) pts[h] += 3; else if (x < y) pts[a] += 3; else { pts[h]++; pts[a]++; } }
    const order = [...Array(n).keys()].sort((i, j) => pts[j] - pts[i] || gd[j] - gd[i] || gf[j] - gf[i] || Math.random() - 0.5);
    order.forEach((t, p) => { posCnt[t][p]++; }); for (let i = 0; i < n; i++) ptsAll[i].push(pts[i]);
  }
  const out = {};
  TEAM_IDS.forEach((id, i) => { const ps = ptsAll[i].sort((a, b) => a - b), pc = posCnt[i].map(c => c / N);
    out[id] = { title: r3(pc[0]), top2: r3(pc[0] + pc[1]), top4: r3(sum(pc.slice(0, 4))), rel: r3(sum(pc.slice(n - 3))), xp: r1(mean(ps)), lo: ps[Math.floor(N * 0.05)], hi: ps[Math.floor(N * 0.95)], pos: pc.map(x => r3(x)), avgPos: r1(sum(pc.map((p, k) => p * (k + 1)))) }; });
  return { n: N, teams: out };
})();

// ───────────────────────── Oynanmış maçlar (kayıt + maç öncesi tahmin) ─────────────────────────
const PLAYED = cur.map(m => {
  const pre = preById.get(m.id), sh = m.s?.[m.h], sa = m.s?.[m.a];
  const goals = m.s ? [...sh.goals.map(g => [g.min, g.extra, 0, g.pn, g.type]), ...sa.goals.map(g => [g.min, g.extra, 1, g.pn, g.type])].sort((x, y) => x[0] - y[0] || x[1] - y[1]) : [];
  const stat = s => s ? [s.shots, s.sot, s.st.possessionPct || 0, s.st.wonCorners || 0, s.st.foulsCommitted || 0, s.st.yellowCards || 0, s.st.redCards || 0, r2(s.xg), s.st.totalPasses || 0, s.st.accuratePasses || 0, s.st.offsides || 0, s.st.saves || 0, s.bc ?? null, s.tib ?? null, s.xgot ?? null] : null;
  return { id: m.id, d: m.date, h: m.h, a: m.a, hg: m.hg, ag: m.ag, ht: m.s ? [sh.h1, sa.h1] : null, wk: WEEK[m.id], f: m.s ? [sh.formation, sa.formation] : null, ref: m.ref || null, att: m.att || null,
    st: m.s ? [stat(sh), stat(sa)] : null, goals, pre: pre ? [r3(pre.p[0]), r3(pre.p[1]), r3(pre.p[2]), r2(pre.lh), r2(pre.la)] : null,
    live: ARCH[m.id] ? [...ARCH[m.id].p, ...ARCH[m.id].l, ARCH[m.id].at] : null, mkt: ODDS[m.id] ? marketProbs(ODDS[m.id]).map(r3) : (ARCH[m.id]?.mkt || null) };
});

// ───────────────────────── Aralarındaki maçlar ─────────────────────────
const H2H = {};
for (const m of all) { if (!TM[m.h] || !TM[m.a]) continue; const k = [m.h, m.a].sort().join('-'); (H2H[k] ??= []).push([m.date.slice(0, 10), m.h, m.hg, m.ag]); }

// ───────────────────────── Yaz ─────────────────────────
const out = {
  generatedAt: new Date().toISOString(), dataAt: B.fetchedAt, season: `${SEASON}-${String(SEASON + 1).slice(2)}`,
  model: {
    rho: RHO, params: P, xg: { sot: r3(XG.sot), off: r3(XG.off), blk: r3(XG.blk), pen: XG_PEN, n: XG.n, real: FM_N }, fotmob: !!FM, elo: { ...ELO, slope: r3(ELO_SLOPE) }, gamma: r3(DC.gamma), c: r3(DC.c),
    stepLabels: STEPS_OUT.map(k => STEP_LABEL[k]), stepOff: STEPS_OUT.map(k => !!STEP_OFF[k]),
    backtest: { n: btRes.n, acc: r3(btRes.acc), rps: r3(btRes.rps), brier: r3(btRes.brier), logloss: r3(btRes.ll), baseRps: r3(BASE.rps), baseAcc: r3(BASE.acc), baseP: BASE.p.map(r3), calib, ou25: r3(btOU), btts: r3(btBTTS), exact: r3(btScore), bySeason: btBySeason, from: new Date(BT_START).toISOString().slice(0, 10), grid: gridLog.length,
      valid: { n: btR.valid.n, acc: r3(btR.valid.acc), rps: r3(btR.valid.rps), from: VALID_FROM }, market: (() => { const cs = btCol.filter(c => c.m.mk && c.m.season >= VALID_FROM); if (cs.length < 50) return null; let hm = 0, hk = 0; for (const c of cs) { const o = outcome(c.m.mk[0], c.m.mk[1], RHO), q = [o.p1, o.px, o.p2]; if (q.indexOf(Math.max(...q)) === c.res) hk++; if (c.p.indexOf(Math.max(...c.p)) === c.res) hm++; } return { n: cs.length, model: r3(hm / cs.length), market: r3(hk / cs.length) }; })() },
    counts: { matchesAll: all.length, withXg: all.filter(m => m.x).length, withStats: all.filter(m => m.s).length, seasons: Object.keys(B.past).length + 1, players: sum(TEAM_IDS.map(id => PLAYERS[id].length)) },
  },
  league: LG, table: TABLE, teams: TEAMS, fixtures: FIX, played: PLAYED, h2h: H2H, sim: SIM,
};
fs.mkdirSync(path.join(ROOT, 'site'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'site/data.json'), JSON.stringify(out));
console.log('data.json', (fs.statSync(path.join(ROOT, 'site/data.json')).size / 1024).toFixed(0), 'KB');
// hızlı doğrulama
const esp = Object.fromEntries(B.table.map(r => [r.id, r]));
const diff = TABLE.filter(r => esp[r.id] && (esp[r.id].points !== r.pts || esp[r.id].gamesPlayed !== r.mp)).map(r => `${TM[r.id][0]} hesap ${r.pts}/${r.mp} ESPN ${esp[r.id].points}/${esp[r.id].gamesPlayed}`);
console.log('puan durumu farkı (ESPN tablosu gecikmeli olabilir):', diff.length ? diff.join('; ') : 'yok');
console.log(TABLE.slice(0, 18).map((r, i) => `${i + 1}. ${TM[r.id][0]} ${r.mp} ${r.pts}p  Elo ${Math.round(ELO_TL.final[r.id])} A ${DC.A[r.id].toFixed(2)} D ${DC.D[r.id].toFixed(2)}  şamp ${(SIM.teams[r.id].title * 100).toFixed(1)}% düş ${(SIM.teams[r.id].rel * 100).toFixed(1)}%`).join('\n'));
for (const f of FIX.slice(0, 11)) { const [lh, la] = f.steps[6], o = outcome(lh, la, RHO); console.log(f.d.slice(0, 16), TM[f.h][0], '-', TM[f.a][0], lh.toFixed(2), la.toFixed(2), (o.p1 * 100).toFixed(0), (o.px * 100).toFixed(0), (o.p2 * 100).toFixed(0), 'wk', f.wk); }
