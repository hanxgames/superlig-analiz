// Yerel önizleme: site/ klasörünü yayın iskeletiyle sarıp ekran görüntüsü alır.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../site'); const OUT = process.argv[2];
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/' || u === '/index.html') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') + '</body></html>'); }
  const f = path.join(ROOT, u); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', u.endsWith('.js') ? 'text/javascript' : u.endsWith('.png') ? 'image/png' : 'application/json'); r.end(fs.readFileSync(f)); }).listen(0);
const port = srv.address().port; const b = await chromium.launch();
const shots = JSON.parse(process.argv[3]);
for (const s of shots) { const c = await b.newContext({ viewport: { width: s.w, height: s.h || 900 }, colorScheme: s.dark ? 'dark' : 'light', deviceScaleFactor: 1 }); const p = await c.newPage(); const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto(`http://localhost:${port}/#${s.hash}`); await p.waitForTimeout(900);
  const ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight }));
  await p.screenshot({ path: `${OUT}/${s.name}.png`, fullPage: !!s.full, clip: s.clip }); console.log(s.name, JSON.stringify(ov), errs.join(' | ')); await c.close(); }
await b.close(); srv.close();
