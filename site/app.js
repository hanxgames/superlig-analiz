/* Süper Lig Maç Analizi — arayüz. Veriler data.json'dan gelir; skor matrisi ve eksik oyuncu senaryoları tarayıcıda hesaplanır. */
(() => {
'use strict';
let D = null;
const app = document.getElementById('app');
const UI = { split: 'all', absent: {}, sort: {}, viz: { open: false, fmt: 'v' }, brand: null, handle: null };
let CUR = null; // açık maçın hesapları (paylaşım görseli için)

// ───────── yardımcılar ─────────
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (x, d = 2) => x == null || Number.isNaN(x) ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = x => x == null ? '–' : Math.round(x).toLocaleString('tr-TR');
const pct = (x, d = 0) => x == null ? '–' : '%' + nf(x * 100, d);
const sgn = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), d);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = a => a.reduce((s, x) => s + x, 0);
const TZ = 'Europe/Istanbul';
const fDay = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'short' });
const fDayL = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
const fWd = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, weekday: 'short' });
const fTime = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fStamp = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const T = id => D.teams[id];
const lum = hex => { const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const badge = (id, cls = '') => { const t = T(id); if (t.logo) return `<img class="crest ${cls}" src="${t.logo}" alt="" width="64" height="64" decoding="async">`; return `<span class="bdg ${cls}" style="--c1:${t.c1};--c2:${t.c2};--tx:${lum(t.c1) > 0.62 ? '#14201C' : '#FFFFFF'}" aria-hidden="true">${esc(t.code)}</span>`; };
const tlink = (id, cls = '') => `<a class="tm ${cls}" href="#takim-${id}">${badge(id, 'sm')}<span class="nm">${esc(T(id).name)}</span></a>`;

// Türkçe ek: -ın/-in/-un/-ün ve -a/-e
const VOW = 'aeıioöuü';
function sfx(name, kind) {
  const base = name.replace(/ FK$/, ' Fe Ke').toLocaleLowerCase('tr');
  let v = 'e'; for (let i = base.length - 1; i >= 0; i--) if (VOW.includes(base[i])) { v = base[i]; break; }
  const endsV = VOW.includes(base[base.length - 1]);
  if (kind === 'gen') { const h = 'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü'; return `${name}'${endsV ? 'n' : ''}${h}n`; }
  if (kind === 'dat') return `${name}'${endsV ? 'y' : ''}${'aıou'.includes(v) ? 'a' : 'e'}`;
  return name;
}
const gen = id => sfx(T(id).name, 'gen');

const MON = { January: 'Ocak', February: 'Şubat', March: 'Mart', April: 'Nisan', May: 'Mayıs', June: 'Haziran', July: 'Temmuz', August: 'Ağustos', September: 'Eylül', October: 'Ekim', November: 'Kasım', December: 'Aralık' };
function trRet(r) {
  if (!r || /unknown/i.test(r)) return 'dönüş tarihi belirsiz'; let m;
  if (/doubtful/i.test(r)) return 'şüpheli'; if (/back in training/i.test(r)) return 'antrenmanlara döndü'; if (/out for season/i.test(r)) return 'sezonu kapattı'; if (/few days/i.test(r)) return 'birkaç gün';
  if ((m = /^(Early|Mid|Late) (\w+) (\d{4})$/.exec(r))) return `${MON[m[2]] || m[2]} ${m[1] === 'Early' ? 'başı' : m[1] === 'Mid' ? 'ortası' : 'sonu'}`;
  if ((m = /^About (.+) (week|day|month)s?$/i.exec(r))) return `yaklaşık ${m[1]} ${({ week: 'hafta', day: 'gün', month: 'ay' })[m[2].toLowerCase()]}`;
  return r;
}
const isDoubt = o => o.t === 'i' && /doubtful|back in training/i.test(o.ret || '');
function trWx(w) { const k = (w.key || '').replace('weather_condition_', ''); const M = [['thunder', 'Gök gürültülü'], ['snow', 'Karlı'], ['sleet', 'Karla karışık yağmur'], ['light_rain', 'Hafif yağmurlu'], ['shower', 'Sağanak yağışlı'], ['rain', 'Yağmurlu'], ['drizzle', 'Çiseleme'], ['fog', 'Sisli'], ['haze', 'Puslu'], ['wind', 'Rüzgârlı'], ['partly', 'Parçalı bulutlu'], ['mostly_cloudy', 'Çok bulutlu'], ['cloud', 'Bulutlu'], ['overcast', 'Kapalı'], ['clear', 'Açık'], ['sunny', 'Güneşli'], ['fair', 'Açık']]; for (const [a, b] of M) if (k.includes(a)) return b; return w.desc || ''; }
const outOf = (fx, tid) => fx.info ? fx.info.out[fx.h === tid ? 0 : 1] : null;

// ───────── model (tarayıcı tarafı) ─────────
const FACT = [1]; for (let i = 1; i < 20; i++) FACT[i] = FACT[i - 1] * i;
const pois = (k, l) => Math.exp(-l) * l ** k / FACT[k];
const MAXG = 9;
function matrix(lh, la, rho) {
  const m = []; let tot = 0;
  for (let i = 0; i <= MAXG; i++) { m[i] = []; for (let j = 0; j <= MAXG; j++) {
    let p = pois(i, lh) * pois(j, la);
    if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho; else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho;
    m[i][j] = Math.max(p, 0); tot += m[i][j];
  } }
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) m[i][j] /= tot;
  return m;
}
function markets(lh, la) {
  const m = matrix(lh, la, D.model.rho); const o = { lh, la, m, p1: 0, px: 0, p2: 0, o15: 0, o25: 0, o35: 0, btts: 0, csH: 0, csA: 0, tot: new Array(8).fill(0), scores: [] };
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) {
    const p = m[i][j]; if (i > j) o.p1 += p; else if (i === j) o.px += p; else o.p2 += p;
    if (i + j > 1) o.o15 += p; if (i + j > 2) o.o25 += p; if (i + j > 3) o.o35 += p; if (i && j) o.btts += p; if (j === 0) o.csH += p; if (i === 0) o.csA += p;
    o.tot[Math.min(7, i + j)] += p; o.scores.push([i, j, p]);
  }
  o.scores.sort((a, b) => b[2] - a[2]);
  const s = D.league.h1Share, h = matrix(lh * s, la * s, D.model.rho * 0.6); o.ht = [0, 0, 0];
  for (let i = 0; i <= MAXG; i++) for (let j = 0; j <= MAXG; j++) o.ht[i > j ? 0 : i === j ? 1 : 2] += h[i][j];
  return o;
}
const nextFix = {}; // takım → sıradaki maç
function isNext(fx, tid) { return nextFix[tid] === fx.id; }
function defaultAbsent(fx) {
  const s = new Set();
  if (fx.info) { for (const side of fx.info.out) for (const o of side) if (o.p && !isDoubt(o)) s.add(o.p); return s; }
  for (const tid of [fx.h, fx.a]) if (isNext(fx, tid)) for (const p of T(tid).players) if (p.flags.includes('kirmizi') || p.flags.includes('sari-ceza')) s.add(p.id);
  return s;
}
function absentOf(fx) { return UI.absent[fx.id] ??= defaultAbsent(fx); }
function calc(fx, withAbsent = true) {
  let [lh, la] = fx.steps[fx.steps.length - 1]; const abs = withAbsent ? absentOf(fx) : new Set();
  const eff = tid => { let a = 0, d = 0; for (const p of T(tid).players) if (abs.has(p.id)) { a += p.ax; d += p.dx; } return [Math.max(0.8, 1 - a), Math.min(1.15, 1 + d)]; };
  const [ah, dh] = eff(fx.h), [aa, da] = eff(fx.a);
  const o = markets(lh * ah * da, la * aa * dh); o.base = [lh, la]; o.abs = abs; return o;
}
function verdict(o) {
  const mx = Math.max(o.p1, o.px, o.p2), side = o.p1 === mx ? 'h' : o.p2 === mx ? 'a' : 'x', gap = Math.abs(o.p1 - o.p2);
  const label = gap < 0.08 ? 'Dengeli maç' : mx < 0.5 ? 'Hafif favori' : mx < 0.62 ? 'Favori' : 'Net favori';
  return { mx, side, gap, label, cls: gap < 0.08 ? '' : mx >= 0.62 ? 'good' : '' };
}
const pbar = (o, cls = '') => `<div class="pbar ${cls}" role="img" aria-label="Ev sahibi ${pct(o.p1)}, beraberlik ${pct(o.px)}, deplasman ${pct(o.p2)}"><i class="h" style="flex:${o.p1}"></i><i class="x" style="flex:${o.px}"></i><i class="a" style="flex:${o.p2}"></i></div>`;
const plab = o => `<div class="plab"><span>${pct(o.p1)}</span><span>${pct(o.px)}</span><span>${pct(o.p2)}</span></div>`;
const KEY = `<div class="key"><span><i style="background:var(--home)"></i>Ev sahibi kazanır</span><span><i style="background:var(--draw)"></i>Beraberlik</span><span><i style="background:var(--away)"></i>Deplasman kazanır</span></div>`;

function wkLabel(wk) { return wk > 0 ? `${wk}. Hafta` : 'Erteleme maçı'; }
function formOf(tid, n = 5) {
  return D.played.filter(m => m.h === tid || m.a === tid).slice(-n).map(m => { const home = m.h === tid, f = home ? m.hg : m.ag, a = home ? m.ag : m.hg; return { m, home, opp: home ? m.a : m.h, f, a, r: f > a ? 'G' : f === a ? 'B' : 'M' }; });
}
const formPills = tid => formOf(tid).map(x => `<span class="res ${x.r}" title="${esc(T(x.opp).name)} ${x.home ? '(iç saha)' : '(deplasman)'} ${x.f}-${x.a}">${x.r}</span>`).join(' ');

// ───────── MAÇLAR ─────────
function weeksIndex() {
  const w = new Map();
  for (const m of D.played) if (m.wk > 0) (w.get(m.wk) || w.set(m.wk, { played: [], fix: [] }).get(m.wk)).played.push(m);
  for (const f of D.fixtures) if (f.wk > 0) (w.get(f.wk) || w.set(f.wk, { played: [], fix: [] }).get(f.wk)).fix.push(f);
  const extra = { played: D.played.filter(m => !(m.wk > 0)), fix: D.fixtures.filter(f => !(f.wk > 0)) };
  return { w, extra, keys: [...w.keys()].sort((a, b) => a - b) };
}
function fixRow(f) {
  const o = calc(f), v = verdict(o), d = new Date(f.d), s = o.scores[0];
  return `<a class="mrow" href="#mac-${f.id}">
    <div class="when"><b>${fTime.format(d)}</b>${fWd.format(d)} ${fDay.format(d)}</div>
    <div class="tm r"><span class="nm">${esc(T(f.h).name)}</span>${badge(f.h)}</div>
    <div class="mid">${plab(o)}${pbar(o)}</div>
    <div class="tm aw">${badge(f.a)}<span class="nm">${esc(T(f.a).name)}</span></div>
    <div class="side"><span>Beklenen gol <b>${nf(o.lh)} – ${nf(o.la)}</b></span><span>En olası skor <b>${s[0]}-${s[1]}</b> · ${v.label}</span></div>
  </a>`;
}
function playedRow(m) {
  const d = new Date(m.d); let pre = '<span class="mut">Maç öncesi tahmin yok</span>';
  const q = m.live || m.pre;
  if (q) { const o = { p1: q[0], px: q[1], p2: q[2] }, pick = o.p1 >= o.px && o.p1 >= o.p2 ? 0 : o.p2 >= o.px ? 2 : 1, res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2;
    pre = `${plab(o)}${pbar(o)}`; var hit = pick === res; }
  return `<a class="mrow" href="#mac-${m.id}">
    <div class="when"><b>${fDay.format(d)}</b>Oynandı</div>
    <div class="tm r"><span class="nm">${esc(T(m.h).name)}</span>${badge(m.h)}</div>
    <div class="mid">${pre}</div>
    <div class="tm aw">${badge(m.a)}<span class="nm">${esc(T(m.a).name)}</span></div>
    <div class="side"><b class="score">${m.hg} – ${m.ag}</b>${q ? `<span class="tag ${hit ? 'good' : 'bad'}">${hit ? '✓ Tahmin tuttu' : '✕ Tahmin tutmadı'}</span>` : ''}</div>
  </a>`;
}
function viewMatches(wkArg) {
  const { w, extra, keys } = weeksIndex();
  const cur = keys.find(k => w.get(k).fix.length) ?? keys[keys.length - 1];
  const wk = wkArg === 'ert' ? 'ert' : (keys.includes(+wkArg) ? +wkArg : cur);
  const g = wk === 'ert' ? extra : w.get(wk);
  const fix = [...g.fix].sort((a, b) => a.d.localeCompare(b.d)), pl = [...g.played].sort((a, b) => a.d.localeCompare(b.d));
  const strip = keys.map(k => `<a href="#hafta-${k}" class="${w.get(k).fix.length ? '' : 'done'}" ${k === wk ? 'aria-current="true"' : ''} title="${k}. hafta">${k}</a>`).join('') + (extra.fix.length + extra.played.length ? `<a href="#hafta-ert" ${wk === 'ert' ? 'aria-current="true"' : ''}>Ert.</a>` : '');
  const dates = [...fix, ...pl].map(x => x.d).sort(), range = dates.length ? `${fDay.format(new Date(dates[0]))} – ${fDay.format(new Date(dates[dates.length - 1]))}` : '';
  let hi = '';
  if (fix.length >= 3) {
    const cs = fix.map(f => ({ f, o: calc(f) }));
    const fav = [...cs].sort((a, b) => Math.max(b.o.p1, b.o.p2) - Math.max(a.o.p1, a.o.p2))[0], bal = [...cs].sort((a, b) => Math.abs(a.o.p1 - a.o.p2) - Math.abs(b.o.p1 - b.o.p2))[0], gol = [...cs].sort((a, b) => b.o.lh + b.o.la - a.o.lh - a.o.la)[0];
    const nm = c => `${esc(T(c.f.h).name)} – ${esc(T(c.f.a).name)}`;
    hi = `<div class="grid3">
      <a class="tile" href="#mac-${fav.f.id}"><div class="l">En net favori</div><div class="v">${esc(T(fav.o.p1 > fav.o.p2 ? fav.f.h : fav.f.a).name)} ${pct(Math.max(fav.o.p1, fav.o.p2))}</div><div class="l">${nm(fav)}</div></a>
      <a class="tile" href="#mac-${bal.f.id}"><div class="l">En dengeli maç</div><div class="v">${pct(bal.o.p1)} · ${pct(bal.o.px)} · ${pct(bal.o.p2)}</div><div class="l">${nm(bal)}</div></a>
      <a class="tile" href="#mac-${gol.f.id}"><div class="l">En gollü beklenti</div><div class="v">${nf(gol.o.lh + gol.o.la)} gol</div><div class="l">${nm(gol)} · 2,5 üstü ${pct(gol.o.o25)}</div></a>
    </div>`;
  }
  const hits = pl.filter(m => m.live || m.pre).map(m => { const q = m.live || m.pre, pick = q[0] >= q[1] && q[0] >= q[2] ? 0 : q[2] >= q[1] ? 2 : 1; return pick === (m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2); });
  app.innerHTML = `
    <div class="stack"><span class="eyebrow">${esc(D.season)} sezonu · maç maç tahmin</span>
      <div class="row" style="justify-content:space-between"><h1>${wk === 'ert' ? 'Erteleme maçları' : wk + '. Hafta'} <span class="mut" style="font-weight:500">${range}</span></h1>${KEY}</div></div>
    <nav class="weeks" aria-label="Haftalar">${strip}</nav>
    ${hi}
    ${fix.length ? `<section class="stack"><h2>Oynanacak maçlar</h2><div class="mlist">${fix.map(fixRow).join('')}</div></section>` : ''}
    ${pl.length ? `<section class="stack"><div class="row" style="justify-content:space-between"><h2>Oynanan maçlar</h2>${hits.length ? `<span class="sub">Modelin maç öncesi favorisi ${hits.filter(Boolean).length}/${hits.length} maçta tuttu</span>` : ''}</div><div class="mlist">${pl.map(playedRow).join('')}</div></section>` : ''}
    <p class="note">Yüzdeler, her maç için hesaplanan beklenen gol değerlerinden üretilen skor dağılımına dayanır. Bir maçı açınca tam analiz, takım ve oyuncu karşılaştırmaları ile paylaşıma hazır metin gelir. Nasıl hesaplandığı <a href="#model" style="text-decoration:underline">Model</a> sayfasında.</p>`;
  const curEl = app.querySelector('.weeks a[aria-current]'); if (curEl) curEl.parentElement.scrollLeft = Math.max(0, curEl.offsetLeft - 120);
}

// ───────── MAÇ ANALİZİ ─────────
const CMP = [
  ['Genel güç', [['ppg', 'Maç başı puan', 2, 1], ['gfpm', 'Attığı gol / maç', 2, 1], ['gapm', 'Yediği gol / maç', 2, -1], ['xgf', 'Ürettiği xG / maç', 2, 1], ['xga', 'Rakibe verdiği xG / maç', 2, -1], ['xgd', 'xG farkı / maç', 2, 1], ['xpts', 'Beklenen puan (xP)', 1, 1], ['luck', 'Puan − xP (şans payı)', 1, 0]]],
  ['Hücum', [['shots', 'Şut / maç', 1, 1], ['sot', 'İsabetli şut / maç', 1, 1], ['shotAcc', 'Şut isabeti', 'p', 1], ['conv', 'Şutu gole çevirme', 'p', 1], ['finish', 'Gol − xG (bitiricilik)', 1, 1], ['bc', 'Net gol pozisyonu / maç', 2, 1], ['xgot', 'İsabetli şutların xG değeri (xGOT)', 2, 1], ['xgPerShot', 'Şut başına xG', 3, 1], ['inBox', 'Ceza sahası içinden şut oranı', 'p', 1], ['tib', 'Rakip ceza sahasında topla buluşma', 1, 1], ['xgSet', 'Duran toptan xG / maç', 2, 1], ['corners', 'Korner / maç', 1, 1], ['offs', 'Ofsayt / maç', 1, 0], ['pens', 'Kazandığı penaltı', 0, 1]]],
  ['Savunma', [['shotsA', 'Rakibin şutu / maç', 1, -1], ['sotA', 'Rakibin isabetli şutu / maç', 1, -1], ['savePct', 'Kurtarış oranı', 'p', 1], ['csPct', 'Gol yemediği maç oranı', 'p', 1], ['bcA', 'Rakibe verdiği net pozisyon / maç', 2, -1], ['tibA', 'Rakibin ceza sahasında topla buluşması', 1, -1], ['xgSetA', 'Duran toptan verdiği xG / maç', 2, -1], ['cornersA', 'Verdiği korner / maç', 1, -1], ['intc', 'Pas arası / maç', 1, 0], ['tackles', 'Top kapma girişimi / maç', 1, 0], ['tackleAcc', 'Top kapma başarısı', 'p', 1], ['clear', 'Uzaklaştırma / maç', 1, 0]]],
  ['Oyun kontrolü', [['poss', 'Topla oynama %', 1, 1], ['passes', 'Pas / maç', 0, 1], ['passAcc', 'Pas isabeti', 'p', 1], ['duel', 'İkili mücadele kazanma', 'p', 1], ['aerial', 'Hava topu kazanma', 'p', 1], ['drb', 'Başarılı çalım / maç', 1, 1]]],
  ['Disiplin', [['fouls', 'Faul / maç', 1, -1], ['foulsA', 'Kazandığı faul / maç', 1, 0], ['yc', 'Sarı kart / maç', 2, -1], ['rc', 'Kırmızı kart (toplam)', 0, -1]]],
  ['Maç akışı', [['sf', 'İlk golü attığı maç', 0, 1], ['sfPpg', 'Öne geçince maç başı puan', 2, 1], ['cfPpg', 'Geriye düşünce maç başı puan', 2, 1], ['behindWon', 'Geriden gelip aldığı puan', 0, 1], ['leadLost', 'Öndeyken kaybettiği puan', 0, -1], ['h1gf', 'İlk yarı attığı gol', 0, 1], ['h1ga', 'İlk yarı yediği gol', 0, -1], ['h2gf', 'İkinci yarı attığı gol', 0, 1], ['h2ga', 'İkinci yarı yediği gol', 0, -1], ['lateF', '76+ dakikada attığı gol', 0, 1], ['lateA', '76+ dakikada yediği gol', 0, -1]]],
  ['Kadro', [['t:squadValue', 'Kadro değeri (milyon €)', 1, 1], ['t:xiValue', 'Son 11 değeri (milyon €)', 1, 1], ['t:rating', 'Maç reytingi ortalaması', 2, 1], ['t:xiAge', 'Son 11 yaş ortalaması', 1, 0], ['t:changes', 'Maç başı 11 değişikliği', 1, 0], ['t:attn', 'İç saha seyirci ortalaması', 0, 0]]],
  ['Maç profili', [['o25', '2,5 gol üstü biten maç', 'p', 0], ['btts', 'İki takımın da gol attığı maç', 'p', 0], ['ftsPct', 'Gol atamadığı maç oranı', 'p', -1]]],
];
const fv = (v, f) => v == null ? '–' : f === 'p' ? pct(v) : nf(v, f);
function cmpGroups(fx, sp) {
  const H = T(fx.h), A = T(fx.a);
  const hs = sp === 'venue' ? H.home : sp === 'l5' ? H.l5 : H.all, as = sp === 'venue' ? A.away : sp === 'l5' ? A.l5 : A.all;
  const hr = sp === 'venue' ? H.ranks.home : sp === 'l5' ? null : H.ranks.all, ar = sp === 'venue' ? A.ranks.away : sp === 'l5' ? null : A.ranks.all;
  const groups = [];
  for (const [grp, rows] of CMP) {
    let html = `<div class="cmpgrp">${grp}</div><div class="cmp">`;
    for (const [k, lab, f, dir] of rows) {
      const tk = k.startsWith('t:'), a = tk ? H[k.slice(2)] : hs[k], b = tk ? A[k.slice(2)] : as[k]; if (a == null && b == null) continue;
      const lo = Math.min(a ?? 0, b ?? 0, 0), x = (a ?? 0) - lo, y = (b ?? 0) - lo, tot = x + y || 1;
      const better = dir === 0 || a == null || b == null || a === b ? 0 : (a > b) === (dir > 0) ? 1 : -1;
      html += `<div class="lab">${lab}</div>
        <div class="v ${better > 0 ? 'win' : better < 0 ? 'lose' : ''}">${fv(a, f)}${hr?.[k] ? `<small>${hr[k]}.</small>` : ''}</div>
        <div class="duo" title="${esc(H.name)} ${fv(a, f)} · ${esc(A.name)} ${fv(b, f)}"><i class="h" style="flex:${Math.max(x / tot, 0.02)}"></i><i class="a" style="flex:${Math.max(y / tot, 0.02)}"></i></div>
        <div class="v r ${better < 0 ? 'win' : better > 0 ? 'lose' : ''}">${ar?.[k] ? `<small>${ar[k]}.</small>` : ''}${fv(b, f)}</div>`;
    }
    groups.push([grp, html + '</div>']);
  }
  return groups;
}
function cmpBlock(fx) {
  const H = T(fx.h), A = T(fx.a), sp = UI.split, html = cmpGroups(fx, sp).map(g => g[1]).join('');
  const seg = [['all', 'Sezon geneli'], ['venue', 'İç saha / deplasman'], ['l5', 'Son 5 maç']].map(([k, l]) => `<button type="button" data-split="${k}" aria-pressed="${sp === k}">${l}</button>`).join('');
  return `<section class="panel"><div class="row" style="justify-content:space-between;margin-bottom:12px"><h2>Takım karşılaştırması</h2><div class="seg" role="group" aria-label="Karşılaştırma kapsamı">${seg}</div></div>
    <div class="row sub" style="justify-content:space-between;margin-bottom:10px"><span class="tm">${badge(fx.h, 'sm')}${esc(H.name)}${sp === 'venue' ? ' (iç saha)' : ''}</span><span class="tm">${esc(A.name)}${sp === 'venue' ? ' (deplasman)' : ''}${badge(fx.a, 'sm')}</span></div>
    ${html}<p class="sub" style="margin-top:12px">Değerin yanındaki küçük sayı, o metrikte 18 takım arasındaki sırayı gösterir (1 = en iyi). Kadro satırları her kapsamda sezon değeridir.</p></section>`;
}
function heat(o, pdf = false) {
  const mx = o.scores[0][2]; let h = '<div class="ax"></div>' + [0, 1, 2, 3, 4, 5].map(j => `<div class="ax">${j}</div>`).join('');
  for (let i = 0; i <= 5; i++) { h += `<div class="ax">${i}</div>`; for (let j = 0; j <= 5; j++) { const p = o.m[i][j]; const top = i === o.scores[0][0] && j === o.scores[0][1]; h += `<div class="cell ${top && !pdf ? 'top' : ''}" style="--p:${Math.round(p / mx * 62)}${pdf ? `;background:rgba(42,111,219,${(p / mx * 0.62).toFixed(3)})${top ? ';box-shadow:0 0 0 2px #14201C' : ''}` : ''}" title="${i}-${j}: ${pct(p, 1)}">${p >= 0.005 ? nf(p * 100, 0) : ''}</div>`; } }
  return `<div class="scroll"><div class="hm" role="img" aria-label="Skor olasılık matrisi">${h}</div></div>`;
}
function waterfall(fx, o) {
  const st = fx.steps.map(s => [...s]); st.push([o.lh, o.la]); const labs = [...D.model.stepLabels, 'Cezalı / eksik oyuncular'], off = D.model.stepOff || [];
  const deltas = st.map((s, i) => i ? (s[0] - s[1]) - (st[i - 1][0] - st[i - 1][1]) : 0), mx = Math.max(0.3, ...deltas.map(Math.abs));
  let h = `<div class="hd">Faktör</div><div class="hd n">Ev</div><div class="hd n">Dep</div><div class="hd">Gol farkına etkisi</div>`;
  st.forEach((s, i) => {
    const d = deltas[i], w = Math.abs(d) / mx * 36;
    h += `<div>${labs[i]}</div><div class="n">${nf(s[0])}</div><div class="n">${nf(s[1])}</div>
      ${off[i] ? '<div class="mut" style="font-size:12px">Denendi; isabeti artırmadığı için kapalı</div>' : `<div class="dv" title="${i ? sgn(d, 2) + ' gol' : 'başlangıç'}">${i && Math.abs(d) >= 0.005 ? `<i class="${d > 0 ? 'p' : 'n'}" style="width:${w}%"></i><span style="${d > 0 ? `left:calc(50% + ${w}% + 5px)` : `right:calc(50% + ${w}% + 5px)`}">${sgn(d, 2)}</span>` : ''}</div>`}`;
  });
  return `<div class="scroll"><div class="wf" style="min-width:440px">${h}</div></div>`;
}
function bandsBlock(tid, split) {
  const s = T(tid)[split], mx = Math.max(1, ...s.bF, ...s.bA), labs = ['1–15', '16–30', '31–45', '46–60', '61–75', '76–90'];
  return `<div class="bands">${labs.map((l, i) => `<div class="col"><div class="bars"><i class="f" style="height:${s.bF[i] / mx * 100}%" title="${l}. dk: ${s.bF[i]} gol attı"></i><i class="ag" style="height:${s.bA[i] / mx * 100}%" title="${l}. dk: ${s.bA[i]} gol yedi"></i></div><span class="num">${s.bF[i]}–${s.bA[i]}</span><span>${l}</span></div>`).join('')}</div>`;
}
const FLAG = { 'kirmizi': ['bad', 'Kırmızı kart cezalısı'], 'sari-ceza': ['bad', 'Sarı kart cezalısı'], 'sari-sinir': ['warn', 'Kart sınırında'], 'kadro-disi': ['warn', 'Son maçta kadroda yoktu'] };
const flagTags = (p, only) => p.flags.filter(f => !only || only.includes(f)).map(f => `<span class="tag ${FLAG[f][0]}">${FLAG[f][1]}</span>`).join(' ');
function xiBlock(tid, abs) {
  const t = T(tid), xi = t.players.filter(p => p.xi && !abs.has(p.id)), L = { G: 'Kaleci', D: 'Savunma', M: 'Orta saha', F: 'Hücum' };
  return `<div class="xi">${['G', 'D', 'M', 'F'].map(l => `<div class="ln"><b>${L[l]}</b>${xi.filter(p => p.pos === l).map(p => `<span class="chip">${esc(p.n)}</span>`).join('') || '<span class="mut">–</span>'}</div>`).join('')}</div>
    <p class="sub" style="margin-top:8px">Son maçtaki diziliş: ${esc(t.lastFormation || '–')} · son üç maçın ilk 11'lerine göre</p>`;
}
function scorers(tid, lam, abs, pdf = false) {
  const ps = T(tid).players.filter(p => !abs.has(p.id) && p.gs > 0.02).map(p => ({ p, pr: 1 - Math.exp(-lam * p.gs) })).sort((a, b) => b.pr - a.pr).slice(0, 6);
  return `<div class="scroll sc"><table><thead><tr><th class="l">Oyuncu</th><th>Gol</th><th>xG</th>${pdf ? '' : '<th>Asist</th>'}<th>Reyting</th><th>${pdf ? 'Gol olasılığı' : 'Gol atma olasılığı'}</th></tr></thead><tbody>${ps.map(({ p, pr }) => `<tr><td class="l">${esc(p.n)} <span class="mut">${p.pos}</span></td><td>${p.g}</td><td>${nf(p.xg, 1)}</td>${pdf ? '' : `<td>${p.a}</td>`}<td>${p.fr != null ? nf(p.fr, 2) : '–'}</td><td>${pct(pr)}<span class="cellbar"><i style="width:${Math.min(100, pr * 160)}%"></i></span></td></tr>`).join('')}</tbody></table></div>`;
}
function absentBlock(fx, tid, abs) {
  const out = outOf(fx, tid), oById = Object.fromEntries((out || []).filter(o => o.p).map(o => [o.p, o]));
  const ps = T(tid).players.filter(p => p.e >= 0.12 || oById[p.id] || (!out && p.flags.length)).sort((a, b) => (oById[b.id] ? 1 : 0) - (oById[a.id] ? 1 : 0) || (b.ax + b.dx) - (a.ax + a.dx)).slice(0, 20);
  const tags = p => { const o = oById[p.id]; return (o ? `<span class="tag ${isDoubt(o) ? 'warn' : 'bad'}">${o.t === 's' ? 'Cezalı' : isDoubt(o) ? 'Sakat · ' + trRet(o.ret) : 'Sakat · ' + trRet(o.ret)}</span>` : '') + (out ? flagTags(p, ['sari-sinir']) : flagTags(p)); };
  const extra = (out || []).filter(o => !o.p);
  return `<div class="stack"><div class="tm">${badge(tid, 'sm')}${esc(T(tid).name)}</div><div class="absent">${ps.map(p => `<label><input type="checkbox" id="abs-${fx.id}-${p.id}" data-abs="${p.id}" ${abs.has(p.id) ? 'checked' : ''}><span class="nm">${esc(p.n)}</span>${tags(p)}</label>`).join('')}</div>
    ${extra.length ? `<p class="sub">Listede olup kadro verisiyle eşleşmeyenler: ${extra.map(o => `${esc(o.n)} (${o.t === 's' ? 'cezalı' : trRet(o.ret)})`).join(', ')}</p>` : ''}</div>`;
}
function h2hBlock(fx) {
  const k = [fx.h, fx.a].sort().join('-'), ms = (D.h2h[k] || []).slice().reverse(); if (!ms.length) return `<p class="sub">Son dört sezonda Süper Lig'de karşılaşmadılar.</p>`;
  let w = 0, d = 0, l = 0, gf = 0, ga = 0; for (const [, h, hg, ag] of ms) { const f = h === fx.h ? hg : ag, a = h === fx.h ? ag : hg; gf += f; ga += a; if (f > a) w++; else if (f === a) d++; else l++; }
  return `<div class="tiles" style="margin-bottom:12px"><div class="tile"><div class="v">${w}</div><div class="l">${esc(T(fx.h).name)} galibiyeti</div></div><div class="tile"><div class="v">${d}</div><div class="l">Beraberlik</div></div><div class="tile"><div class="v">${l}</div><div class="l">${esc(T(fx.a).name)} galibiyeti</div></div><div class="tile"><div class="v">${nf((gf + ga) / ms.length, 1)}</div><div class="l">Maç başı gol</div></div></div>
    <div class="scroll"><table><tbody>${ms.slice(0, 8).map(([dt, h, hg, ag]) => { const a = h === fx.h ? fx.a : fx.h; return `<tr><td class="l mut">${fDay.format(new Date(dt))} ${dt.slice(0, 4)}</td><td>${esc(T(h).name)}</td><td class="c num">${hg} – ${ag}</td><td class="l">${esc(T(a).name)}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="sub" style="margin-top:8px">2023-24'ten bu yana Süper Lig maçları (${ms.length} maç).</p>`;
}
function formBlock(tid) {
  const f = formOf(tid, 6).reverse();
  return `<div class="scroll"><table><tbody>${f.map(x => `<tr><td class="l mut">${fDay.format(new Date(x.m.d))}</td><td class="l">${x.home ? 'İç saha' : 'Deplasman'}</td><td class="l">${esc(T(x.opp).name)}</td><td class="c num">${x.f} – ${x.a}</td><td class="c"><span class="res ${x.r}">${x.r}</span></td><td title="xG">${x.m.st ? nf(x.m.st[x.home ? 0 : 1][7], 1) + ' – ' + nf(x.m.st[x.home ? 1 : 0][7], 1) : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
function spark(arr, col = 'var(--seq)') {
  if (!arr || arr.length < 2) return ''; const mn = Math.min(...arr), mx = Math.max(...arr), W = 300, Hh = 44, x = i => 4 + i / (arr.length - 1) * (W - 8), y = v => Hh - 6 - (v - mn) / (mx - mn || 1) * (Hh - 12);
  return `<svg class="spark" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Elo gelişimi: ${arr[0]} → ${arr[arr.length - 1]}"><polyline fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke" points="${arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/><circle cx="${x(arr.length - 1)}" cy="${y(arr[arr.length - 1])}" r="3.5" fill="${col}"/></svg>`;
}

// yorum üretimi
function insights(fx, o) {
  const H = T(fx.h), A = T(fx.a), out = [], v = verdict(o);
  const push = (w, t) => out.push({ w, t });
  const ed = H.elo - A.elo;
  if (Math.abs(ed) >= 60) push(Math.abs(ed) / 40, `Güç dengesi ${esc((ed > 0 ? H : A).name)} lehine: Elo sıralamasında ${ed > 0 ? H.eloRank : A.eloRank}. sıradaki ekip, ${ed > 0 ? A.eloRank : H.eloRank}. sıradaki rakibinden ${Math.abs(ed)} puan önde.`);
  else push(1.2, `İki takım güç olarak birbirine yakın: Elo farkı yalnızca ${Math.abs(ed)} puan (${esc(H.name)} ${H.eloRank}., ${esc(A.name)} ${A.eloRank}. sırada).`);
  if (H.home.mp >= 3 && A.away.mp >= 3) {
    const hp = H.home.ppg, ap = A.away.ppg;
    push(Math.abs(hp - ap) * 1.6 + 0.6, `${esc(gen(fx.h))} iç saha karnesi ${H.home.w}G ${H.home.d}B ${H.home.l}M (maç başı ${nf(hp)} puan, ${H.home.gf} gol attı ${H.home.ga} yedi); ${esc(gen(fx.a))} deplasman karnesi ${A.away.w}G ${A.away.d}B ${A.away.l}M (maç başı ${nf(ap)} puan).`);
  }
  const f5 = [H.l5, A.l5]; if (f5[0].mp >= 4 && f5[1].mp >= 4 && Math.abs(f5[0].pts - f5[1].pts) >= 4) { const b = f5[0].pts > f5[1].pts ? H : A, w = b === H ? A : H; push(Math.abs(f5[0].pts - f5[1].pts) / 3, `Form ${esc(b.name)} tarafında: son 5 maçta ${b.l5.pts} puan toplarken ${esc(w.name)} ${w.l5.pts} puanda kaldı.`); }
  const mu = (X, Y, hx) => { const ar = X.ranks.all.xgf, dr = Y.ranks.all.xga; if (ar <= 6 && dr >= 12) push(2.2, `Eşleşme ${esc(X.name)} hücumuna uygun: maç başı ${nf(X.all.xgf)} xG ile ligin ${ar}. en üretken hücumu, rakibe maç başı ${nf(Y.all.xga)} xG veren ${dr}. sıradaki savunmayla karşılaşıyor.`); else if (ar >= 12 && dr <= 6) push(1.6, `${esc(X.name)} hücumu zorlanabilir: xG üretiminde ${ar}. sırada ve karşısında ligin ${dr}. en az pozisyon veren savunması var.`); };
  mu(H, A); mu(A, H);
  for (const X of [H, A]) {
    if (X.all.luck >= 4) push(1.5, `${esc(X.name)} beklenen puanının ${nf(X.all.luck, 1)} puan üzerinde (xP ${nf(X.all.xpts, 1)}, gerçek ${X.all.pts}); pozisyon kalitesi aynı kalırsa sonuçların bir miktar gerilemesi beklenir.`);
    if (X.all.luck <= -4) push(1.5, `${esc(X.name)} oyununun karşılığını alamıyor: beklenen puanı ${nf(X.all.xpts, 1)}, topladığı ${X.all.pts}. Performans sürerse puan ortalaması yükselmeye aday.`);
    if (X.all.mp >= 6 && X.all.lateF >= 5) push(1.1, `${esc(X.name)} maçların sonunda tehlikeli: 76. dakikadan sonra ${X.all.lateF} gol attı.`);
    if (X.all.mp >= 6 && X.all.lateA >= 5) push(1.1, `${esc(X.name)} son bölümde kırılgan: 76. dakikadan sonra ${X.all.lateA} gol yedi.`);
    if (X.streaks.win >= 3) push(1.3 + X.streaks.win * 0.2, `${esc(X.name)} ligde üst üste ${X.streaks.win} maç kazandı.`);
    else if (X.streaks.unbeaten >= 5) push(1.2, `${esc(X.name)} ligde ${X.streaks.unbeaten} maçtır yenilmiyor.`);
    if (X.streaks.winless >= 4) push(1.2 + X.streaks.winless * 0.15, `${esc(X.name)} ligde ${X.streaks.winless} maçtır kazanamıyor.`);
    if (X.streaks.noGoal >= 2) push(1.2, `${esc(X.name)} son ${X.streaks.noGoal} lig maçında gol atamadı.`);
  }
  const rh = fx.rest[0].prev, ra = fx.rest[1].prev;
  if (fx.near && rh && ra) {
    if (Math.abs(rh.days - ra.days) >= 2 && Math.min(rh.days, ra.days) < 5) { const tired = rh.days < ra.days ? H : A, td = Math.min(rh.days, ra.days), od = Math.max(rh.days, ra.days), pv = rh.days < ra.days ? rh : ra; push(1.8, `Dinlenme farkı var: ${esc(tired.name)} ${nf(td, 0)} gün önce ${pv.comp !== 'Süper Lig' ? pv.comp + ' maçı' : 'lig maçı'} oynadı, rakibi ${nf(od, 0)} gündür dinleniyor.`); }
    for (const [X, r] of [[H, fx.rest[0]], [A, fx.rest[1]]]) if (r.next && r.next.comp !== 'Süper Lig' && r.next.days < 4) push(1.0, `${esc(X.name)} bu maçtan ${nf(r.next.days, 0)} gün sonra ${r.next.comp} maçına çıkacak; rotasyon ihtimali var.`);
  }
  if (fx.info) {
    for (const tid of [fx.h, fx.a]) { const key = outOf(fx, tid).filter(o => o.p && !isDoubt(o)).map(o => ({ o, p: T(tid).players.find(x => x.id === o.p) })).filter(x => x.p && (x.p.e >= 0.25 || (x.o.mv || 0) >= 5)).sort((a, b) => (b.p.ax + b.p.dx) - (a.p.ax + a.p.dx));
      if (key.length) push(1.9 + key.length * 0.35, `${esc(T(tid).name)} eksikleri: ${key.slice(0, 5).map(x => `${esc(x.p.n)} (${x.o.t === 's' ? 'cezalı' : 'sakat'})`).join(', ')}.`);
      const dbt = outOf(fx, tid).filter(o => o.p && isDoubt(o)).map(o => T(tid).players.find(x => x.id === o.p)).filter(x => x && x.e >= 0.3);
      if (dbt.length) push(1.0, `${esc(T(tid).name)} tarafında durumu belirsiz: ${dbt.map(x => esc(x.n)).join(', ')}.`); }
    const rf = fx.info.ref; if (rf?.yc && rf.ycAvg && rf.n >= 8) { const k = rf.yc / rf.ycAvg; if (k >= 1.12 || k <= 0.88) push(1.1, `Hakem ${esc(rf.name)} ${k > 1 ? 'kart göstermeye yatkın' : 'az kart gösteren bir hakem'}: maç başı ${nf(rf.yc)} sarı kart (lig ortalaması ${nf(rf.ycAvg)}), ${rf.n} maçta ${rf.pen ?? 0} penaltı.`); }
    const wx = fx.info.wx; if (wx && /rain|snow|thunder|shower/.test(wx.key || '') && !/light/.test(wx.key || '')) push(0.9, `Hava tahmini: ${trWx(wx).toLocaleLowerCase('tr')}, ${wx.t}°C. Zemin oyunun temposunu etkileyebilir.`);
  }
  for (const tid of [fx.h, fx.a]) if (!fx.info && isNext(fx, tid)) {
    const sus = T(tid).players.filter(p => (p.flags.includes('kirmizi') || p.flags.includes('sari-ceza')) && p.e >= 0.2);
    if (sus.length) push(1.7 + sus.length * 0.3, `${esc(T(tid).name)} tarafında kart cezası görünen isim${sus.length > 1 ? 'ler' : ''}: ${sus.map(p => esc(p.n)).join(', ')} (kart kayıtlarından çıkarım; resmî listeyi kontrol edin).`);
    const out2 = T(tid).players.filter(p => p.flags.includes('kadro-disi'));
    if (out2.length) push(1.2, `${esc(T(tid).name)} son maçta düzenli oynayan ${out2.map(p => esc(p.n)).join(', ')} olmadan çıktı; durumları belirsiz.`);
  }
  const k = [fx.h, fx.a].sort().join('-'), hh = (D.h2h[k] || []).slice(-6);
  if (hh.length >= 4) { let w = 0, l = 0; for (const [, h, hg, ag] of hh) { const f = h === fx.h ? hg : ag, a = h === fx.h ? ag : hg; if (f > a) w++; else if (f < a) l++; } if (Math.abs(w - l) >= 3) push(1.2, `Aralarındaki son ${hh.length} lig maçında ${esc((w > l ? H : A).name)} ${Math.max(w, l)} kez kazandı.`); }
  if (fx.mkt) { const dh = o.p1 - fx.mkt[0], da = o.p2 - fx.mkt[2]; if (Math.max(Math.abs(dh), Math.abs(da)) >= 0.1) { const hSide = Math.abs(dh) >= Math.abs(da), X = hSide ? H : A, dd = hSide ? dh : da, mp = hSide ? fx.mkt[0] : fx.mkt[2], op = hSide ? o.p1 : o.p2; push(1.6, `Model ile bahis piyasası ayrışıyor: ${esc(X.name)} galibiyetine model ${pct(op)}, piyasa ${pct(mp)} veriyor. Model ${esc(X.name)} tarafını piyasadan ${dd > 0 ? 'daha güçlü' : 'daha zayıf'} görüyor.`); } }
  if (o.o25 >= 0.6) push(1.3, `Gollü maç profili: toplam gol beklentisi ${nf(o.lh + o.la)}; 2,5 gol üstü olasılığı ${pct(o.o25)}.`);
  if (o.o25 <= 0.42) push(1.3, `Az gollü maç profili: toplam gol beklentisi ${nf(o.lh + o.la)}; 2,5 gol altı olasılığı ${pct(1 - o.o25)}.`);
  return out.sort((a, b) => b.w - a.w);
}
function summary(fx, o) {
  const H = T(fx.h), A = T(fx.a), v = verdict(o), s = o.scores[0], fav = v.side === 'h' ? H : v.side === 'a' ? A : null;
  const p1 = `${esc(H.name)} ligde ${H.pos}. sırada (${H.all.pts} puan, ${H.all.w}G ${H.all.d}B ${H.all.l}M), ${esc(A.name)} ${A.pos}. sırada (${A.all.pts} puan, ${A.all.w}G ${A.all.d}B ${A.all.l}M). ` +
    (v.gap < 0.08 ? `Model bu maçı dengede görüyor: ev sahibi galibiyeti ${pct(o.p1)}, beraberlik ${pct(o.px)}, deplasman galibiyeti ${pct(o.p2)}.` : `Model ${esc(fav.name)} tarafını ${v.label.toLocaleLowerCase('tr')} olarak görüyor: ev sahibi galibiyeti ${pct(o.p1)}, beraberlik ${pct(o.px)}, deplasman galibiyeti ${pct(o.p2)}.`);
  const p2 = `Beklenen gol ${esc(H.name)} için ${nf(o.lh)}, ${esc(A.name)} için ${nf(o.la)}. En olası skor ${s[0]}-${s[1]} (${pct(s[2], 1)}); ardından ${o.scores.slice(1, 4).map(x => `${x[0]}-${x[1]}`).join(', ')} geliyor. İki takımın da gol atma olasılığı ${pct(o.btts)}, 2,5 gol üstü ${pct(o.o25)}.`;
  return [p1, p2];
}
function shareText(fx, o, ins) {
  const H = T(fx.h), A = T(fx.a), s = o.scores[0], d = new Date(fx.d), tag = x => '#' + x.name.replace(/[^\p{L}\p{N}]/gu, '');
  return [`⚽ ${H.name} – ${A.name} | ${wkLabel(fx.wk)}`, `🗓 ${fDay.format(d)} ${fTime.format(d)}`, '',
    `📊 Model tahmini`, `${H.name} kazanır: ${pct(o.p1)}`, `Beraberlik: ${pct(o.px)}`, `${A.name} kazanır: ${pct(o.p2)}`, '',
    `🎯 Beklenen gol: ${nf(o.lh)} – ${nf(o.la)}`, `En olası skor: ${s[0]}-${s[1]}`, `2,5 üst: ${pct(o.o25)} · Karşılıklı gol: ${pct(o.btts)}`, '',
    `🔑 Öne çıkanlar`, ...ins.slice(0, 3).map(i => '• ' + i.t.replace(/&#39;/g, "'").replace(/&amp;/g, '&')), '',
    `İstatistiksel model çıktısıdır, kesinlik taşımaz.`, `#SüperLig ${tag(H)} ${tag(A)}`].join('\n');
}

function marketRow(fx, o) {
  if (!fx.mkt) return ''; const m = { p1: fx.mkt[0], px: fx.mkt[1], p2: fx.mkt[2] };
  return `<div class="stack" style="gap:4px;margin-top:10px"><div class="row sub" style="justify-content:space-between"><span>Bahis piyasasının beklentisi (maç öncesi oranlardan, karşılaştırma için)</span><span class="num">${pct(m.p1)} · ${pct(m.px)} · ${pct(m.p2)}</span></div>${pbar(m)}</div>`;
}
function infoStrip(fx) {
  const I = fx.info; if (!I) return ''; const t = [];
  if (I.ref) t.push([esc(I.ref.name), `Hakem${I.ref.yc ? ` · maç başı ${nf(I.ref.yc)} sarı (lig ort. ${nf(I.ref.ycAvg)})` : ''}${I.ref.n ? ` · ${I.ref.n} maç, ${I.ref.pen ?? 0} penaltı, ${I.ref.rc ?? 0} kırmızı` : ''}`]);
  if (I.wx) t.push([`${I.wx.t}°C · ${esc(trWx(I.wx))}`, `Hava tahmini${I.wx.rain != null ? ` · yağış olasılığı %${I.wx.rain}` : ''}`]);
  if (I.st) t.push([esc(I.st.name), `${esc(I.st.city || '')}${I.st.cap ? ` · kapasite ${n0(I.st.cap)}` : ''}${T(fx.h).attn ? ` · sezon ortalaması ${n0(T(fx.h).attn)} seyirci` : ''}`]);
  if (I.coach?.[0] || I.coach?.[1]) t.push([`${esc(I.coach[0] || '–')} · ${esc(I.coach[1] || '–')}`, 'Teknik direktörler']);
  return `<div class="tiles info">${t.map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div>`;
}
function viewMatch(id) {
  const fx = D.fixtures.find(f => f.id === id); if (!fx) { const pm = D.played.find(m => m.id === id); return pm ? viewPlayed(pm) : notFound(); }
  const H = T(fx.h), A = T(fx.a), o = calc(fx), v = verdict(o), d = new Date(fx.d), ins = insights(fx, o), sm = summary(fx, o), abs = o.abs;
  CUR = { fx, o, ins };
  const mk = [['2,5 gol üstü', o.o25], ['1,5 gol üstü', o.o15], ['3,5 gol üstü', o.o35], ['Karşılıklı gol', o.btts], [`${H.name} gol yemez`, o.csH], [`${A.name} gol yemez`, o.csA], [`${H.name} veya beraberlik`, o.p1 + o.px], [`${A.name} veya beraberlik`, o.p2 + o.px]];
  const restTxt = r => r.prev ? `${nf(r.prev.days, 0)} gün önce ${esc(r.prev.comp)}${r.prev.away ? ' (deplasman)' : ''}` : '–';
  app.innerHTML = `
    <div class="row sub"><a href="#hafta-${fx.wk > 0 ? fx.wk : 'ert'}">← ${wkLabel(fx.wk)}</a><span>·</span><span>${fDayL.format(d)} ${fTime.format(d)}</span>${fx.info?.st || !fx.v ? '' : `<span>·</span><span>${esc(fx.v)}</span>`}</div>
    <section class="panel stack" style="gap:16px">
      <div class="hero">
        <a class="t" href="#takim-${fx.h}">${badge(fx.h, 'lg')}<h1>${esc(H.name)}</h1><span class="sub">${H.pos}. sıra · ${H.all.pts} puan</span><span>${formPills(fx.h)}</span></a>
        <div class="c"><span class="eyebrow">Beklenen gol</span><span class="xg">${nf(o.lh)} – ${nf(o.la)}</span><span class="tag ${v.cls}">${v.label}${v.side !== 'x' && v.gap >= 0.08 ? ': ' + esc((v.side === 'h' ? H : A).name) : ''}</span><span class="sub">En olası skor <b class="num" style="font-size:1.15rem">${o.scores[0][0]}-${o.scores[0][1]}</b></span></div>
        <a class="t" href="#takim-${fx.a}">${badge(fx.a, 'lg')}<h1>${esc(A.name)}</h1><span class="sub">${A.pos}. sıra · ${A.all.pts} puan</span><span>${formPills(fx.a)}</span></a>
      </div>
      <div>${plab(o).replace('plab"', 'plab" style="font-size:1.5rem"')}${pbar(o, 'tall')}<div style="margin-top:8px">${KEY}</div>${marketRow(fx, o)}</div>
    </section>

    ${infoStrip(fx)}
    <div class="grid2">
      <section class="panel"><h2>Maç analizi</h2><div class="prose"><p>${sm[0]}</p><p>${sm[1]}</p><ul>${ins.slice(0, 7).map(i => `<li>${i.t}</li>`).join('')}</ul></div></section>
      <section class="panel stack"><h2>Paylaşım metni</h2><p class="sub">Analizin kısa hâli; kopyalayıp gönderinize yapıştırabilirsiniz. Görsel, özetin paylaşıma hazır kartıdır; PDF rapor bu sayfadaki bütün analizi tek dosyada toplar.</p>
        <textarea class="share" id="share-${fx.id}" readonly aria-label="Paylaşım metni">${esc(shareText(fx, o, ins))}</textarea>
        <div class="row"><button class="btn" type="button" data-copy="share-${fx.id}">Metni kopyala</button><button class="btn ghost" type="button" data-viz-open aria-expanded="${UI.viz.open}">${UI.viz.open ? 'Görseli gizle' : 'Görsel oluştur'}</button><button class="btn ghost" type="button" data-pdf>PDF rapor</button><button class="btn ghost" type="button" data-pdf-share hidden>PDF'i paylaş</button><span class="sub" id="copy-msg" role="status"></span></div></section>
    </div>
    ${UI.viz.open ? vizPanel() : ''}

    <div class="grid2">
      <section class="panel"><h2>Skor olasılıkları</h2><p class="sub" style="margin-bottom:10px">Satır: ${esc(H.name)} golü · sütun: ${esc(A.name)} golü · hücreler yüzde</p>${heat(o)}
        <div class="row" style="margin-top:12px">${o.scores.slice(0, 6).map(x => `<span class="tag"><b class="num">${x[0]}-${x[1]}</b> ${pct(x[2], 1)}</span>`).join('')}</div></section>
      <section class="panel"><h2>Maç içi beklentiler</h2>
        <div class="scroll"><table><tbody>${mk.map(([l, p]) => `<tr><td class="l">${esc(l)}</td><td>${pct(p)}<span class="cellbar"><i style="width:${p * 100}%"></i></span></td></tr>`).join('')}
          <tr><td class="l">İlk yarı sonucu (ev · berabere · dep)</td><td>${pct(o.ht[0])} · ${pct(o.ht[1])} · ${pct(o.ht[2])}</td></tr></tbody></table></div>
        <div class="tiles" style="margin-top:12px">
          <div class="tile"><div class="v">${nf(fx.ex.sh[0], 1)} – ${nf(fx.ex.sh[1], 1)}</div><div class="l">Beklenen şut</div></div>
          <div class="tile"><div class="v">${nf(fx.ex.co[0], 1)} – ${nf(fx.ex.co[1], 1)}</div><div class="l">Beklenen korner</div></div>
          <div class="tile"><div class="v">${nf(fx.ex.yc[0], 1)} – ${nf(fx.ex.yc[1], 1)}</div><div class="l">Beklenen sarı kart</div></div>
          <div class="tile"><div class="v">%${nf(fx.ex.poss, 0)} – %${nf(100 - fx.ex.poss, 0)}</div><div class="l">Topla oynama</div></div>
        </div></section>
    </div>

    <section class="panel"><h2>Tahmin nasıl oluştu?</h2><p class="sub" style="margin-bottom:12px">Lig ortalamasından başlanır; her satır bir faktörün eklenmesinden sonraki beklenen golü ve farkı kimin lehine değiştirdiğini gösterir (mavi ev sahibi, turuncu deplasman).</p>${waterfall(fx, o)}</section>

    <section class="panel stack"><h2>Eksik oyuncu senaryosu</h2><p class="sub">Oynamayacağını bildiğiniz oyuncuları işaretleyin; tahmin anında güncellenir. ${fx.info ? 'Güncel sakat ve cezalı listesindeki oyuncular önceden işaretlidir; durumu şüpheli olanlar işaretsiz bırakılır.' : 'Bu maç için güncel sakat/cezalı listesi henüz yok; kart cezalıları kart kayıtlarından çıkarılıp önceden işaretlenir.'}</p>
      <div class="grid2">${absentBlock(fx, fx.h, abs)}${absentBlock(fx, fx.a, abs)}</div>
      <div class="row"><span class="sub">Eksikler hariç temel beklenti: ${nf(o.base[0])} – ${nf(o.base[1])} · işaretlilerle: <b>${nf(o.lh)} – ${nf(o.la)}</b></span><button class="btn ghost" type="button" data-reset-abs>Sıfırla</button></div></section>

    ${cmpBlock(fx)}

    <div class="grid2">
      <section class="panel"><h2>${esc(H.name)} · son maçlar</h2>${formBlock(fx.h)}<p class="sub" style="margin:10px 0 2px">Elo gelişimi (sezon başı ${H.eloHist[0]} → ${H.elo})</p>${spark(H.eloHist)}<p class="sub">Son maç: ${restTxt(fx.rest[0])}</p></section>
      <section class="panel"><h2>${esc(A.name)} · son maçlar</h2>${formBlock(fx.a)}<p class="sub" style="margin:10px 0 2px">Elo gelişimi (sezon başı ${A.eloHist[0]} → ${A.elo})</p>${spark(A.eloHist)}<p class="sub">Son maç: ${restTxt(fx.rest[1])}</p></section>
    </div>

    <div class="grid2">
      <section class="panel"><h2>Gol dakikaları · ${esc(H.name)} <span class="mut" style="font-weight:500">iç saha</span></h2>${bandsBlock(fx.h, 'home')}</section>
      <section class="panel"><h2>Gol dakikaları · ${esc(A.name)} <span class="mut" style="font-weight:500">deplasman</span></h2>${bandsBlock(fx.a, 'away')}</section>
    </div>
    <div class="key"><span><i style="background:var(--good)"></i>Attığı gol</span><span><i style="background:var(--bad);opacity:.75"></i>Yediği gol</span></div>

    <div class="grid2">
      <section class="panel"><h2>${esc(H.name)} · muhtemel 11</h2>${xiBlock(fx.h, abs)}<h3 style="margin:16px 0 8px">Gol beklentisi en yüksek oyuncular</h3>${scorers(fx.h, o.lh, abs)}</section>
      <section class="panel"><h2>${esc(A.name)} · muhtemel 11</h2>${xiBlock(fx.a, abs)}<h3 style="margin:16px 0 8px">Gol beklentisi en yüksek oyuncular</h3>${scorers(fx.a, o.la, abs)}</section>
    </div>

    <section class="panel"><h2>Aralarındaki maçlar</h2>${h2hBlock(fx)}</section>`;
  if (UI.viz.open) drawViz();
}
function viewPlayed(m) {
  const H = T(m.h), A = T(m.a), d = new Date(m.d), L = ['Şut', 'İsabetli şut', 'Topla oynama %', 'Korner', 'Faul', 'Sarı kart', 'Kırmızı kart', 'xG', 'Pas', 'İsabetli pas', 'Ofsayt', 'Kurtarış', 'Net gol pozisyonu', 'Rakip ceza sahasında topla buluşma', 'xGOT'];
  const rows = m.st ? L.map((l, i) => { const a = m.st[0][i], b = m.st[1][i], t = a + b || 1; if (a == null && b == null) return ''; return `<div class="lab">${l}</div><div class="v">${nf(a, i === 7 || i === 14 ? 2 : i === 2 ? 1 : 0)}</div><div class="duo"><i class="h" style="flex:${Math.max(a / t, .02)}"></i><i class="a" style="flex:${Math.max(b / t, .02)}"></i></div><div class="v r">${nf(b, i === 7 || i === 14 ? 2 : i === 2 ? 1 : 0)}</div>`; }).join('') : '';
  const q = m.live || m.pre, o = q ? { p1: q[0], px: q[1], p2: q[2] } : null;
  app.innerHTML = `<div class="row sub"><a href="#hafta-${m.wk > 0 ? m.wk : 'ert'}">← ${wkLabel(m.wk)}</a><span>·</span><span>${fDayL.format(d)}</span>${m.ref ? `<span>·</span><span>Hakem: ${esc(m.ref)}</span>` : ''}${m.att ? `<span>·</span><span>${n0(m.att)} seyirci</span>` : ''}</div>
    <section class="panel stack" style="gap:16px"><div class="hero">
      <a class="t" href="#takim-${m.h}">${badge(m.h, 'lg')}<h1>${esc(H.name)}</h1><span class="sub">${esc(m.f?.[0] || '')}</span></a>
      <div class="c"><span class="eyebrow">Maç sonucu</span><span class="xg">${m.hg} – ${m.ag}</span>${m.ht ? `<span class="sub">İlk yarı ${m.ht[0]}-${m.ht[1]}</span>` : ''}</div>
      <a class="t" href="#takim-${m.a}">${badge(m.a, 'lg')}<h1>${esc(A.name)}</h1><span class="sub">${esc(m.f?.[1] || '')}</span></a></div>
      ${m.goals.length ? `<div class="row" style="justify-content:center">${m.goals.map(g => `<span class="tag">${badge(g[2] ? m.a : m.h, 'sm')} ${g[0]}'${g[1] ? '+' + g[1] : ''} ${esc(g[3] || '')}${g[4] === 'p' ? ' (P)' : g[4] === 'og' ? ' (KK)' : ''}</span>`).join('')}</div>` : ''}</section>
    <div class="grid2">
      ${o ? `<section class="panel stack"><h2>Maç öncesi tahmin</h2>${plab(o)}${pbar(o, 'tall')}${KEY}<p class="sub">Beklenen gol ${nf(q[3])} – ${nf(q[4])}. ${m.live ? `Bu, maç başlamadan önce sitede yayınlanan tahmindir (${fStamp.format(new Date(m.live[5]))}).` : 'Bu tahmin geriye dönüktür: bugünkü model yalnızca maç gününden önceki veriyle çalıştırılmıştır.'}</p></section>` : ''}
      ${rows ? `<section class="panel"><h2>Maç istatistikleri</h2><div class="cmp">${rows}</div></section>` : ''}
    </div>`;
}

// ───────── LİG ─────────
function viewLeague() {
  const n = D.table.length, L = D.league;
  const rows = D.table.map((r, i) => { const t = T(r.id), s = D.sim.teams[r.id]; return `<tr class="${i < 4 ? 'zone-t' : i >= n - 3 ? 'zone-b' : ''}"><td class="c num">${i + 1}</td><td class="l">${tlink(r.id)}</td><td>${r.mp}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}:${r.ga}</td><td>${sgn(r.gf - r.ga, 0)}</td><td><b>${r.pts}</b></td><td>${nf(t.all.xpts, 1)}</td><td>${nf(t.all.xgd, 2)}</td><td>${t.elo}</td><td class="l">${formPills(r.id)}</td></tr>`; }).join('');
  const sim = [...D.table].sort((a, b) => D.sim.teams[b.id].xp - D.sim.teams[a.id].xp).map(r => { const s = D.sim.teams[r.id], c = (p) => `<td>${p >= 0.0005 ? pct(p, p < 0.1 ? 1 : 0) : '<span class="mut">–</span>'}${p >= 0.0005 ? `<span class="cellbar"><i style="width:${p * 100}%"></i></span>` : '<span class="cellbar"></span>'}</td>`; return `<tr><td class="l">${tlink(r.id)}</td><td>${r.pts}</td><td><b>${nf(s.xp, 1)}</b></td><td class="mut">${s.lo}–${s.hi}</td><td>${nf(s.avgPos, 1)}</td>${c(s.title)}${c(s.top4)}${c(s.rel)}</tr>`; }).join('');
  const all = Object.values(D.teams).flatMap(t => t.players.map(p => ({ ...p, tid: t.id })));
  const top = (k, lab, f = p => p[k]) => `<section class="panel"><h3>${lab}</h3><div class="scroll"><table><tbody>${[...all].sort((a, b) => f(b) - f(a)).slice(0, 8).map(p => `<tr><td class="l">${esc(p.n)}</td><td class="l">${tlink(p.tid)}</td><td><b>${nf(f(p), Number.isInteger(f(p)) ? 0 : f(p) > 20 ? 1 : 2)}</b></td></tr>`).join('')}</tbody></table></div></section>`;
  app.innerHTML = `<div class="stack"><span class="eyebrow">${esc(D.season)} sezonu · ${L.matches} maç oynandı</span><h1>Lig tablosu ve sezon projeksiyonu</h1></div>
    <section class="panel"><h2>Puan durumu</h2><div class="scroll"><table><thead><tr><th class="c">#</th><th class="l">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A:Y</th><th>Av</th><th>P</th><th title="Beklenen puan">xP</th><th title="Maç başı xG farkı">xG farkı</th><th>Elo</th><th class="l">Son 5</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="sub" style="margin-top:10px">xP: maçlardaki şut kalitesine göre beklenen puan. Yeşil çizgi ilk 4'ü, kırmızı çizgi son 3'ü işaretler. Eşit puanda averaj kullanılmıştır (resmî sıralamada önce ikili averaja bakılır).</p></section>
    <section class="panel"><h2>Sezon sonu projeksiyonu</h2><p class="sub" style="margin-bottom:10px">Kalan ${D.fixtures.length} maç, güncel takım güçleriyle ${n0(D.sim.n)} kez oynatıldı.</p>
      <div class="scroll"><table><thead><tr><th class="l">Takım</th><th>Puan</th><th>Beklenen</th><th title="Simülasyonların %90'ı">Aralık</th><th>Ort. sıra</th><th>Şampiyonluk</th><th>İlk 4</th><th>Son 3</th></tr></thead><tbody>${sim}</tbody></table></div></section>
    <section class="panel"><h2>Lig ortalamaları</h2><div class="tiles">
      ${[[nf(L.goals), 'Maç başı gol'], [pct(L.homeWin), 'Ev sahibi galibiyeti'], [pct(L.draw), 'Beraberlik'], [pct(L.awayWin), 'Deplasman galibiyeti'], [pct(L.o25), '2,5 gol üstü'], [pct(L.btts), 'Karşılıklı gol'], [nf(L.corners * 2, 1), 'Maç başı korner'], [nf(L.yellows * 2, 1), 'Maç başı sarı kart'], [nf(L.shots * 2, 1), 'Maç başı şut'], [pct(L.h1Share), 'Gollerin ilk yarı payı']].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div></section>
    <div class="grid3">${top('g', 'Gol')}${top('a', 'Asist')}${top('xg', 'xG', p => Math.round((p.xg || 0) * 10) / 10)}${top('xa', 'xA', p => Math.round((p.xa || 0) * 10) / 10)}${top('kp', 'Şans yaratma', p => p.kp || 0)}${top('fr', 'Reyting (en az 450 dk)', p => p.min >= 450 && p.fr ? p.fr : 0)}${top('sot', 'İsabetli şut')}${top('mv', 'Piyasa değeri (milyon €)', p => p.mv || 0)}${top('yc', 'Sarı kart')}</div>`;
}

// ───────── TAKIMLAR ─────────
function viewTeams() {
  app.innerHTML = `<div class="stack"><span class="eyebrow">18 takım</span><h1>Takımlar</h1></div><div class="teamgrid">${D.table.map((r, i) => { const t = T(r.id); return `<a href="#takim-${r.id}">${badge(r.id)}<div style="min-width:0"><div style="font-weight:600">${esc(t.name)}</div><div class="sub">${i + 1}. sıra · ${r.pts} puan · Elo ${t.elo}</div></div></a>`; }).join('')}</div>`;
}
const RK = [['ppg', 'Maç başı puan', 2], ['xgf', 'Ürettiği xG / maç', 2], ['xga', 'Rakibe verdiği xG / maç', 2], ['bc', 'Net gol pozisyonu / maç', 2], ['bcA', 'Verdiği net pozisyon / maç', 2], ['tib', 'Rakip ceza sahasında topla buluşma', 1], ['duel', 'İkili mücadele kazanma', 'p'], ['gfpm', 'Attığı gol / maç', 2], ['gapm', 'Yediği gol / maç', 2], ['shots', 'Şut / maç', 1], ['shotsA', 'Rakibin şutu / maç', 1], ['conv', 'Şutu gole çevirme', 'p'], ['savePct', 'Kurtarış oranı', 'p'], ['poss', 'Topla oynama %', 1], ['passAcc', 'Pas isabeti', 'p'], ['corners', 'Korner / maç', 1], ['csPct', 'Gol yemediği maç oranı', 'p'], ['fouls', 'Faul / maç', 1], ['yc', 'Sarı kart / maç', 2], ['behindWon', 'Geriden gelip aldığı puan', 0], ['leadLost', 'Öndeyken kaybettiği puan', 0]];
const PCOL = [['n', 'Oyuncu', 'l'], ['pos', 'Mevki', 'l'], ['age', 'Yaş'], ['ap', 'Maç'], ['st', 'İlk 11'], ['min', 'Dakika'], ['fr', 'Reyting'], ['g', 'Gol'], ['xg', 'xG'], ['a', 'Asist'], ['xa', 'xA'], ['kp', 'Şans yar.'], ['sh', 'Şut'], ['sot', 'İsabetli'], ['pm', '+/−'], ['da', 'Top kapma + pas arası'], ['yc', 'Sarı'], ['rc', 'Kırmızı'], ['mv', 'Değer (M€)']];
const splitRow = (lab, x) => `<tr><td class="l">${lab}</td><td>${x.mp}</td><td>${x.w ?? 0}-${x.d ?? 0}-${x.l ?? 0}</td><td>${x.gf ?? 0}:${x.ga ?? 0}</td><td>${nf(x.ppg)}</td><td>${nf(x.xgf)}</td><td>${nf(x.xga)}</td><td>${nf(x.shots, 1)}</td><td>${nf(x.poss, 1)}</td><td>${pct(x.csPct)}</td><td>${pct(x.o25)}</td><td>${pct(x.btts)}</td></tr>`;
function viewTeam(id) {
  const t = T(id); if (!t) return notFound(); const s = D.sim.teams[id], a = t.all, st = t.streaks;
  const srt = UI.sort[id] || { k: 'min', dir: -1 }, val = (p, k) => k === 'pm' ? p.onF - p.onA : k === 'n' || k === 'pos' ? p[k] : (p[k] ?? -1);
  const ps = [...t.players].sort((x, y) => { const a1 = val(x, srt.k), b1 = val(y, srt.k); return typeof a1 === 'string' ? srt.dir * a1.localeCompare(b1, 'tr') : srt.dir * (a1 - b1); });
  const rk = RK.filter(([k]) => a[k] != null).map(([k, l, f]) => { const r = t.ranks.all[k]; return `<div>${l}</div><div class="val">${fv(a[k], f)}</div><div class="bar" title="${r}. sıra"><i style="width:${(19 - r) / 18 * 100}%"></i></div><div class="rank">${r}.</div>`; }).join('');
  const split = splitRow;
  const res = D.played.filter(m => m.h === id || m.a === id).reverse().map(m => { const home = m.h === id, f = home ? m.hg : m.ag, g = home ? m.ag : m.hg, r = f > g ? 'G' : f === g ? 'B' : 'M', pw = m.pre ? (home ? m.pre[0] : m.pre[2]) : null; return `<tr><td class="l mut">${fDay.format(new Date(m.d))}</td><td class="l">${home ? 'İç saha' : 'Dep.'}</td><td class="l"><a href="#mac-${m.id}">${esc(T(home ? m.a : m.h).name)}</a></td><td class="c num">${f} – ${g}</td><td class="c"><span class="res ${r}">${r}</span></td><td>${m.st ? nf(m.st[home ? 0 : 1][7], 1) + ' – ' + nf(m.st[home ? 1 : 0][7], 1) : ''}</td><td>${m.st ? m.st[home ? 0 : 1][0] + ' – ' + m.st[home ? 1 : 0][0] : ''}</td><td>${pw != null ? pct(pw) : ''}</td></tr>`; }).join('');
  const fix = D.fixtures.filter(f => f.h === id || f.a === id).slice(0, 10).map(f => { const o = calc(f), home = f.h === id; return `<tr><td class="l mut">${fDay.format(new Date(f.d))}</td><td class="l">${home ? 'İç saha' : 'Dep.'}</td><td class="l"><a href="#mac-${f.id}">${esc(T(home ? f.a : f.h).name)}</a></td><td>${pct(home ? o.p1 : o.p2)}</td><td>${pct(o.px)}</td><td>${pct(home ? o.p2 : o.p1)}</td><td>${nf(home ? o.lh : o.la)} – ${nf(home ? o.la : o.lh)}</td></tr>`; }).join('');
  const stk = [[st.win, 'maçtır kazanıyor', 2], [st.unbeaten, 'maçtır yenilmiyor', 3], [st.winless, 'maçtır kazanamıyor', 3], [st.scoring, 'maçtır gol atıyor', 4], [st.cs, 'maçtır gol yemiyor', 2], [st.conceding, 'maçtır gol yiyor', 4], [st.noGoal, 'maçtır gol atamıyor', 2]].filter(x => x[0] >= x[2]).map(x => `<span class="tag">${x[0]} ${x[1]}</span>`).join(' ');
  app.innerHTML = `<div class="row sub"><a href="#takimlar">← Takımlar</a></div>
    <section class="panel stack"><div class="row">${badge(id, 'lg')}<div class="stack" style="gap:4px"><h1>${esc(t.name)}</h1><span class="sub">${t.pos}. sıra · ${a.pts} puan · ${a.w}G ${a.d}B ${a.l}M · ${a.gf}:${a.ga}${t.venue ? ' · ' + esc(t.venue) : ''}${t.cap ? ' (' + n0(t.cap) + ')' : ''}</span>${t.coach ? `<span class="sub">Teknik direktör: ${esc(t.coach)}</span>` : ''}<span>${formPills(id)}</span></div></div>
      <div class="tiles">${[[t.elo, `Elo (${t.eloRank}.)`], [nf(t.att), `Hücum gücü (${t.attRank}.)`], [nf(t.def), `Savunma katsayısı (${t.defRank}.)`], [nf(a.xpts, 1), 'Beklenen puan'], [sgn(a.luck, 1), 'Puan − xP'], [nf(s.xp, 1), 'Sezon sonu beklenen puan'], [pct(s.title, s.title < .1 ? 1 : 0), 'Şampiyonluk'], [pct(s.top4), 'İlk 4'], [pct(s.rel, s.rel < .1 ? 1 : 0), 'Son 3']].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div>
      ${stk ? `<div class="row">${stk}</div>` : ''}
      ${t.injured?.length ? `<div class="row"><span class="sub">Sakatlar:</span>${t.injured.map(i => `<span class="tag bad">${esc(i.n)} · ${trRet(i.ret)}</span>`).join(' ')}</div>` : ''}
      <p class="sub">Hücum gücü 1,00 lig ortalamasıdır (yüksek iyi); savunma katsayısı rakibe bırakılan gol çarpanıdır (düşük iyi).</p></section>
    <div class="grid2">
      <section class="panel"><h2>Lig içindeki yeri</h2><div class="rk">${rk}</div><p class="sub" style="margin-top:10px">Çubuk ne kadar doluysa takım o metrikte o kadar üst sırada.</p></section>
      <div class="stack" style="gap:18px">
        <section class="panel"><h2>Elo gelişimi</h2>${spark(t.eloHist)}<p class="sub">Sezon başı ${t.eloHist[0]} → şimdi ${t.elo}</p></section>
        <section class="panel"><h2>Gol dakikaları</h2>${bandsBlock(id, 'all')}<div class="key" style="margin-top:8px"><span><i style="background:var(--good)"></i>Attığı</span><span><i style="background:var(--bad);opacity:.75"></i>Yediği</span></div></section>
        <section class="panel"><h2>Kadro ve takvim</h2><div class="tiles">${[[t.used, 'Kullanılan oyuncu'], [nf(t.changes, 1), 'Maç başı 11 değişikliği'], [nf(t.xiAge, 1), 'Son 11 yaş ortalaması'], [t.scorers, 'Farklı golcü'], [t.subGoals, 'Yedeklerden gelen gol'], [t.euro.n, 'Avrupa maçı'], [t.squadValue != null ? nf(t.squadValue, 1) : '–', 'Kadro değeri (milyon €)'], [t.attn ? n0(t.attn) : '–', 'İç saha seyirci ort.'], [t.sosPlayed ?? '–', 'Oynadığı rakiplerin Elo ort.'], [t.sosRem ?? '–', 'Kalan rakiplerin Elo ort.']].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div></section>
      </div>
    </div>
    <section class="panel"><h2>İç saha, deplasman ve rakip kalitesi</h2><div class="scroll"><table><thead><tr><th class="l">Kapsam</th><th>Maç</th><th>G-B-M</th><th>A:Y</th><th>Puan/maç</th><th>xG</th><th>xGA</th><th>Şut</th><th>Top %</th><th>Gol yemedi</th><th>2,5 üst</th><th>KG</th></tr></thead><tbody>${split('Sezon geneli', a)}${split('İç saha', t.home)}${split('Deplasman', t.away)}${split('Son 5 maç', t.l5)}</tbody></table></div>
      <p class="sub" style="margin-top:10px">İlk 6'daki rakiplere karşı: ${t.vsTop.mp} maçta maç başı ${nf(t.vsTop.ppg)} puan (${t.vsTop.gf}:${t.vsTop.ga}). Son 6'daki rakiplere karşı: ${t.vsBot.mp} maçta maç başı ${nf(t.vsBot.ppg)} puan (${t.vsBot.gf}:${t.vsBot.ga}).</p>
      ${t.formations.length ? `<div class="row" style="margin-top:10px">${t.formations.map(f => `<span class="tag"><b class="num">${esc(f.f)}</b> ${f.n} maç · ${f.w}G ${f.d}B ${f.l}M</span>`).join('')}</div>` : ''}</section>
    <section class="panel"><h2>Oyuncular</h2><div class="scroll"><table><thead><tr>${PCOL.map(([k, l, c]) => `<th class="${c || ''}" data-sort="${k}" title="Sırala">${l}${srt.k === k ? (srt.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>
      ${ps.map(p => `<tr><td class="l">${p.no ? `<span class="mut num">${esc(p.no)}</span> ` : ''}${esc(p.n)} ${p.inj ? `<span class="tag bad">Sakat · ${trRet(p.inj)}</span>` : ''} ${flagTags(p, ['sari-sinir'])}</td><td class="l">${({ G: 'Kaleci', D: 'Savunma', M: 'Orta saha', F: 'Hücum' })[p.pos]}</td><td>${p.age ?? '–'}</td><td>${p.ap}</td><td>${p.st}</td><td>${p.min}</td><td>${p.fr != null ? `<b>${nf(p.fr, 2)}</b>` : '–'}</td><td>${p.g}</td><td>${nf(p.xg, 1)}</td><td>${p.a}</td><td>${p.xa != null ? nf(p.xa, 1) : '–'}</td><td>${p.kp ?? '–'}</td><td>${p.sh}</td><td>${p.sot}</td><td>${sgn(p.onF - p.onA, 0)}</td><td>${p.da ?? '–'}</td><td>${p.yc}</td><td>${p.rc}</td><td>${p.mv != null ? nf(p.mv, 1) : '–'}</td></tr>`).join('')}</tbody></table></div>
      <p class="sub" style="margin-top:10px">Reyting: FotMob maç reytinglerinin dakika ağırlıklı ortalaması. xG ve xA şut ve pas kalitesine göre beklenen gol ve asisttir. +/−: oyuncu sahadayken takımın attığı ve yediği gol farkı. Başlığa tıklayarak sıralayabilirsiniz.</p></section>
    <div class="grid2">
      <section class="panel"><h2>Kalan maçlar</h2><div class="scroll"><table><thead><tr><th class="l">Tarih</th><th class="l"></th><th class="l">Rakip</th><th>Kazanır</th><th>Berabere</th><th>Kaybeder</th><th>Beklenen gol</th></tr></thead><tbody>${fix}</tbody></table></div></section>
      <section class="panel"><h2>Oynanan maçlar</h2><div class="scroll"><table><thead><tr><th class="l">Tarih</th><th class="l"></th><th class="l">Rakip</th><th class="c">Skor</th><th></th><th>xG</th><th>Şut</th><th title="Maç öncesi galibiyet olasılığı">Ön olasılık</th></tr></thead><tbody>${res}</tbody></table></div></section>
    </div>`;
  app.querySelectorAll('th[data-sort]').forEach(th => th.addEventListener('click', () => { const k = th.dataset.sort; UI.sort[id] = { k, dir: srt.k === k ? -srt.dir : (k === 'n' || k === 'pos' ? 1 : -1) }; const y = scrollY; viewTeam(id); scrollTo(0, y); }));
}

// ───────── MODEL ─────────
// ───────── KARNE ─────────
function karneRows() {
  return D.played.filter(m => m.live || m.pre).map(m => {
    const q = m.live || m.pre, p = [q[0], q[1], q[2]], mk = markets(q[3], q[4]), res = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2, pick = p.indexOf(Math.max(...p));
    const mp = m.mkt ? m.mkt.indexOf(Math.max(...m.mkt)) : null, s3 = mk.scores.slice(0, 3);
    return { m, live: !!m.live, p, pick, res, hit: pick === res, conf: p[pick], ouPick: mk.o25 > 0.5, ouHit: (mk.o25 > 0.5) === (m.hg + m.ag > 2), btPick: mk.btts > 0.5, btHit: (mk.btts > 0.5) === (m.hg > 0 && m.ag > 0),
      ex: mk.scores[0][0] === m.hg && mk.scores[0][1] === m.ag, ex3: s3.some(x => x[0] === m.hg && x[1] === m.ag), top: mk.scores[0], mktHit: mp == null ? null : mp === res, xg: [q[3], q[4]] };
  });
}
function viewKarne() {
  const R = karneRows(), n = R.length; if (!n) { app.innerHTML = `<section class="panel stack"><h1>Karne</h1><p class="sub">Henüz karşılaştırılacak oynanmış maç yok.</p></section>`; return; }
  const rate = (xs, f) => xs.length ? xs.filter(f).length / xs.length : null, frac = (xs, f) => `${xs.filter(f).length}/${xs.length}`;
  const liveN = R.filter(r => r.live).length, mk = R.filter(r => r.mktHit != null);
  const tiles = [[pct(rate(R, r => r.hit), 1), `Maç sonucu (${frac(R, r => r.hit)})`], [pct(rate(R, r => r.m.hg > r.m.ag), 1), 'Kıyas: hep ev sahibi'],
    ...(mk.length >= 10 ? [[pct(rate(mk, r => r.mktHit), 1), `Kıyas: bahis piyasası (${mk.length} maç)`], [pct(rate(mk, r => r.hit), 1), 'Aynı maçlarda model']] : []),
    [pct(rate(R, r => r.ouHit), 1), `2,5 alt/üst (${frac(R, r => r.ouHit)})`], [pct(rate(R, r => r.btHit), 1), `Karşılıklı gol (${frac(R, r => r.btHit)})`], [pct(rate(R, r => r.ex), 1), `Tam skor (${frac(R, r => r.ex)})`], [pct(rate(R, r => r.ex3), 1), `İlk 3 skordan biri (${frac(R, r => r.ex3)})`]];
  const buckets = [[0, .45, 'Dengeli (%45 altı)'], [.45, .55, 'Hafif favori (%45–55)'], [.55, .65, 'Favori (%55–65)'], [.65, 1.01, 'Net favori (%65 üstü)']].map(([lo, hi, lab]) => { const xs = R.filter(r => r.conf >= lo && r.conf < hi); return xs.length ? `<tr><td class="l">${lab}</td><td>${xs.length}</td><td>${pct(xs.reduce((s, r) => s + r.conf, 0) / xs.length)}</td><td>${pct(rate(xs, r => r.hit))}</td><td>${frac(xs, r => r.hit)}</td></tr>` : ''; }).join('');
  const wks = [...new Set(R.map(r => r.m.wk))].filter(w => w > 0).sort((a, b) => b - a);
  const wkRows = wks.map(w => { const xs = R.filter(r => r.m.wk === w), h = xs.filter(r => r.hit).length; return `<tr><td class="l"><a href="#hafta-${w}">${w}. Hafta</a></td><td>${xs.length}</td><td>${h}/${xs.length}<span class="cellbar"><i style="width:${h / xs.length * 100}%"></i></span></td><td>${frac(xs, r => r.ouHit)}</td><td>${frac(xs, r => r.btHit)}</td><td>${frac(xs, r => r.ex)}</td></tr>`; }).join('');
  const byTeam = D.table.map(t => { const xs = R.filter(r => r.m.h === t.id || r.m.a === t.id); return { id: t.id, n: xs.length, h: xs.filter(r => r.hit).length }; }).filter(x => x.n).sort((a, b) => b.h / b.n - a.h / a.n);
  const tag = (ok, yes, no) => `<span class="tag ${ok ? 'good' : 'bad'}">${ok ? '✓' : '✕'} ${ok ? yes : no}</span>`;
  const pickName = r => r.pick === 0 ? T(r.m.h).name : r.pick === 2 ? T(r.m.a).name : 'Beraberlik';
  const list = [...R].sort((a, b) => b.m.d.localeCompare(a.m.d)).map(r => `<tr><td class="l mut">${fDay.format(new Date(r.m.d))}</td><td class="l"><a class="tm" href="#mac-${r.m.id}">${badge(r.m.h, 'sm')}<span class="nm">${esc(T(r.m.h).name)}</span></a></td><td class="c num">${r.m.hg} – ${r.m.ag}</td><td class="l"><a class="tm" href="#mac-${r.m.id}">${badge(r.m.a, 'sm')}<span class="nm">${esc(T(r.m.a).name)}</span></a></td>
    <td>${pct(r.p[0])} · ${pct(r.p[1])} · ${pct(r.p[2])}</td><td class="l">${esc(pickName(r))} <span class="mut">${pct(r.conf)}</span></td><td class="c">${tag(r.hit, 'Tuttu', 'Tutmadı')}</td><td class="c">${tag(r.ouHit, r.ouPick ? 'Üst' : 'Alt', r.ouPick ? 'Üst' : 'Alt')}</td><td class="c">${tag(r.btHit, r.btPick ? 'Var' : 'Yok', r.btPick ? 'Var' : 'Yok')}</td><td class="c num">${r.top[0]}-${r.top[1]}${r.ex ? ' ✓' : ''}</td><td class="l"><span class="tag ${r.live ? 'good' : ''}">${r.live ? 'Yayınlanan' : 'Geriye dönük'}</span></td></tr>`).join('');
  app.innerHTML = `<div class="stack"><span class="eyebrow">${esc(D.season)} sezonu · ${n} maç</span><h1>Tahmin karnesi</h1></div>
    <section class="panel stack"><div class="tiles">${tiles.map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div>
      <p class="sub">${liveN ? `${liveN} maçta, maç başlamadan önce sitede yayınlanan tahmin kullanıldı; bu kayıtlar sonradan değiştirilmez. ` : ''}${n - liveN ? `${n - liveN} maçta tahmin "geriye dönük": bugünkü model, yalnızca o maçın tarihinden önceki veriyle çalıştırıldı. Bu maçlar site kurulmadan önce oynandığı için o gün yayınlanmış bir tahmin yok.` : ''} Bundan sonra her maçın tahmini, başlamasına 3 saatten az kala kaydedilir ve maç başlayınca kilitlenir.</p></section>
    <div class="grid2" style="align-items:start">
      <div class="stack" style="gap:18px"><section class="panel"><h2>Güven düzeyine göre</h2><div class="scroll"><table><thead><tr><th class="l">Favori olasılığı</th><th>Maç</th><th>Tahmin</th><th>Gerçek</th><th>Tutan</th></tr></thead><tbody>${buckets}</tbody></table></div><p class="sub" style="margin-top:8px">"Tahmin" favoriye verilen ortalama olasılık, "gerçek" favorinin kazanma oranıdır. Model iyi ayarlıysa ikisi birbirine yakın olur.</p></section>
      <section class="panel"><h2>Haftalara göre</h2><div class="scroll"><table><thead><tr><th class="l">Hafta</th><th>Maç</th><th>Maç sonucu</th><th>2,5 alt/üst</th><th>Karşılıklı gol</th><th>Tam skor</th></tr></thead><tbody>${wkRows}</tbody></table></div></section></div>
      <section class="panel"><h2>Takımlara göre</h2><div class="scroll"><table><thead><tr><th class="l">Takım</th><th>Maç</th><th>Sonucu tutan</th></tr></thead><tbody>${byTeam.map(x => `<tr><td class="l">${tlink(x.id)}</td><td>${x.n}</td><td>${x.h}/${x.n}<span class="cellbar"><i style="width:${x.h / x.n * 100}%"></i></span></td></tr>`).join('')}</tbody></table></div></section>
    </div>
    <section class="panel"><h2>Maç maç</h2><div class="scroll"><table><thead><tr><th class="l">Tarih</th><th class="l">Ev sahibi</th><th class="c">Skor</th><th class="l">Deplasman</th><th>Ev · Ber. · Dep.</th><th class="l">Tahmin</th><th class="c">Sonuç</th><th class="c">2,5 gol</th><th class="c">Karşılıklı gol</th><th class="c">Skor tahmini</th><th class="l">Kaynak</th></tr></thead><tbody>${list}</tbody></table></div></section>`;
}

function viewModel() {
  const M = D.model, b = M.backtest, P = M.params;
  app.innerHTML = `<div class="stack"><span class="eyebrow">Yöntem</span><h1>Tahminler nasıl hesaplanıyor?</h1></div>
    <section class="panel"><div class="prose">
      <p>Her maç için iki sayı hesaplanır: ev sahibinin ve deplasman takımının beklenen golü (λ). Bu iki sayıdan olası her skorun olasılığı çıkar; galibiyet, beraberlik, gol sayısı ve diğer tüm yüzdeler bu skor tablosunun toplamlarıdır.</p>
      <p>Veri: ${M.counts.seasons} sezondan ${n0(M.counts.matchesAll)} Süper Lig maçı (${n0(M.counts.withXg ?? M.counts.withStats)} tanesinde şut konumuna dayalı xG, son iki sezonda ayrıca şut, pas, korner, kart gibi ayrıntılı istatistikler), ${n0(M.counts.players)} oyuncunun maç maç kayıtları, gol ve kart dakikaları, takımların tüm kulvarlardaki takvimi. Kaynaklar: ESPN (fikstür, sonuçlar, maç istatistikleri, kadrolar)${M.fotmob ? ' ve FotMob (xG, şut verisi, oyuncu reytingleri, sakat ve cezalılar, hakem, hava durumu, piyasa değeri)' : ''}.</p></div></section>
    <div class="grid2">
      <section class="panel stack"><h2>1 · Beklenen gol (xG)</h2><p class="sub">${M.fotmob ? `${n0(M.counts.withXg ?? M.xg.real)} maçta FotMob'un her şutun konumuna ve tipine dayanan xG değeri kullanılır. Bu verinin olmadığı maçlarda xG şut tiplerinden tahmin edilir:` : 'xG, şut tiplerinden tahmin edilir. Ölçek, toplam xG toplam gole eşit olacak şekilde veriden kalibre edildi.'}</p>
        <div class="formula">xG = ${nf(M.xg.sot, 3)}·isabetli + ${nf(M.xg.off, 3)}·isabetsiz + ${nf(M.xg.blk, 3)}·bloke + ${nf(M.xg.pen, 2)}·penaltı</div></section>
      <section class="panel stack"><h2>2 · Hücum ve savunma gücü</h2><p class="sub">Her takımın hücum (α) ve savunma (β) katsayısı, zaman ağırlıklı Poisson olabilirliğiyle bulunur. Eski maçların ağırlığı günlük e^(−${nf(P.xi, 4)}·gün) ile azalır; önceki sezonlar ayrıca ${nf(P.sd, 2)} ile çarpılır. Hedef değer golün ve xG'nin karışımıdır (xG payı ${pct(P.wx)}).</p>
        <div class="formula">λ_ev  = c · γ · α_ev · β_dep        (γ = ${nf(M.gamma, 3)}, c = ${nf(M.c, 3)})
λ_dep = c · α_dep · β_ev</div></section>
      <section class="panel stack"><h2>3 · Kadro değeri</h2><p class="sub">Her takımın son 5 maçtaki ilk 11'inin piyasa değeri (o maç günündeki değerle) ortalanır. İki takımın değer farkı beklenen golü oynatır: değerli kadro, son maçlardaki istatistiklerin henüz göstermediği kaliteyi temsil eder. Geriye dönük testte en büyük kazancı bu faktör sağladı.</p>
        <div class="formula">k = e^(${nf(P.mv, 2)} · (ln değer_ev − ln değer_dep) / 2)
λ_ev ← λ_ev · k        λ_dep ← λ_dep / k</div></section>
      <section class="panel stack"><h2>4 · Form</h2><p class="sub">Son 5 maçta beklenene göre fazla ya da eksik üretim (ağırlıklar 0,30 → 0,10) λ'yı e^(${nf(P.phi, 2)}·sapma) kadar oynatır.</p></section>
      <section class="panel stack"><h2>5 · Skor dağılımı</h2><p class="sub">Skor olasılıkları iki Poisson dağılımının çarpımıdır; 0-0, 1-0, 0-1 ve 1-1 skorları Dixon–Coles düzeltmesiyle (ρ = ${nf(M.rho, 2)}) ayarlanır.</p>
        <div class="formula">P(i, j) = τ(i, j) · e^(−λ_ev) λ_ev^i / i! · e^(−λ_dep) λ_dep^j / j!</div></section>
      <section class="panel stack"><h2>6 · Oyuncular</h2><p class="sub">Her oyuncunun gol payı, penaltısız golü ile xG'sinin ortalamasından ve beklenen süresinden hesaplanır. Gol atma olasılığı 1 − e^(−λ·pay). Bir oyuncu eksik işaretlenince hücum payının %45'i takımın λ'sından düşülür; savunma oyuncuları ve kaleci için rakibin λ'sı artar.</p></section>
    </div>
    <section class="panel stack"><h2>Geriye dönük test</h2><p class="sub">${fDay.format(new Date(b.from))} ${b.from.slice(0, 4)} tarihinden bugüne ${n0(b.n)} maç, her biri yalnızca kendi tarihinden önceki veriyle tahmin edildi.${b.valid ? ` Son iki sezonda (${b.valid.n} maç) isabet ${pct(b.valid.acc, 1)}.` : ''}</p>
      <div class="tiles">${[[pct(b.acc, 1), 'Favori sonucu tuttu'], [pct(b.baseAcc, 1), 'Kıyas: hep ev sahibi'], [nf(b.rps, 3), 'RPS (düşük iyi)'], [nf(b.baseRps, 3), 'Kıyas RPS: sabit oranlar'], [pct(b.ou25, 1), '2,5 alt/üst isabeti'], [pct(b.btts, 1), 'Karşılıklı gol isabeti'], [pct(b.exact, 1), 'Tam skor isabeti'], [nf(b.logloss, 3), 'Log kayıp']].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('')}</div>
      <div class="scroll"><table><thead><tr><th class="l">Favoriye verilen olasılık</th><th>Maç</th><th>Ortalama tahmin</th><th>Gerçekleşen</th></tr></thead><tbody>${b.calib.filter(c => c.n).map(c => `<tr><td class="l">${pct(c.lo)} – ${pct(Math.min(c.hi, 1))}</td><td>${c.n}</td><td>${pct(c.pred)}</td><td>${pct(c.hit)}</td></tr>`).join('')}</tbody></table></div>
      <div class="row">${b.bySeason.map(s => `<span class="tag">${s.season}-${String(s.season + 1).slice(2)}: ${s.n} maç · isabet ${pct(s.acc, 1)} · RPS ${nf(s.rps, 3)}</span>`).join('')}</div>
      <p class="sub">İsabet oranı tek başına gürültülüdür: bu büyüklükte bir testte ±1,5 puan şansla oynar. Ayarlar aynı pencerede seçildiği için gelecekteki isabet buradaki rakamların biraz altında kalabilir.${b.market ? ` Kıyas için: maç öncesi bahis oranlarının favorisi son iki sezonun oranı bulunan ${b.market.n} maçında ${pct(b.market.market, 1)}, modelin favorisi aynı maçlarda ${pct(b.market.model, 1)} oranında tuttu.` : ''}</p></section>
    <section class="panel"><h2>Denenen ve kapalı tutulan faktörler</h2><div class="prose"><p>Aşağıdakilerin her biri önce eski sezonlarda, sonra son iki sezonda ayrı ayrı ölçüldü. İkisinde de tahmini iyileştirmeyen faktör modele alınmadı.</p><ul>
      <li><b>Takıma özgü saha avantajı:</b> eski sezonlarda iyi göründü, son iki sezonda tahmini belirgin biçimde kötüleştirdi. Az maçla ölçülen saha etkisi büyük ölçüde gürültü.</li>
      <li><b>Elo ile harmanlama:</b> xG tabanlı güç katsayılarının üzerine ek bilgi katmadı. Elo yalnızca güç göstergesi olarak sunulur.</li>
      <li><b>Penaltısız xG:</b> fark yaratmadı.</li>
      <li><b>Kaleci performansı (kurtarılan beklenen gol) ve bitiricilik:</b> ikisi de tahmini kötüleştirdi; bu sapmalar bir sonraki maça taşınmıyor.</li>
      <li><b>Dinlenme süresi ve Avrupa takvimi:</b> ölçülebilir etki bulunmadı.</li>
      <li><b>Olasılıkları keskinleştirme:</b> kadro değeri eklendikten sonra kalibrasyon zaten yerine oturdu.</li>
      <li><b>O maçın gerçek ilk 11'inin değeri:</b> son 5 maç ortalamasına göre ek kazanç getirmedi.</li>
      <li><b>Bahis oranlarını tahmine karıştırmak:</b> eski sezonların oran verisi güvenilir değil; temiz olan son iki sezonda isabete katkısı görülmedi. Oranlar yalnızca maç sayfasında karşılaştırma olarak gösterilir.</li></ul></div></section>
    <section class="panel"><h2>Sınırlar</h2><div class="prose"><ul>
      <li>Sakat ve cezalı listesi yalnızca yaklaşan iki hafta için ve kaynağın bildirdiği kadarıyla gelir; son dakika gelişmelerini maç sayfasındaki senaryo bölümünden kendiniz işaretleyebilirsiniz.</li>
      <li>Transfer ve teknik direktör değişikliklerinin etkisi modele ancak yeni maçlar oynandıkça yansır.</li>
      <li>Bir oyuncunun yokluğunun etkisi kaba bir tahmindir: gol ve asist katkısına ve oynadığı süreye bakılır.</li>
      <li>Futbolda tek maçın sonucu büyük ölçüde şansa bağlıdır. %60'lık bir favori on maçın dördünde kazanamaz; yüzdeler kesinlik değil olasılıktır.</li>
      <li>Bu sayfa eğlence ve içerik üretimi içindir; bahis tavsiyesi değildir.</li></ul></div></section>`;
}
function notFound() { app.innerHTML = `<section class="panel stack"><h1>Sayfa bulunamadı</h1><p class="sub">Aradığınız maç ya da takım bu sezonun verisinde yok.</p><div><a class="btn" href="#maclar">Maçlara dön</a></div></section>`; }

// ───────── paylaşım görseli ─────────
const VIZ = { v: [1080, 1920, 'Dikey 9:16'], h: [1920, 1080, 'Yatay 16:9'], s: [1080, 1080, 'Kare 1:1'] };
const BRAND_DEFAULT = 'HanX Analiz';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* depolama kapalı */ } } };
const plain = t => { const e = document.createElement('textarea'); e.innerHTML = t; return e.value; };
const brandName = () => ((UI.brand ??= store.get('sl-brand')) ?? BRAND_DEFAULT).trim() || BRAND_DEFAULT;
const handleName = () => ((UI.handle ??= store.get('sl-handle')) ?? '').trim();
function vizPanel() {
  const seg = Object.entries(VIZ).map(([k, v]) => `<button type="button" data-viz-fmt="${k}" aria-pressed="${UI.viz.fmt === k}">${v[2]}</button>`).join('');
  return `<section class="panel stack" id="viz"><h2>Paylaşım görseli</h2>
    <div class="vizwrap">
      <div class="stack" style="gap:14px">
        <div class="stack" style="gap:6px"><span class="eyebrow">Biçim</span><div class="seg" role="group" aria-label="Görsel biçimi">${seg}</div></div>
        <label class="fld"><span class="eyebrow">Görseldeki isim</span><input type="text" id="viz-brand" maxlength="28" value="${esc(brandName())}" autocomplete="off"></label>
        <label class="fld"><span class="eyebrow">Hesap adı (isteğe bağlı)</span><input type="text" id="viz-handle" maxlength="32" value="${esc(handleName())}" placeholder="@hesabiniz" autocomplete="off"></label>
        <div class="row"><button class="btn" type="button" data-viz-dl>Görseli indir</button><button class="btn ghost" type="button" data-viz-share hidden>Paylaş</button></div>
        <p class="sub" id="viz-msg" role="status">Görsel, yukarıdaki güncel tahmine göre çizilir; eksik oyuncu işaretlerseniz yenilenir. Telefonda görsele basılı tutarak da kaydedebilirsiniz.</p>
      </div>
      <div class="vizprev"><img id="viz-img" alt="Paylaşım görseli önizlemesi"><canvas id="viz-canvas" hidden></canvas></div>
    </div></section>`;
}
let vizUrl = null, vizBlob = null, vizSeq = 0;
const LOGO = {};
const loadLogo = id => LOGO[id] ??= new Promise(res => { const t = T(id); if (!t.logo) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = t.logo; });
async function drawViz() {
  const cv = document.getElementById('viz-canvas'), img = document.getElementById('viz-img'); if (!cv || !CUR) return; const seq = ++vizSeq;
  const sample = 'ŞİĞÜÖÇşığüöç0123456789%–';
  try { await Promise.all(['700 60px "Barlow Condensed"', '600 60px "Barlow Condensed"', '400 30px "IBM Plex Sans"', '500 30px "IBM Plex Sans"', '600 30px "IBM Plex Sans"'].map(f => document.fonts.load(f, sample))); } catch { /* yedek yazı tipiyle çizilir */ }
  const logos = { [CUR.fx.h]: await loadLogo(CUR.fx.h), [CUR.fx.a]: await loadLogo(CUR.fx.a) };
  if (seq !== vizSeq) return;
  drawCard(cv, UI.viz.fmt, CUR.fx, CUR.o, CUR.ins, logos);
  cv.toBlob(b => { if (!b || seq !== vizSeq) return; if (vizUrl) URL.revokeObjectURL(vizUrl); vizBlob = b; vizUrl = URL.createObjectURL(b); img.src = vizUrl; img.style.aspectRatio = `${cv.width} / ${cv.height}`;
    const sh = document.querySelector('[data-viz-share]'); try { if (sh && navigator.canShare && navigator.canShare({ files: [new File([b], 'analiz.png', { type: 'image/png' })] })) sh.hidden = false; } catch { /* paylaşım desteklenmiyor */ } }, 'image/png');
}
const vizFile = () => { const { fx } = CUR, slug = x => T(x).name.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return `${slug(fx.h)}-${slug(fx.a)}-${({ v: '9x16', h: '16x9', s: '1x1' })[UI.viz.fmt]}.png`; };
function drawCard(cv, fmt, fx, o, ins, logos = {}) {
  const [W, H] = VIZ[fmt]; cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const Hm = T(fx.h), Am = T(fx.a), brand = brandName().toLocaleUpperCase('tr'), handle = handleName(), d = new Date(fx.d);
  const C = { bg0: '#0B1210', bg1: '#182820', ink: '#F3F6F4', mut: '#9DB0A7', line: 'rgba(255,255,255,.13)', red: '#E5283F', home: '#3D94F0', away: '#F2742B', draw: '#7F8E87', tile: 'rgba(255,255,255,.065)', G: '#2FA866', B: '#7F8E87', M: '#D9534F' };
  const Df = (w, s) => `${w} ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`, Bf = (w, s) => `${w} ${s}px "IBM Plex Sans", system-ui, sans-serif`;
  const tx = (s, x, y, font, color, align = 'left', maxW = 0) => { c.font = font; if (maxW) { let size = +/(\d+)px/.exec(font)[1]; while (c.measureText(s).width > maxW && size > 14) { size -= 2; c.font = font.replace(/\d+px/, size + 'px'); } } c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); return c.measureText(s).width; };
  const rr = (x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  const wrap = (s, font, maxW) => { c.font = font; const lines = []; let cur = ''; for (const w of s.split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; };
  // zemin: koyu çim tonu, saha çizgileri ve çapraz isim filigranı
  const g = c.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, C.bg1); g.addColorStop(1, C.bg0); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.save(); c.strokeStyle = 'rgba(255,255,255,.045)'; c.lineWidth = 4; const pr = Math.min(W, H) * 0.3;
  c.beginPath(); c.arc(W / 2, H / 2, pr, 0, Math.PI * 2); c.stroke(); c.beginPath(); if (H > W) { c.moveTo(0, H / 2); c.lineTo(W, H / 2); } else { c.moveTo(W / 2, 0); c.lineTo(W / 2, H); } c.stroke(); c.restore();
  c.save(); c.translate(W / 2, H / 2); c.rotate(-Math.PI / 7); c.font = Df(700, 84); c.fillStyle = 'rgba(255,255,255,.028)'; c.textAlign = 'center';
  const step = c.measureText(brand).width + 150, span = Math.hypot(W, H); for (let y = -span / 2, r = 0; y < span / 2; y += 210, r++) for (let x = -span / 2 - (r % 2) * step / 2; x < span / 2 + step; x += step) c.fillText(brand, x, y); c.restore();

  const L = fmt === 'v' ? { P: 72, hd: 140, date: 250, venue: 292, cy: 460, R: 104, tx1: 0.21, tx2: 0.79, colX: 72, colW: 936, name: 640, nameS: 62, sub: 688, pills: 716, pl: 800, pct: 912, pctS: 112, lab: 956, bar: 984, tilesX: 72, tilesY: 1074, tilesW: 936, tileH: 138, cols: 2, bulX: 72, bulW: 936, bulY: 1440, bulLines: 6, bulS: 31, ft: 1800 }
    : fmt === 'h' ? { P: 64, hd: 112, date: 0, venue: 0, cy: 330, R: 92, tx1: 0.22, tx2: 0.78, colX: 64, colW: 864, name: 486, nameS: 54, sub: 528, pills: 552, pl: 672, pct: 786, pctS: 104, lab: 828, bar: 854, tilesX: 992, tilesY: 196, tilesW: 864, tileH: 132, cols: 2, bulX: 992, bulW: 864, bulY: 560, bulLines: 7, bulS: 30, ft: 968 }
      : { P: 60, hd: 108, date: 196, venue: 0, cy: 326, R: 82, tx1: 0.22, tx2: 0.78, colX: 60, colW: 960, name: 468, nameS: 50, sub: 506, pills: 0, pl: 0, pct: 640, pctS: 96, lab: 680, bar: 704, tilesX: 60, tilesY: 780, tilesW: 960, tileH: 124, cols: 4, bulX: 0, bulW: 0, bulY: 0, bulLines: 0, bulS: 0, ft: 950 };
  const P = L.P, mark = (x, y, h) => { c.fillStyle = C.red; c.beginPath(); c.moveTo(x + h * 0.22, y - h); c.lineTo(x + h * 0.6, y - h); c.lineTo(x + h * 0.38, y); c.lineTo(x, y); c.closePath(); c.fill(); return h * 0.6 + h * 0.22; };
  // üst bant
  const mw = mark(P, L.hd, 58); tx(brand, P + mw + 4, L.hd, Df(700, 64), C.ink, 'left', W * 0.5);
  const when = `${new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'long', weekday: 'long' }).format(d)} · ${fTime.format(d)}`;
  tx('MAÇ ÖNÜ ANALİZİ', W - P, L.hd - 34, Bf(600, 22), C.mut, 'right'); tx(fmt === 'h' ? `${wkLabel(fx.wk)} · ${when}` : wkLabel(fx.wk), W - P, L.hd, Df(600, 36), C.ink, 'right');
  c.fillStyle = C.line; c.fillRect(P, L.hd + 34, W - 2 * P, 2);
  if (L.date) tx(fmt === 's' && fx.info?.st ? `${when} · ${fx.info.st.name}` : when, W / 2, L.date, Bf(500, 30), C.ink, 'center', W - 2 * P);
  if (L.venue && fx.info?.st) tx(`${fx.info.st.name}${fx.info.st.city ? ' · ' + fx.info.st.city : ''}`, W / 2, L.venue, Bf(400, 24), C.mut, 'center', W - 2 * P);
  // takımlar
  const team = (t, cx, form) => {
    const im = logos[t.id];
    if (im) { const box = L.R * 2.1, k = Math.min(box / im.naturalWidth, box / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 28; c.shadowOffsetY = 8; c.imageSmoothingQuality = 'high'; c.drawImage(im, cx - w / 2, L.cy - h / 2, w, h); c.restore(); }
    else { c.beginPath(); c.arc(cx, L.cy, L.R + 5, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,.16)'; c.fill();
      c.beginPath(); c.arc(cx, L.cy, L.R, 0, Math.PI * 2); c.fillStyle = t.c1; c.fill(); c.lineWidth = L.R * 0.11; c.strokeStyle = t.c2; c.beginPath(); c.arc(cx, L.cy, L.R * 0.9, 0, Math.PI * 2); c.stroke();
      tx(t.code, cx, L.cy + L.R * 0.25, Df(700, Math.round(L.R * 0.72)), lum(t.c1) > 0.62 ? '#14201C' : '#FFFFFF', 'center', L.R * 1.45); }
    tx(t.name, cx, L.name, Df(700, L.nameS), C.ink, 'center', L.colW * 0.46); tx(`${t.pos}. sıra · ${t.all.pts} puan`, cx, L.sub, Bf(500, 24), C.mut, 'center');
    if (L.pills && form.length) { const s = 38, gp = 8, x0 = cx - (form.length * (s + gp) - gp) / 2; form.forEach((f, i) => { rr(x0 + i * (s + gp), L.pills, s, s, 8); c.fillStyle = C[f.r]; c.fill(); tx(f.r, x0 + i * (s + gp) + s / 2, L.pills + s * 0.72, Df(700, 26), '#FFFFFF', 'center'); }); }
  };
  const x1 = L.colX + L.colW * L.tx1, x2 = L.colX + L.colW * L.tx2, xm = L.colX + L.colW / 2;
  team(Hm, x1, formOf(fx.h)); team(Am, x2, formOf(fx.a));
  tx('BEKLENEN GOL', xm, L.cy - L.R * 0.42, Bf(600, 20), C.mut, 'center'); tx(`${nf(o.lh)} – ${nf(o.la)}`, xm, L.cy + L.R * 0.36, Df(700, Math.round(L.R * 0.78)), C.ink, 'center', (x2 - x1) - 2 * L.R - 36);
  // olasılıklar
  if (L.pl) tx('KAZANMA OLASILIĞI', L.colX, L.pl, Bf(600, 22), C.mut);
  const xr = L.colX + L.colW; tx(pct(o.p1), L.colX, L.pct, Df(700, L.pctS), C.ink); tx(pct(o.px), xm, L.pct, Df(700, L.pctS * 0.8), C.mut, 'center'); tx(pct(o.p2), xr, L.pct, Df(700, L.pctS), C.ink, 'right');
  const dot = (x, col, align) => { c.fillStyle = col; rr(align === 'right' ? x - 18 : x, L.lab - 18, 18, 18, 5); c.fill(); };
  dot(L.colX, C.home); tx(Hm.name, L.colX + 28, L.lab, Bf(500, 24), C.mut, 'left', L.colW * 0.34); tx('Beraberlik', xm, L.lab, Bf(500, 24), C.mut, 'center'); dot(xr, C.away, 'right'); tx(Am.name, xr - 28, L.lab, Bf(500, 24), C.mut, 'right', L.colW * 0.34);
  { const gap = 6, bw = L.colW - 2 * gap, ws = [o.p1, o.px, o.p2].map(p => p * bw); let x = L.colX; [C.home, C.draw, C.away].forEach((col, i) => { rr(x, L.bar, ws[i], 30, 15); c.fillStyle = col; c.fill(); x += ws[i] + gap; }); }
  // kutucuklar
  const s0 = o.scores[0], tiles = [['En olası skor', `${s0[0]}-${s0[1]}`, pct(s0[2], 1)], ['2,5 gol üstü', pct(o.o25), ''], ['Karşılıklı gol', pct(o.btts), ''], ['Toplam gol beklentisi', nf(o.lh + o.la), '']];
  { const gp = 22, tw = (L.tilesW - gp * (L.cols - 1)) / L.cols; tiles.forEach((t, i) => { const x = L.tilesX + (i % L.cols) * (tw + gp), y = L.tilesY + Math.floor(i / L.cols) * (L.tileH + gp);
    rr(x, y, tw, L.tileH, 18); c.fillStyle = C.tile; c.fill(); c.strokeStyle = C.line; c.lineWidth = 2; c.stroke();
    tx(t[0], x + 24, y + 42, Bf(500, L.cols === 4 ? 20 : 24), C.mut, 'left', tw - 48); const vw = tx(t[1], x + 24, y + L.tileH - 26, Df(700, L.cols === 4 ? 56 : 66), C.ink); if (t[2]) tx(t[2], x + 24 + vw + 14, y + L.tileH - 26, Bf(500, 24), C.mut); }); }
  // öne çıkanlar
  if (L.bulLines) {
    tx('ÖNE ÇIKANLAR', L.bulX, L.bulY, Bf(600, 22), C.mut); let y = L.bulY + 54, left = L.bulLines; const lh = Math.round(L.bulS * 1.36), font = Bf(400, L.bulS);
    for (const it of ins.slice(0, 3)) { if (left <= 0) break; let lines = wrap(plain(it.t), font, L.bulW - 34); const cap = Math.min(left, 3); if (lines.length > cap) { lines = lines.slice(0, cap); lines[cap - 1] = lines[cap - 1].replace(/[\s,;:.]+\S*$/, '') + '…'; }
      c.fillStyle = C.red; rr(L.bulX, y - L.bulS * 0.62, 12, 12, 3); c.fill(); for (const ln of lines) { tx(ln, L.bulX + 34, y, font, C.ink); y += lh; } left -= lines.length; y += 14; }
    if (fmt === 'h') { c.fillStyle = C.line; c.fillRect(960, 190, 2, L.ft - 190 - 24); }
  }
  // alt bant
  c.fillStyle = C.line; c.fillRect(P, L.ft, W - 2 * P, 2); const fy = L.ft + (H - L.ft) / 2 + 14, fw = mark(P, fy, 36);
  const bw2 = tx(brand, P + fw + 2, fy, Df(700, 40), C.ink); if (handle) tx(handle, P + fw + bw2 + 20, fy, Bf(500, 26), C.mut, 'left', W * 0.3);
  tx('İstatistiksel model tahminidir, kesinlik taşımaz', W - P, fy - 4, Bf(400, fmt === 'h' ? 22 : 20), C.mut, 'right', W * 0.44);
}

// ───────── PDF rapor ─────────
const loadScript = src => new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('kütüphane yüklenemedi')); document.head.appendChild(el); });
let pdfLibs = null, pdfUrl = null, pdfFile = null;
const pdfReady = () => pdfLibs ??= Promise.all([loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'), loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')]).catch(e => { pdfLibs = null; throw e; });
function pdfBlocks(fx, o, ins) {
  const H = T(fx.h), A = T(fx.a), v = verdict(o), d = new Date(fx.d), sm = summary(fx, o), abs = o.abs, M = D.model, bt = M.backtest, B = [];
  const panel = (title, body) => `<section class="panel"><h2>${title}</h2>${body}</section>`;
  const teamHd = `<div class="row sub" style="justify-content:space-between;margin-bottom:6px"><span class="tm">${badge(fx.h, 'sm')}<b>${esc(H.name)}</b></span><span class="tm"><b>${esc(A.name)}</b>${badge(fx.a, 'sm')}</span></div>`;
  const side = (t, id) => `<div class="t">${badge(id, 'lg')}<h1>${esc(t.name)}</h1><span class="sub">${t.pos}. sıra · ${t.all.pts} puan · ${t.all.w}G ${t.all.d}B ${t.all.l}M</span><span>${formPills(id)}</span></div>`;
  // kapak ve özet
  B.push(`<div><div class="eyebrow">${esc(D.season)} Süper Lig · ${wkLabel(fx.wk)} · ${fDayL.format(d)} ${fTime.format(d)}</div><h1 style="margin-top:4px;font-size:1.9rem">${esc(H.name)} – ${esc(A.name)}</h1></div>`);
  B.push(`<section class="panel stack" style="gap:12px"><div class="hero">${side(H, fx.h)}<div class="c"><span class="eyebrow">Beklenen gol</span><span class="xg">${nf(o.lh)} – ${nf(o.la)}</span><span class="tag">${v.label}${v.side !== 'x' && v.gap >= 0.08 ? ': ' + esc((v.side === 'h' ? H : A).name) : ''}</span><span class="sub">En olası skor <b class="num" style="font-size:1.1rem">${o.scores[0][0]}-${o.scores[0][1]}</b></span></div>${side(A, fx.a)}</div>
    <div>${plab(o).replace('plab"', 'plab" style="font-size:1.35rem"')}${pbar(o, 'tall')}<div style="margin-top:6px">${KEY}</div>${marketRow(fx, o)}</div></section>`);
  if (fx.info) B.push(`<div>${infoStrip(fx)}</div>`);
  B.push(panel('Maç analizi', `<div class="prose" style="max-width:none"><p>${sm[0]}</p><p>${sm[1]}</p><ul>${ins.map(i => `<li>${i.t}</li>`).join('')}</ul></div>`));
  // güç ve sezon görünümü
  const pw = id => { const t = T(id), s = D.sim.teams[id]; return `<tr><td class="l"><span class="tm">${badge(id, 'sm')}${esc(t.name)}</span></td><td>${t.elo} <span class="mut">(${t.eloRank}.)</span></td><td>${nf(t.att)} <span class="mut">(${t.attRank}.)</span></td><td>${nf(t.def)} <span class="mut">(${t.defRank}.)</span></td><td>${nf(t.all.xpts, 1)}</td><td>${sgn(t.all.luck, 1)}</td><td>${nf(s.xp, 1)}</td><td>${pct(s.title, s.title < .1 ? 1 : 0)}</td><td>${pct(s.top4)}</td><td>${pct(s.rel, s.rel < .1 ? 1 : 0)}</td></tr>`; };
  B.push(panel('Güç göstergeleri ve sezon projeksiyonu', `<table><thead><tr><th class="l">Takım</th><th>Elo</th><th>Hücum</th><th>Savunma</th><th>xP</th><th>Puan−xP</th><th>Bekl. puan</th><th>Şamp.</th><th>İlk 4</th><th>Son 3</th></tr></thead><tbody>${pw(fx.h)}${pw(fx.a)}</tbody></table><p class="sub" style="margin-top:6px">Parantez içi lig sırasıdır. Hücum gücünde 1,00 lig ortalamasıdır (yüksek iyi); savunma katsayısı rakibe bırakılan gol çarpanıdır (düşük iyi). Bekl. puan sezon sonu beklenen puandır; projeksiyon, kalan maçların ${n0(D.sim.n)} kez oynatılmasına dayanır.</p>`));
  // skorlar ve maç içi beklentiler
  const mk = [['2,5 gol üstü', o.o25], ['1,5 gol üstü', o.o15], ['3,5 gol üstü', o.o35], ['Karşılıklı gol', o.btts], [`${H.name} gol yemez`, o.csH], [`${A.name} gol yemez`, o.csA], [`${H.name} veya beraberlik`, o.p1 + o.px], [`${A.name} veya beraberlik`, o.p2 + o.px]];
  B.push(`<div class="grid2">${panel('Skor olasılıkları', `<p class="sub" style="margin-bottom:6px">Satır: ${esc(H.name)} golü · sütun: ${esc(A.name)} golü · hücreler yüzde</p>${heat(o, true)}<div class="row" style="margin-top:8px">${o.scores.slice(0, 6).map(x => `<span class="tag"><b class="num">${x[0]}-${x[1]}</b> ${pct(x[2], 1)}</span>`).join('')}</div>`)}
    ${panel('Maç içi beklentiler', `<table><tbody>${mk.map(([l, p]) => `<tr><td class="l">${esc(l)}</td><td>${pct(p)}<span class="cellbar"><i style="width:${p * 100}%"></i></span></td></tr>`).join('')}<tr><td class="l">İlk yarı (ev · berabere · dep)</td><td>${pct(o.ht[0])} · ${pct(o.ht[1])} · ${pct(o.ht[2])}</td></tr>
      <tr><td class="l">Beklenen şut</td><td>${nf(fx.ex.sh[0], 1)} – ${nf(fx.ex.sh[1], 1)}</td></tr><tr><td class="l">Beklenen korner</td><td>${nf(fx.ex.co[0], 1)} – ${nf(fx.ex.co[1], 1)}</td></tr><tr><td class="l">Beklenen sarı kart</td><td>${nf(fx.ex.yc[0], 1)} – ${nf(fx.ex.yc[1], 1)}</td></tr><tr><td class="l">Topla oynama</td><td>%${nf(fx.ex.poss, 0)} – %${nf(100 - fx.ex.poss, 0)}</td></tr></tbody></table>`)}</div>`);
  B.push(panel('Tahmin nasıl oluştu?', `<p class="sub" style="margin-bottom:8px">Lig ortalamasından başlanır; her satır bir faktörün eklenmesinden sonraki beklenen golü ve farkı kimin lehine değiştirdiğini gösterir (mavi ev sahibi, turuncu deplasman).</p>${waterfall(fx, o)}`));
  // eksikler
  const outTxt = tid => { const t = T(tid), out = outOf(fx, tid) || [], by = Object.fromEntries(out.filter(x => x.p).map(x => [x.p, x]));
    const miss = t.players.filter(p => abs.has(p.id)).map(p => `${esc(p.n)} (${by[p.id] ? (by[p.id].t === 's' ? 'cezalı' : 'sakat · ' + trRet(by[p.id].ret)) : 'eksik sayıldı'})`);
    const dbt = out.filter(isDoubt).map(x => `${esc(x.n)} (${trRet(x.ret)})`), card = t.players.filter(p => p.flags.includes('sari-sinir') && p.e >= 0.3).map(p => esc(p.n));
    return `<div class="stack" style="gap:5px"><div class="tm">${badge(tid, 'sm')}<b>${esc(t.name)}</b></div><p><b>Hesaba katılan eksikler:</b> ${miss.join(', ') || 'yok'}</p><p><b>Durumu belirsiz:</b> ${dbt.join(', ') || 'yok'}</p><p><b>Kart sınırında:</b> ${card.join(', ') || 'yok'}</p></div>`; };
  B.push(panel('Eksik ve cezalı oyuncular', `<div class="grid2">${outTxt(fx.h)}${outTxt(fx.a)}</div><p class="sub" style="margin-top:8px">Eksikler hesaba katılmadan beklenen gol ${nf(o.base[0])} – ${nf(o.base[1])}; eksiklerle ${nf(o.lh)} – ${nf(o.la)}.</p>`));
  // karşılaştırma: iki sütunlu iki blok
  const G = Object.fromEntries(cmpGroups(fx, 'all')), col = names => `<div>${names.map(n => G[n] || '').join('')}</div>`;
  B.push(panel('Takım karşılaştırması · sezon geneli', `${teamHd}<div class="grid2" style="align-items:start">${col(['Genel güç', 'Oyun kontrolü'])}${col(['Hücum'])}</div>`));
  B.push(panel('Takım karşılaştırması · devam', `${teamHd}<div class="grid2" style="align-items:start">${col(['Savunma', 'Kadro'])}${col(['Maç akışı', 'Disiplin', 'Maç profili'])}</div><p class="sub" style="margin-top:8px">Değerin yanındaki küçük sayı, o metrikte 18 takım arasındaki sırayı gösterir (1 = en iyi).</p>`));
  B.push(panel('İç saha, deplasman ve son 5 maç', `<table><thead><tr><th class="l">Takım · kapsam</th><th>Maç</th><th>G-B-M</th><th>A:Y</th><th>Puan/maç</th><th>xG</th><th>xGA</th><th>Şut</th><th>Top %</th><th>Gol yemedi</th><th>2,5 üst</th><th>KG</th></tr></thead><tbody>${splitRow(`${esc(H.name)} · sezon`, H.all)}${splitRow(`${esc(H.name)} · iç saha`, H.home)}${splitRow(`${esc(H.name)} · son 5`, H.l5)}${splitRow(`${esc(A.name)} · sezon`, A.all)}${splitRow(`${esc(A.name)} · deplasman`, A.away)}${splitRow(`${esc(A.name)} · son 5`, A.l5)}</tbody></table>`));
  const restTxt = r => r.prev ? `${nf(r.prev.days, 0)} gün önce ${esc(r.prev.comp)}${r.prev.away ? ' (deplasman)' : ''}` : '–';
  const last = (t, id, r) => panel(`${esc(t.name)} · son maçlar`, `${formBlock(id)}<p class="sub" style="margin:8px 0 2px">Elo gelişimi (sezon başı ${t.eloHist[0]} → ${t.elo})</p>${spark(t.eloHist, '#2A6FDB')}<p class="sub">Son maç: ${restTxt(r)}</p>`);
  B.push(`<div class="grid2">${last(H, fx.h, fx.rest[0])}${last(A, fx.a, fx.rest[1])}</div>`);
  B.push(`<div class="grid2">${panel(`Gol dakikaları · ${esc(H.name)} <span class="mut" style="font-weight:500">iç saha</span>`, bandsBlock(fx.h, 'home'))}${panel(`Gol dakikaları · ${esc(A.name)} <span class="mut" style="font-weight:500">deplasman</span>`, bandsBlock(fx.a, 'away'))}</div>`);
  const xi = (t, id, lam) => panel(`${esc(t.name)} · muhtemel 11`, `${xiBlock(id, abs)}<h3 style="margin:12px 0 6px">Gol beklentisi en yüksek oyuncular</h3>${scorers(id, lam, abs, true)}`);
  B.push(`<div class="grid2">${xi(H, fx.h, o.lh)}${xi(A, fx.a, o.la)}</div>`);
  B.push(panel('Aralarındaki maçlar', h2hBlock(fx)));
  B.push(panel('Bu rapor nasıl hazırlandı?', `<div class="prose" style="max-width:none"><p>Her maç için iki takımın beklenen golü hesaplanır; olası her skorun olasılığı bu iki sayıdan çıkar. Takım güçleri, ${M.counts.seasons} sezondan ${n0(M.counts.matchesAll)} maçla kurulan zaman ağırlıklı Poisson modelinden gelir; hedef değer gol ile xG'nin karışımıdır. Üstüne kadro değeri, son 5 maç formu ve eksik oyuncuların etkisi eklenir.</p>
    <p>Güç katsayılarının üzerine iki takımın ilk 11 piyasa değeri farkı eklenir. Takıma özgü saha avantajı, Elo harmanlaması, kaleci performansı, penaltısız xG ve dinlenme süresi de denendi; geriye dönük testte isabeti artırmadıkları için kapalı tutuluyor.</p>
    <p>Geriye dönük testte ${n0(bt.n)} maçın her biri yalnızca kendi tarihinden önceki veriyle tahmin edildi: modelin favorisi maçların ${pct(bt.acc, 1)}'inde tuttu (her maçta ev sahibini seçmek ${pct(bt.baseAcc, 1)} tutuyor). RPS ${nf(bt.rps, 3)} (sabit oranlarla ${nf(bt.baseRps, 3)}), Brier ${nf(bt.brier, 3)}, log kayıp ${nf(bt.logloss, 3)}. Veri kaynakları: ESPN${M.fotmob ? ' ve FotMob' : ''}. Veri güncelliği: ${fStamp.format(new Date(D.dataAt))}.</p>
    <table style="margin:2px 0 4px"><thead><tr><th class="l">Favoriye verilen olasılık</th><th>Maç</th><th>Ortalama tahmin</th><th>Gerçekleşen</th></tr></thead><tbody>${bt.calib.filter(c => c.n >= 20).map(c => `<tr><td class="l">${pct(c.lo)} – ${pct(Math.min(c.hi, 1))}</td><td>${c.n}</td><td>${pct(c.pred)}</td><td>${pct(c.hit)}</td></tr>`).join('')}</tbody></table>
    <p>Yüzdeler kesinlik değil olasılıktır; futbolda tek maçın sonucu büyük ölçüde şansa bağlıdır. Bu rapor eğlence ve içerik üretimi amaçlıdır, bahis tavsiyesi değildir.</p></div>`));
  return B;
}
async function makePdf(btn) {
  if (!CUR) return; const msg = document.getElementById('copy-msg'), say = t => { if (msg) msg.textContent = t; };
  btn.disabled = true; say('PDF hazırlanıyor…'); let stage = null;
  try {
    await pdfReady(); try { await document.fonts.ready; } catch { /* yedek yazı tipi */ }
    const { fx, o, ins } = CUR, H = T(fx.h), A = T(fx.a);
    stage = document.createElement('div'); stage.className = 'pdfstage'; document.body.appendChild(stage);
    const head = `<div class="phead"><span class="pmark"></span><b class="pbrand">${esc(brandName().toLocaleUpperCase('tr'))}</b><span class="ptitle">Maç Önü Analiz Raporu</span><span class="pmatch">${esc(H.name)} – ${esc(A.name)} · ${wkLabel(fx.wk)}</span></div>`;
    const foot = (i, n) => `<div class="pfoot"><span>İstatistiksel model çıktısıdır; kesinlik taşımaz, bahis tavsiyesi değildir.${handleName() ? ' · ' + esc(handleName()) : ''}</span><span>${fStamp.format(new Date())} · Sayfa ${i} / ${n}</span></div>`;
    // 1) ölçüm: bütün bloklar tek sayfa kalıbında dizilir, yükseklikleri okunur
    stage.innerHTML = `<div class="ppage">${head}<div class="pbody">${pdfBlocks(fx, o, ins).join('')}</div>${foot(1, 1)}</div>`;
    await Promise.all([...stage.querySelectorAll('img')].map(im => im.complete ? null : new Promise(r => { im.onload = im.onerror = r; })));
    const body = stage.querySelector('.pbody'), avail = body.clientHeight, gap = 12, blocks = [...body.children];
    for (const b of blocks) { const h = b.offsetHeight; if (h > avail) { const k = avail / h; b.style.transformOrigin = 'top left'; b.style.transform = `scale(${k})`; b.style.width = `${100 / k}%`; b.style.marginBottom = `${-(h - avail)}px`; b.dataset.h = avail; } else b.dataset.h = h; }
    // 2) sayfalara dağıt
    const pages = [[]]; let used = 0;
    for (const b of blocks) { const h = +b.dataset.h; if (used && used + gap + h > avail) { pages.push([]); used = 0; } pages[pages.length - 1].push(b); used += (used ? gap : 0) + h; }
    stage.innerHTML = '';
    const els = pages.map((bl, i) => { const pg = document.createElement('div'); pg.className = 'ppage'; pg.innerHTML = `${head}<div class="pbody"></div>${foot(i + 1, pages.length)}`; const pb = pg.querySelector('.pbody'); bl.forEach(b => pb.appendChild(b)); stage.appendChild(pg); return pg; });
    // 3) her sayfayı görüntüye çevirip PDF'e ekle
    const { jsPDF } = window.jspdf, pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    for (let i = 0; i < els.length; i++) {
      say(`PDF hazırlanıyor… sayfa ${i + 1} / ${els.length}`);
      const cv = await window.html2canvas(els[i], { scale: 2, backgroundColor: '#ffffff', logging: false, windowWidth: 1200, ignoreElements: el => el.id === 'app' || el.classList?.contains('top') || el.classList?.contains('foot') });
      if (i) pdf.addPage(); pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    const blob = pdf.output('blob'), name = vizFile().replace(/-(9x16|16x9|1x1)\.png$/, '-analiz.pdf');
    if (pdfUrl) URL.revokeObjectURL(pdfUrl); pdfUrl = URL.createObjectURL(blob); pdfFile = new File([blob], name, { type: 'application/pdf' });
    const a = document.createElement('a'); a.href = pdfUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    say(`PDF indirildi: ${els.length} sayfa.`);
    const sh = document.querySelector('[data-pdf-share]'); try { if (sh && navigator.canShare && navigator.canShare({ files: [pdfFile] })) sh.hidden = false; } catch { /* paylaşım desteklenmiyor */ }
  } catch (e) { say('PDF oluşturulamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.'); console.error(e); }
  finally { stage?.remove(); btn.disabled = false; }
}

// ───────── yönlendirme ve olaylar ─────────
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || 'maclar'; let nav = 'maclar';
  if (h.startsWith('mac-')) viewMatch(h.slice(4));
  else if (h.startsWith('hafta-')) viewMatches(h.slice(6));
  else if (h === 'lig') { nav = 'lig'; viewLeague(); }
  else if (h === 'takimlar') { nav = 'takimlar'; viewTeams(); }
  else if (h.startsWith('takim-')) { nav = 'takimlar'; viewTeam(h.slice(6)); }
  else if (h === 'karne') { nav = 'karne'; viewKarne(); }
  else if (h === 'model') { nav = 'model'; viewModel(); }
  else viewMatches();
  document.querySelectorAll('.nav a').forEach(a => a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
let lastHash = null;
addEventListener('hashchange', () => { if (!D) return; route(); if (location.hash !== lastHash) scrollTo(0, 0); lastHash = location.hash; });
function rerender() { const y = scrollY; route(); scrollTo(0, y); }
app.addEventListener('click', e => {
  const sp = e.target.closest('[data-split]'); if (sp) { UI.split = sp.dataset.split; return rerender(); }
  const cp = e.target.closest('[data-copy]');
  if (cp) { const ta = document.getElementById(cp.dataset.copy), msg = document.getElementById('copy-msg'); const ok = () => { msg.textContent = 'Kopyalandı'; }, fb = () => { ta.focus(); ta.select(); msg.textContent = 'Metin seçildi; Ctrl/⌘+C ile kopyalayın'; };
    try { navigator.clipboard.writeText(ta.value).then(ok, fb); } catch { fb(); } return; }
  if (e.target.closest('[data-reset-abs]')) { const id = location.hash.slice(5); delete UI.absent[id]; return rerender(); }
  const pb = e.target.closest('[data-pdf]'); if (pb) return void makePdf(pb);
  if (e.target.closest('[data-pdf-share]')) { if (pdfFile) navigator.share({ files: [pdfFile] }).catch(() => { /* kullanıcı vazgeçti */ }); return; }
  if (e.target.closest('[data-viz-open]')) { UI.viz.open = !UI.viz.open; rerender(); if (UI.viz.open) document.getElementById('viz')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
  const vf = e.target.closest('[data-viz-fmt]'); if (vf) { UI.viz.fmt = vf.dataset.vizFmt; document.querySelectorAll('[data-viz-fmt]').forEach(b => b.setAttribute('aria-pressed', b === vf)); return drawViz(); }
  if (e.target.closest('[data-viz-dl]')) { if (!vizUrl) return; const a = document.createElement('a'); a.href = vizUrl; a.download = vizFile(); document.body.appendChild(a); a.click(); a.remove(); document.getElementById('viz-msg').textContent = 'Görsel indirildi. İndirme başlamadıysa görsele basılı tutup kaydedin.'; return; }
  if (e.target.closest('[data-viz-share]')) { if (!vizBlob) return; const f = new File([vizBlob], vizFile(), { type: 'image/png' }); navigator.share({ files: [f] }).catch(() => { /* kullanıcı vazgeçti */ }); }
});
let vizT = null;
app.addEventListener('input', e => {
  if (e.target.id === 'viz-brand') { UI.brand = e.target.value; store.set('sl-brand', UI.brand); } else if (e.target.id === 'viz-handle') { UI.handle = e.target.value; store.set('sl-handle', UI.handle); } else return;
  clearTimeout(vizT); vizT = setTimeout(drawViz, 180);
});
app.addEventListener('change', e => {
  const cb = e.target.closest('[data-abs]'); if (!cb) return; const id = location.hash.slice(5), fx = D.fixtures.find(f => f.id === id); if (!fx) return;
  const s = absentOf(fx); cb.checked ? s.add(cb.dataset.abs) : s.delete(cb.dataset.abs); const fid = cb.id; rerender(); document.getElementById(fid)?.focus({ preventScroll: true });
});

// ───────── giriş ve veri yükleme ─────────
// Site kilitliyse (kilit.json varsa) veri şifrelidir: kullanıcı adı + şifreden türetilen anahtar, içerik anahtarını açar.
const te = new TextEncoder();
const b64 = { enc: u8 => { let x = ''; for (const c of u8) x += String.fromCharCode(c); return btoa(x); }, dec: x => Uint8Array.from(atob(x), c => c.charCodeAt(0)) };
const sess = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* depolama kapalı */ } } };
const normUser = u => u.normalize('NFC').trim().toLocaleLowerCase('tr');
const sha256 = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const userId = async u => [...(await sha256(te.encode('superlig-analiz|id|' + u))).subarray(0, 12)].map(c => c.toString(16).padStart(2, '0')).join('');
async function deriveKey(u, pw, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: await sha256(te.encode('superlig-analiz|tuz|' + u)), iterations: iter }, base, 256));
}
async function aesDec(key, blob) { const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12) }, k, blob.subarray(12))); }
const gunzip = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const todayTR = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
let LOCK = null;
class AuthError extends Error {}
async function openData(key, id) {
  const ent = LOCK.users[id]; if (!ent) throw new AuthError('yok'); if (ent.exp && ent.exp < todayTR()) throw new AuthError('sure');
  let K; try { K = await aesDec(key, b64.dec(ent.w)); } catch { throw new AuthError('yok'); }
  const r = await fetch('data.enc?v=' + encodeURIComponent(LOCK.built), { cache: 'no-store' }); if (!r.ok) throw new Error('veri');
  return JSON.parse(new TextDecoder().decode(await gunzip(await aesDec(K, new Uint8Array(await r.arrayBuffer())))));
}
function start(d, who) {
  D = d; for (const f of D.fixtures) { nextFix[f.h] ??= f.id; nextFix[f.a] ??= f.id; }
  document.getElementById('foot-data').textContent = `Veri güncelliği: ${fStamp.format(new Date(D.dataAt))} (Türkiye saati) · ${D.played.length} oynanmış maç · kaynak: ESPN${D.model.fotmob ? ' ve FotMob' : ''}`;
  document.querySelector('.nav').hidden = false;
  const fa = document.getElementById('foot-auth'); if (who && fa) { fa.hidden = false; fa.querySelector('span').textContent = `Giriş yapan: ${who}`; }
  lastHash = location.hash; route();
}
const dataError = () => { app.innerHTML = `<section class="panel stack"><h1>Veri yüklenemedi</h1><p class="sub">Sayfayı yenileyin. Sorun sürerse veri dosyası eksik yayımlanmış olabilir.</p></section>`; };
function showLogin() {
  document.querySelector('.nav').hidden = true;
  app.innerHTML = `<section class="panel stack login"><div class="stack" style="gap:4px"><span class="eyebrow">Üyelere özel</span><h1>Giriş yapın</h1></div>
    <form id="login" class="stack" style="gap:14px" novalidate>
      <label class="fld"><span class="eyebrow">Kullanıcı adı</span><input type="text" id="lg-user" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="fld"><span class="eyebrow">Şifre</span><input type="password" id="lg-pass" autocomplete="current-password" required></label>
      <label class="row" style="gap:8px;font-size:13.5px;cursor:pointer"><input type="checkbox" id="lg-keep" checked> Bu cihazda oturumu açık tut</label>
      <button class="btn" type="submit" id="lg-btn">Giriş yap</button>
      <p class="sub" id="lg-msg" role="alert"></p>
    </form></section>`;
  const form = document.getElementById('login'), msg = document.getElementById('lg-msg'), btn = document.getElementById('lg-btn');
  document.getElementById('lg-user').focus();
  form.addEventListener('submit', async e => {
    e.preventDefault(); const u = normUser(document.getElementById('lg-user').value), pw = document.getElementById('lg-pass').value;
    if (!u || !pw) { msg.textContent = 'Kullanıcı adınızı ve şifrenizi yazın.'; return; }
    btn.disabled = true; msg.textContent = 'Kontrol ediliyor…';
    try {
      const id = await userId(u), key = await deriveKey(u, pw, LOCK.iter), d = await openData(key, id);
      const rec = JSON.stringify({ u, id, k: b64.enc(key) }); if (document.getElementById('lg-keep').checked) store.set('sl-auth', rec); else sess.set('sl-auth', rec);
      start(d, u);
    } catch (err) {
      btn.disabled = false; document.getElementById('lg-pass').value = '';
      msg.textContent = err instanceof AuthError ? (err.message === 'sure' ? 'Bu hesabın süresi dolmuş.' : 'Kullanıcı adı veya şifre hatalı.') : 'Giriş sırasında bir sorun oluştu. Sayfayı yenileyip yeniden deneyin.';
    }
  });
}
function logout() { try { localStorage.removeItem('sl-auth'); sessionStorage.removeItem('sl-auth'); } catch { /* depolama kapalı */ } location.reload(); }
document.getElementById('foot-auth')?.querySelector('button')?.addEventListener('click', logout);
(async () => {
  let lock = null;
  try { const r = await fetch('kilit.json?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) lock = await r.json(); } catch { /* kilit dosyası yok: site açık */ }
  if (!lock) { try { const r = await fetch('data.json?t=' + Date.now()); if (!r.ok) throw new Error(r.status); start(await r.json()); } catch { dataError(); } return; }
  LOCK = lock;
  if (!window.crypto?.subtle || typeof DecompressionStream === 'undefined') { app.innerHTML = `<section class="panel stack"><h1>Tarayıcı desteklenmiyor</h1><p class="sub">Giriş için güncel bir tarayıcı gerekir (Chrome, Safari 16.4+, Firefox 113+).</p></section>`; return; }
  const saved = store.get('sl-auth') || sess.get('sl-auth');
  if (saved) { try { const a = JSON.parse(saved); start(await openData(b64.dec(a.k), a.id), a.u); return; } catch (err) { if (!(err instanceof AuthError)) { dataError(); return; } try { localStorage.removeItem('sl-auth'); sessionStorage.removeItem('sl-auth'); } catch { /* yok */ } } }
  showLogin();
})();
})();
