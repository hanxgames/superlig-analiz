// Model deneyleri: her aday, eski sezonlarda (ayar) ve son iki sezonda (doğrulama) ayrı ayrı ölçülür.
// Çalıştırma: DENEY=1 node scripts/build.mjs
export function runExperiments({ evaluate, BASE_P, btMatches, VALID_FROM, outcome }) {
  const f4 = x => x.toFixed(4), pc = x => (x * 100).toFixed(1);
  const line = r => `ayar RPS ${f4(r.tune.rps)} isabet %${pc(r.tune.acc)} | doğrulama RPS ${f4(r.valid.rps)} isabet %${pc(r.valid.acc)} logkayıp ${f4(r.valid.ll)} | tümü RPS ${f4(r.all.rps)} isabet %${pc(r.all.acc)}`;
  const run = (name, P) => { const col = []; const r = evaluate(P, -0.08, col); console.log(name.padEnd(34), line(r)); return { r, col }; };
  const rpsOf = c => { const c1 = c.p[0] - (c.res === 0 ? 1 : 0), c2 = c.p[0] + c.p[1] - (c.res <= 1 ? 1 : 0); return (c1 * c1 + c2 * c2) / 2; };
  // eşleştirilmiş önyükleme (bootstrap): yeni − eski RPS farkının %90 aralığı ve iyileşme olasılığı
  const boot = (a, b, label) => { const d = a.col.map((c, i) => rpsOf(c) - rpsOf(b.col[i])), n = d.length, means = []; let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let k = 0; k < 2000; k++) { let t = 0; for (let i = 0; i < n; i++) t += d[Math.floor(rnd() * n)]; means.push(t / n); } means.sort((x, y) => x - y);
    const hit = (x) => x.col.filter(c => c.p.indexOf(Math.max(...c.p)) === c.res).length;
    console.log(`   ${label}: RPS farkı ${f4(d.reduce((s, x) => s + x, 0) / n)} [%90: ${f4(means[100])} … ${f4(means[1900])}], iyileşme olasılığı %${pc(means.filter(x => x < 0).length / 2000)}, doğru favori ${hit(b)} → ${hit(a)} / ${n}`); };

  const base = run('eski ayar', BASE_P);
  const sub = (x, pred) => { const cs = x.col.filter(pred); return { rps: cs.reduce((s, c) => s + rpsOf(c), 0) / cs.length, acc: cs.filter(c => c.p.indexOf(Math.max(...c.p)) === c.res).length / cs.length, n: cs.length }; };
  const bootSub = (a, b, pred, label) => boot({ col: a.col.filter(pred) }, { col: b.col.filter(pred) }, label);
  console.log('\n── kadro değeri: son 5 maç ortalaması mı, o maçın gerçek 11\'i mi? ──');
  const V = {}; for (const [nm, d] of [['son 5 ort. 0.20', { mv: 0.2 }], ['yarı yarıya 0.20', { mv: 0.2, mvx: 0.5 }], ['gerçek 11 0.20', { mv: 0.2, mvx: 1 }], ['gerçek 11 0.25', { mv: 0.25, mvx: 1 }], ['son 5 + K=2', { mv: 0.2, K: 2 }], ['son 5 0.20 + form 0.12', { mv: 0.2, phi: 0.12 }], ['son 5 0.20 + Elo 0.15', { mv: 0.2, wElo: 0.15 }], ['son 5 0.20 + wx 0.8', { mv: 0.2, wx: 0.8 }], ['son 5 0.20 + xi 0.003', { mv: 0.2, xi: 0.003 }]]) V[nm] = run(nm, { ...BASE_P, ...d });
  boot(V['gerçek 11 0.20'], V['son 5 ort. 0.20'], 'gerçek 11 − son 5 ort.');
  console.log('\n── piyasa: yalnızca son iki sezon (DraftKings oranları), oranı olan maçlar ──');
  const B = V['son 5 ort. 0.20'], isV = c => c.m.mk && c.m.season >= VALID_FROM;
  for (const wm of [0.25, 0.5, 0.75, 1]) { const x = run(`kadro değeri + piyasa %${wm * 100}`, { ...BASE_P, mv: 0.2, wm }); const q = sub(x, isV), q0 = sub(B, isV); console.log(`   doğrulama/oranlı: RPS ${f4(q0.rps)} → ${f4(q.rps)}, isabet %${pc(q0.acc)} → %${pc(q.acc)} (n=${q.n})`); bootSub(x, B, isV, `piyasa %${wm * 100} − kadro değerli model`); }
}

// Skor tahmini deneyleri: DENEY=skor node scripts/build.mjs
// Aynı beklenen gollerle farklı skor dağılımları ve "öne çıkarılacak skor" kuralları karşılaştırılır.
export function runScoreExperiments({ evaluate, BASE_P, VALID_FROM, MAXG, pois }) {
  const P = { ...BASE_P, mv: 0.2 }, col = []; evaluate(P, -0.1, col);
  const N = MAXG + 1, pc = x => (x * 100).toFixed(1), f4 = x => x.toFixed(4);
  const norm = m => { let t = 0; for (const r of m) for (const v of r) t += v; return m.map(r => r.map(v => v / t)); };
  const lgam = x => { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
  const nb = (x, l, k) => Math.exp(lgam(x + k) - lgam(k) - lgam(x + 1) + k * Math.log(k / (k + l)) + x * Math.log(l / (k + l)));
  const mat = (lh, la, { rho = 0, diag = 0, k = 0 } = {}) => { const m = [];
    for (let i = 0; i < N; i++) { m[i] = []; for (let j = 0; j < N; j++) { let p = (k ? nb(i, lh, k) * nb(j, la, k) : pois(i, lh) * pois(j, la));
      if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho; else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho;
      if (i === j) p *= 1 + diag; m[i][j] = Math.max(p, 0); } }
    return norm(m); };
  const ranked = m => { const a = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) a.push([i, j, m[i][j]]); return a.sort((x, y) => y[2] - x[2]); };
  // karar kuralları: en olası skor / önce sonucu seç, sonra o sonuç içindeki en olası skor
  const consistent = m => { let p = [0, 0, 0]; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) p[i > j ? 0 : i === j ? 1 : 2] += m[i][j]; const o = p.indexOf(Math.max(...p)); return ranked(m).find(([i, j]) => (i > j ? 0 : i === j ? 1 : 2) === o); };
  const report = (name, fn, pred = () => true) => { const out = [];
    for (const [lab, f] of [['ayar', c => c.m.season < VALID_FROM], ['doğrulama', c => c.m.season >= VALID_FROM], ['tümü', () => true]]) { const cs = col.filter(c => f(c) && pred(c)); if (!cs.length) continue; let h1 = 0, h3 = 0, hc = 0, ll = 0, tp = 0, ta = 0;
      for (const c of cs) { const [lh, la] = fn.lam ? fn.lam(c) : [c.lh, c.la], m = mat(lh, la, fn.opt), r = ranked(m), hg = Math.min(c.m.hg, MAXG), ag = Math.min(c.m.ag, MAXG);
        if (r[0][0] === hg && r[0][1] === ag) h1++; if (r.slice(0, 3).some(x => x[0] === hg && x[1] === ag)) h3++; const cz = consistent(m); if (cz[0] === hg && cz[1] === ag) hc++;
        ll -= Math.log(Math.max(m[hg][ag], 1e-9)); tp += lh + la; ta += c.m.hg + c.m.ag; }
      out.push(`${lab}: tam skor %${pc(h1 / cs.length)} · ilk 3 %${pc(h3 / cs.length)} · sonuçla tutarlı skor %${pc(hc / cs.length)} · skor logkayıp ${f4(ll / cs.length)} · gol ${ (tp / cs.length).toFixed(2)}/${(ta / cs.length).toFixed(2)} (n=${cs.length})`); }
    console.log(name.padEnd(30), out.join('\n' + ' '.repeat(31))); };
  console.log('── skor dağılımının biçimi (beklenen goller aynı) ──');
  for (const rho of [0, -0.05, -0.1, -0.15, -0.2]) report(`Dixon–Coles ρ=${rho}`, { opt: { rho } });
  for (const diag of [0.05, 0.1, 0.15]) report(`beraberlik şişirme +%${diag * 100}`, { opt: { rho: 0, diag } });
  for (const diag of [0.05, 0.1]) report(`ρ=-0.1 + beraberlik +%${diag * 100}`, { opt: { rho: -0.1, diag } });
  for (const k of [8, 15, 30]) report(`aşırı yayılım k=${k}, ρ=-0.1`, { opt: { rho: -0.1, k } });
  console.log('\n── toplam gol düzeyi ──');
  for (const s of [0.94, 0.97, 1.03, 1.06]) report(`toplam gol ×${s}`, { opt: { rho: -0.1 }, lam: c => { const T = (c.lh + c.la) * s, D = c.lh - c.la; return [Math.max(0.1, (T + D) / 2), Math.max(0.1, (T - D) / 2)]; } });
  console.log('\n── piyasanın toplam gol çizgisi (yalnızca son iki sezon, oranı olan maçlar) ──');
  const hasMk = c => c.m.mk && c.m.season >= VALID_FROM;
  report('model (kıyas)', { opt: { rho: -0.1 } }, hasMk);
  for (const w of [0.5, 1]) report(`toplam golde piyasa %${w * 100}`, { opt: { rho: -0.1 }, lam: c => { const T = (1 - w) * (c.lh + c.la) + w * (c.m.mk[0] + c.m.mk[1]), D = c.lh - c.la; return [Math.max(0.1, (T + D) / 2), Math.max(0.1, (T - D) / 2)]; } }, hasMk);
  report('tümüyle piyasa (kıyas)', { opt: { rho: -0.1 }, lam: c => c.m.mk }, hasMk);
  // gerçekte en sık görülen skorlar ve modelin öne çıkardıkları
  const freq = {}, pick = {}; for (const c of col) { const k = `${c.m.hg}-${c.m.ag}`; freq[k] = (freq[k] || 0) + 1; const r = ranked(mat(c.lh, c.la, { rho: -0.1 }))[0], kk = `${r[0]}-${r[1]}`; pick[kk] = (pick[kk] || 0) + 1; }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} %${pc(v / col.length)}`).join(' · ');
  console.log('\ngerçekleşen skorlar :', top(freq)); console.log('modelin 1. tercihi  :', top(pick));
}
