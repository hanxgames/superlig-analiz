// GitHub Pages çıktısı: site/ içeriğini tam bir HTML belgesine sarıp dist/ klasörüne yazar.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = path.join(ROOT, 'site'), DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true }); fs.mkdirSync(DIST, { recursive: true });
const body = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const title = (/<title>(.*?)<\/title>/.exec(body) || [])[1] || 'Süper Lig Maç Analizi';
const icon = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#14201C"/><path d="M13 6h9l-4 20H9z" fill="#C8102E"/></svg>');
const v = Date.now().toString(36);
const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="description" content="Süper Lig maçları için formül tabanlı tahmin ve analiz. Eğlence amaçlıdır.">
<link rel="icon" href="${icon}">
<style>html{color-scheme:light}:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
</head>
<body>
${body.replace('<script src="app.js"></script>', `<script src="app.js?v=${v}"></script>`).replace(/<title>.*?<\/title>\n?/, `<title>${title}</title>\n`)}
</body>
</html>
`;
fs.writeFileSync(path.join(DIST, 'index.html'), html);
fs.copyFileSync(path.join(SITE, 'app.js'), path.join(DIST, 'app.js'));

// Giriş kilidi: KULLANICILAR ortam değişkeni (GitHub gizli anahtarı) doluysa veri şifrelenir.
// Biçim: her satırda bir hesap →  kullaniciadi:sifre   ya da süreli hesap →  kullaniciadi:sifre:2026-12-31
const ITER = 310000;
const accounts = (process.env.KULLANICILAR || '').split(/\r?\n|;/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => {
  const i = l.indexOf(':'); if (i < 1) return null; let pw = l.slice(i + 1), exp = null; const m = /:(\d{4}-\d{2}-\d{2})$/.exec(pw); if (m) { exp = m[1]; pw = pw.slice(0, -m[0].length); }
  return pw ? { u: l.slice(0, i).normalize('NFC').trim().toLocaleLowerCase('tr'), pw: pw.normalize('NFC'), exp } : null;
}).filter(Boolean);
if (accounts.length) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  const sha = x => crypto.createHash('sha256').update(x).digest();
  const seal = (key, plain) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]); };
  const K = crypto.randomBytes(32), users = {}; let active = 0, expired = 0;
  for (const a of accounts) {
    if (a.exp && a.exp < today) { expired++; continue; }
    const key = crypto.pbkdf2Sync(a.pw, sha('superlig-analiz|tuz|' + a.u), ITER, 32, 'sha256');
    users[sha('superlig-analiz|id|' + a.u).subarray(0, 12).toString('hex')] = { w: seal(key, K).toString('base64'), exp: a.exp }; active++;
  }
  fs.writeFileSync(path.join(DIST, 'data.enc'), seal(K, zlib.gzipSync(fs.readFileSync(path.join(SITE, 'data.json')))));
  fs.writeFileSync(path.join(DIST, 'kilit.json'), JSON.stringify({ v: 1, iter: ITER, built: new Date().toISOString(), users }));
  console.log(`giriş kilidi açık: ${active} etkin hesap, ${expired} süresi dolmuş hesap`);
} else {
  fs.copyFileSync(path.join(SITE, 'data.json'), path.join(DIST, 'data.json'));
  console.log('giriş kilidi kapalı: KULLANICILAR tanımlı değil, site herkese açık');
}
if (fs.existsSync(path.join(SITE, 'logos'))) fs.cpSync(path.join(SITE, 'logos'), path.join(DIST, 'logos'), { recursive: true });
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log('dist hazır:', fs.readdirSync(DIST).join(', '));
