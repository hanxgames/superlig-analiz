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
